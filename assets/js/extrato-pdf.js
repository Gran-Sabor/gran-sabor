/* =====================================================================
   Gran Sabor · extrato-pdf.js — lê o "Extrato por período" da CAIXA em PDF
   (EPDF). Tudo no próprio navegador: nada sai do computador antes de a
   pessoa conferir a prévia e confirmar.
   - PDF com texto: lê o texto de cada página (pdf.js).
   - PDF em imagem (o da Caixa é uma foto de cada página): desenha a página
     e lê as letras por OCR (Tesseract, português).
   Cada palavra guarda a posição (x, y): o y junta a linha e o x diz a coluna
   (histórico | favorecido | CPF/CNPJ | valor | saldo).
   Conferência pelo saldo: o extrato traz o saldo depois de cada lançamento.
   Se um número foi lido errado (ex.: 1.006,10 lido 1.008,10), a linha de
   baixo confirma qual dos dois está certo e o leitor corrige, contando quantas
   correções fez. O que não dá para confirmar fica como está e a prévia avisa
   que o saldo não fecha.
   Devolve as linhas no MESMO formato do CSV (financeiro.js · lerExtrato),
   então a chave de cada linha é a mesma: importar o PDF depois do CSV (ou
   o mesmo PDF duas vezes) não duplica.
   ===================================================================== */
const EPDF = (() => {
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  // Colunas do extrato da Caixa (fração da largura da página), usadas se o cabeçalho não for achado
  const COL = { fav: 0.50, cpf: 0.645, valor: 0.755, saldo: 0.835 };
  const INICIO = /^\s*(\d{2})\/(\d{2})\/(\d{4})\s*[-–—]?\s*(\d{2}):(\d{2}):(\d{2})\s+(\d{3,8})\b/;
  const num = (s, cd) => { const v = Number(s.replace(/\./g, '').replace(',', '.')); return cd === 'D' ? -v : v; };
  /* Valor lido de uma coluna: o OCR às vezes perde a vírgula ("11200"), troca por barra ("1.740,/72"),
     cola o C/D ("1.565,12C") ou lê o 3 desta fonte como 8 ou "38" ("6,380" = 6,30). Todo valor do extrato tem
     centavos: devolve as leituras possíveis (a mais provável primeiro) e a conferência pelo saldo escolhe. */
  function dinheiro(txt) {
    const s = String(txt || '').replace(/[Oo]/g, '0').trim(), dig = s.replace(/\D/g, '');
    if (dig.length < 3) return [];
    // sem o C/D (o OCR às vezes perde a letra): vale o que fechar o saldo, positivo ou negativo
    const temCD = /[CD]\s*$/i.test(s);
    if (!temCD && !/\d,\d{2}$/.test(s)) return [];
    const sinal = /D\s*$/i.test(s) ? -1 : 1, v = d => sinal * Number(d.slice(0, -2) + '.' + d.slice(-2)), out = [v(dig)];
    if (!temCD) out.push(-v(dig));
    const cent = /,(\d+)\D*$/.exec(s);
    if (cent && cent[1].length === 3) {   // três dígitos depois da vírgula: um sobra
      const ant = dig.slice(0, -3), c = cent[1];
      out.unshift(...[c.replace('38', '3'), c.slice(0, 2), c.slice(1), c[0] + c[2]].filter(x => x.length === 2).map(x => v(ant + x)));
    }
    // 8 que na verdade é 3 (um de cada vez)
    out.slice().forEach(x => { const d = Math.abs(x).toFixed(2).replace('.', '');
      for (let i = 0; i < d.length; i++) if (d[i] === '8') out.push(v(d.slice(0, i) + '3' + d.slice(i + 1))); });
    return [...new Set(out)];
  }
  // CPF/CNPJ mascarado como a Caixa mostra: ***.414.268*** (CPF) ou **790.308/0*** (CNPJ).
  // O OCR troca dígito por letra parecida (B = 8, A = 4...) e às vezes lê o * como dígito: vale o grupo "999.999".
  function documentoMascarado(t) {
    const s = String(t || '').replace(/[Bb]/g, '8').replace(/A/g, '4').replace(/[Ss]/g, '5').replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/\/(?=\d\d)/g, '7');
    const m = /(\d{3})\s*[.,]\s*(\d{3})(\s*\/)?/.exec(s);
    if (m) return m[3] ? `**${m[1]}.${m[2]}/0***` : `***.${m[1]}.${m[2]}***`;
    const d = s.replace(/\D/g, '');
    return d.length === 6 ? `***.${d.slice(0, 3)}.${d.slice(3)}***` : String(t || '');
  }
  // Favorecido: o OCR lê o "A" sozinho no fim do nome abreviado como "À" ("Michele do Carmo A")
  const limparNome = t => t.replace(/\s+À(?=\s|$)/g, ' A').replace(/\s+/g, ' ').trim();
  const r2 = v => Math.round(v * 100) / 100;

  function carregar(src, nome) {
    return new Promise((ok, falha) => { const s = document.createElement('script'); s.src = src; s.onload = ok;
      s.onerror = () => falha(new Error(`sem internet para abrir o ${nome}`)); document.head.appendChild(s); });
  }
  async function pdfjs() {
    if (typeof pdfjsLib === 'undefined') await carregar(PDFJS + 'pdf.min.js', 'PDF');
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    return pdfjsLib;
  }

  /* ---------- Palavras de cada página: { largura, palavras: [{ t, x0, x1, y0, y1 }] } ---------- */
  // PDF em imagem: várias páginas ao mesmo tempo, um leitor (worker) por núcleo do computador, até 4
  const LEITORES = () => Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  async function paginasDoPdf(arquivo, andar = () => {}) {
    const lib = await pdfjs(), doc = await lib.getDocument({ data: await arquivo.arrayBuffer() }).promise, N = doc.numPages;
    const out = new Array(N), imagens = [];
    for (let n = 1; n <= N; n++) {
      const pag = await doc.getPage(n), vp = pag.getViewport({ scale: 1 });
      const itens = (await pag.getTextContent()).items.filter(i => i.str && i.str.trim());
      if (itens.some(i => /\d{2}\/\d{2}\/\d{4}/.test(i.str))) {
        // PDF com texto: y do pdf.js conta de baixo para cima
        out[n - 1] = { largura: vp.width, palavras: itens.map(i => ({ t: i.str.trim(), x0: i.transform[4], x1: i.transform[4] + i.width,
          y0: vp.height - i.transform[5] - (i.height || 8), y1: vp.height - i.transform[5] })) };
      } else imagens.push(n);
    }
    if (!imagens.length) return out;
    if (typeof Tesseract === 'undefined') await carregar(TESS, 'leitor de imagem (OCR)');
    const qtd = Math.min(LEITORES(), imagens.length);
    andar(`Preparando a leitura (${N} página(s) em imagem)…`);
    const leitores = await Promise.all(Array.from({ length: qtd }, () => Tesseract.createWorker('por', 1)));
    let prox = 0, prontas = 0;
    try {
      await Promise.all(leitores.map(async w => {
        while (prox < imagens.length) {
          const n = imagens[prox++];
          out[n - 1] = await lerImagem(await doc.getPage(n), w);
          andar(`Lendo as páginas: ${++prontas} de ${imagens.length} prontas…`);
        }
      }));
    } finally { await Promise.all(leitores.map(w => w.terminate())); }
    return out;
  }
  // Uma página em imagem: desenha a ~2000 px de largura e lê em duas passadas
  async function lerImagem(pag, worker) {
    const vp = pag.getViewport({ scale: 1 }), v2 = pag.getViewport({ scale: 2000 / vp.width }), tela = document.createElement('canvas');
    tela.width = Math.round(v2.width); tela.height = Math.round(v2.height);
    await pag.render({ canvasContext: tela.getContext('2d'), viewport: v2 }).promise;
    const W = tela.width, H = tela.height, xNum = Math.round(W * 0.72);
    // 1ª: só a faixa de valor e saldo, aceitando só dígitos, ponto, vírgula, C e D, ampliada 2 vezes
    //     (com letra maior o OCR confunde menos o 3 com 8)
    const faixa = document.createElement('canvas'), fx = faixa.getContext('2d');
    faixa.width = (W - xNum) * 2; faixa.height = H * 2; fx.imageSmoothingQuality = 'high';
    fx.drawImage(tela, xNum, 0, W - xNum, H, 0, 0, faixa.width, faixa.height);
    await worker.setParameters({ tessedit_char_whitelist: '0123456789.,CD', tessedit_pageseg_mode: '6' });
    const r2 = await worker.recognize(faixa);
    const numeros = (r2.data.words || []).map(w => ({ t: w.text, x0: xNum + w.bbox.x0 / 2, x1: xNum + w.bbox.x1 / 2, y0: w.bbox.y0 / 2, y1: w.bbox.y1 / 2 }));
    // 2ª: data, documento, histórico, favorecido e CPF, só até onde começa a coluna do valor (menos área = mais rápido)
    const xs = numeros.filter(p => dinheiro(p.t).length).map(p => p.x0).sort((a, b) => a - b);
    const ate = xs.length ? Math.max(W * 0.5, xs[Math.floor(xs.length * 0.1)] - 8) : W;
    await worker.setParameters({ tessedit_char_whitelist: '', tessedit_pageseg_mode: '6' });
    const r1 = await worker.recognize(tela, { rectangle: { left: 0, top: 0, width: Math.round(ate), height: H } });
    return { largura: W, palavras: (r1.data.words || []).map(w => ({ t: w.text, ...w.bbox })), numeros };
  }

  /* ---------- Linhas de uma página: palavras com o mesmo y, da esquerda para a direita ---------- */
  function linhasDaPagina(pg) {
    const ps = pg.palavras.filter(p => p.t && p.t.trim()).map(p => ({ ...p, yc: (p.y0 + p.y1) / 2, h: p.y1 - p.y0 }));
    if (!ps.length) return [];
    const alt = ps.map(p => p.h).sort((a, b) => a - b)[Math.floor(ps.length / 2)] || 10;
    ps.sort((a, b) => a.yc - b.yc);
    const linhas = [];
    ps.forEach(p => { const l = linhas[linhas.length - 1];
      if (l && Math.abs(p.yc - l.yc) <= alt * 0.6) { l.ps.push(p); l.yc = (l.yc * (l.ps.length - 1) + p.yc) / l.ps.length; }
      else linhas.push({ yc: p.yc, ps: [p] }); });
    return linhas.map(l => { l.ps.sort((a, b) => a.x0 - b.x0); return l.ps; });
  }

  /* ---------- Monta os lançamentos (na ordem do PDF) a partir das páginas ---------- */
  function montar(paginas) {
    const col = { ...COL }, brutas = [];
    let saldoAnterior = null;
    paginas.forEach(pg => {
      const W = pg.largura;
      // OCR: a coluna do valor e a do saldo saem da própria 2ª leitura (meio do caminho entre as duas)
      const xs = (pg.numeros || []).filter(p => dinheiro(p.t).length).map(p => p.x0).sort((a, b) => a - b);
      const corte = xs.length > 4 ? (xs[Math.floor(xs.length * 0.1)] + xs[Math.floor(xs.length * 0.9)]) / 2 : col.saldo * W;
      linhasDaPagina(pg).forEach(ps => {
        // texto da linha com a posição de cada palavra no texto
        let txt = ''; const ini = [];
        ps.forEach(p => { if (txt) txt += ' '; ini.push(txt.length); txt += p.t.trim(); });
        const sem = txt.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
        // cabeçalho da tabela: acerta as colunas por onde estão "Favorecido", "CPF/CNPJ" e "Valor"
        if (/favorecido/.test(sem) && /cpf|valor/.test(sem)) {
          ps.forEach(p => { const s = p.t.toLowerCase();
            if (/^favorecido/.test(s)) col.fav = p.x0 / W - 0.01; else if (/^cpf/.test(s)) col.cpf = p.x0 / W - 0.01;
            else if (/^valor/.test(s)) col.valor = p.x0 / W - 0.01; else if (/^saldo/.test(s)) col.saldo = p.x0 / W - 0.02; });
          return;
        }
        const yc = ps.reduce((t, p) => t + (p.y0 + p.y1) / 2, 0) / ps.length, alt = ps[0].y1 - ps[0].y0;
        const mesmaAltura = p => Math.abs((p.y0 + p.y1) / 2 - yc) <= alt * 0.7;
        if (/saldo anterior/.test(sem)) {
          const m = /(\d{1,3}(?:\.\d{3})*,\d{2})\s*([CD])/.exec(txt);
          if (m) saldoAnterior = num(m[1], m[2]);
          else { const v = dinheiro((pg.numeros || []).filter(mesmaAltura).map(p => p.t).join('')); if (v.length) saldoAnterior = v[0]; }
          return;
        }
        const a = INICIO.exec(txt);
        if (!a) return;
        // cada palavra vai para a coluna onde começa: histórico | favorecido | CPF/CNPJ | valor | saldo
        const de = a[0].length, c = { hist: [], fav: [], cpf: [], valor: [], saldo: [] };
        ps.forEach((p, i) => { if (ini[i] < de) return;
          const x = p.x0 / W, t = p.t.trim();
          c[x >= col.saldo ? 'saldo' : x >= col.valor ? 'valor' : x >= col.cpf || (/\*/.test(t) && /\d/.test(t) && x >= col.fav) ? 'cpf' : x >= col.fav ? 'fav' : 'hist'].push(t); });
        // 2ª leitura só dos números (quando houve OCR): palavras da mesma altura, nas colunas de valor e saldo
        const n2 = { valor: [], saldo: [] };
        (pg.numeros || []).forEach(p => { if (!mesmaAltura(p)) return;
          if (p.x0 >= corte) n2.saldo.push(p.t); else n2.valor.push(p.t); });
        const opcoes = (a, b) => [...new Set([...dinheiro(b.join('')), ...dinheiro(a.join(''))])];
        const cv = opcoes(c.valor, n2.valor), cs = opcoes(c.saldo, n2.saldo);
        if (/^saldo/i.test(c.hist.join(' '))) return;
        if (!cv.length || !cs.length) return;
        brutas.push({ data: `${a[3]}-${a[2]}-${a[1]}`, hora: `${a[4]}:${a[5]}:${a[6]}`, documento: a[7].slice(0, 6),
          historico: c.hist.join(' ').replace(/O(?=\d)/g, '0'), favorecido: limparNome(c.fav.join(' ')), cpf_cnpj: documentoMascarado(c.cpf.join('')),
          valor: cv[0], saldo: cs[0], opcoes: { valor: cv, saldo: cs } });
      });
    });
    const linhas = brutas.filter(l => !/^saldo/i.test(l.historico));
    const correcoes = corrigirPeloSaldo(linhas, saldoAnterior);
    linhas.forEach(l => { delete l.opcoes; delete l.lidoComo; });   // só os campos da tabela vão para o banco
    return { linhas, saldoAnterior, correcoes };
  }

  /* ---------- Correção pelo saldo ----------
     Do mais antigo para o mais novo: saldo de antes + valor tem de dar o saldo impresso.
     Não deu: primeiro tenta as duas leituras do OCR; depois, se o saldo impresso confirma a linha de baixo,
     o VALOR foi lido errado (vale o saldo); senão o SALDO foi lido errado (vale a conta: o valor é o que
     importa, e um saldo errado costuma se repetir em algumas linhas seguidas).
     Só corrige quando o número lido e o certo são quase iguais (no máximo 2 dígitos trocados, a mais ou a menos, ou só o C/D):
     assim uma linha que faltou no PDF não é "escondida" pela correção. */
  function parecidos(a, b) {
    const x = Math.abs(a).toFixed(2).replace('.', ''), y = Math.abs(b).toFixed(2).replace('.', '');
    if (x === y) return true;
    // distância de edição entre os dígitos (troca, sobra ou falta de um dígito conta 1)
    let ant = [...Array(y.length + 1).keys()];
    for (let i = 1; i <= x.length; i++) {
      const cur = [i];
      for (let j = 1; j <= y.length; j++) cur[j] = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
      ant = cur;
    }
    return ant[y.length] <= 2;
  }
  function corrigirPeloSaldo(linhas, saldoAnterior) {
    const L = [...linhas].reverse(), ok = (a, b) => Math.abs(a - b) < 0.005;   // do mais antigo para o mais novo
    let s = saldoAnterior, n = 0;
    L.forEach((l, i) => {
      if (s == null) { s = l.saldo; return; }
      if (ok(s + l.valor, l.saldo)) { s = l.saldo; return; }
      // as duas leituras (texto inteiro e só números) discordam: vale a combinação que fecha o saldo
      const op = l.opcoes || { valor: [l.valor], saldo: [l.saldo] }, par = op.valor.flatMap(v => op.saldo.map(sd => [v, sd])).find(([v, sd]) => ok(s + v, sd));
      if (par) { if (par[0] !== l.valor || par[1] !== l.saldo) { l.lidoComo = { valor: l.valor, saldo: l.saldo }; l.valor = par[0]; l.saldo = par[1]; n++; } s = l.saldo; return; }
      const prox = L[i + 1];
      const conf = saldo => !prox || (prox.opcoes || { valor: [prox.valor], saldo: [prox.saldo] }).valor.some(v => (prox.opcoes?.saldo || [prox.saldo]).some(sd => ok(saldo + v, sd)));
      const v2 = r2(l.saldo - s), s2 = r2(s + l.valor);
      if (parecidos(v2, l.valor) && conf(l.saldo)) { l.lidoComo = { valor: l.valor }; l.valor = v2; n++; }
      else if (parecidos(s2, l.saldo)) { l.lidoComo = { saldo: l.saldo }; l.saldo = s2; n++; }   // saldo lido errado (às vezes vários seguidos)
      s = l.saldo;
    });
    return n;
  }

  // Lê o PDF e devolve as linhas no formato do lerExtrato (data, hora, documento, historico, favorecido, cpf_cnpj, valor, saldo)
  async function ler(arquivo, andar) {
    const r = montar(await paginasDoPdf(arquivo, andar));
    if (!r.linhas.length) throw new Error('não achei lançamentos no PDF. Este leitor conhece o "Extrato por período" da Caixa; de outro banco, peça o OFX');
    r.linhas.info = { saldoAnterior: r.saldoAnterior, correcoes: r.correcoes };
    return r.linhas;
  }

  return { ler, montar, paginasDoPdf, linhasDaPagina, corrigirPeloSaldo };
})();
if (typeof module !== 'undefined') module.exports = EPDF;
