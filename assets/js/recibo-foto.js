/* =====================================================================
   Foto do recibo de compra (fornecedor sem nota fiscal) · RFOTO
   reduzir(arquivo): a foto vira JPEG de até 1600 px (o que se guarda com o lançamento).
   ler(arquivo, andar): lê as letras por OCR (Tesseract, português) e tenta achar fornecedor,
   CPF/CNPJ, número, data, total e as linhas de produto (quantidade, valor unitário, total).
   É só um RASCUNHO: a tela preenche e a pessoa confere campo a campo antes de lançar.
   Letra de mão costuma sair errada ou não sair; aí a pessoa digita.
   ===================================================================== */
const RFOTO = (() => {
  const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  const carregar = src => new Promise((ok, falha) => { const s = document.createElement('script'); s.src = src; s.onload = ok;
    s.onerror = () => falha(new Error('sem internet para abrir o leitor de imagem (OCR)')); document.head.appendChild(s); });

  function imagem(arquivo) {
    return new Promise((ok, falha) => { const url = URL.createObjectURL(arquivo), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); ok(img); };
      img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('o arquivo não é uma imagem que o navegador abre (use JPG ou PNG)')); };
      img.src = url; });
  }
  function desenhar(img, lado, cinza) {
    const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    if (cinza) g.filter = 'grayscale(1) contrast(1.4)';
    g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  // foto para guardar: até 1600 px, JPEG; se ainda ficar grande, diminui a qualidade
  async function reduzir(arquivo) {
    const c = desenhar(await imagem(arquivo), 1600, false);
    let q = 0.75, url = c.toDataURL('image/jpeg', q);
    while (url.length > 1500000 && q > 0.35) { q -= 0.1; url = c.toDataURL('image/jpeg', q); }
    return url;
  }

  // "1.234,56" / "1234,56" / "12.50" → número; o OCR às vezes lê O no lugar de 0
  const DIN = /(\d{1,3}(?:[.\s]\d{3})+,\d{2}|\d+,\d{2}|\d+\.\d{2})(?!\d)/g;
  const valor = t => { let s = String(t).replace(/\s/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); return Number(s); };
  const r2 = v => Math.round(v * 100) / 100;
  const PULA = /\b(total|sub-?total|troco|desconto|recebi|recebemos|import[aâ]ncia|assinatura|cpf|cnpj|data|recibo|endere[cç]o|telefone|fone|pix|referente|valor\s+pago)\b/i;

  function interpretar(texto) {
    const linhas = texto.split(/\r?\n/).map(l => l.replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
    const out = { texto, fornecedor: '', doc: '', numero: '', data: '', total: 0, itens: [] };
    const tudo = linhas.join('\n').replace(/[Oo](?=\d)|(?<=\d)[Oo]/g, '0');
    const cnpj = /\b(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})\b/.exec(tudo), cpf = /\b(\d{3}\.\d{3}\.\d{3}-?\d{2})\b/.exec(tudo);
    out.doc = ((cnpj || cpf || [])[1] || '').replace(/\D/g, '');
    const d = /\b(\d{2})[\/.-](\d{2})[\/.-](\d{4}|\d{2})\b/.exec(tudo);
    if (d) { const ano = d[3].length === 2 ? '20' + d[3] : d[3], iso = `${ano}-${d[2]}-${d[1]}`; if (!isNaN(Date.parse(iso + 'T12:00'))) out.data = iso; }
    const n = /(?:recibo|n[º°o]\.?|n[uú]mero)\s*[:.#]?\s*(\d{1,8})\b/i.exec(tudo); if (n) out.numero = n[1];
    // fornecedor: a primeira linha com cara de nome (letras, sem número de valor e sem palavra de recibo)
    out.fornecedor = (linhas.find(l => /[A-Za-zÀ-ú]{3,}.*[A-Za-zÀ-ú]{3,}/.test(l) && !new RegExp(DIN.source).test(l) && !/\d{4,}/.test(l)
      && !/\b(recibo|data|cnpj|cpf|endere|telefone|fone|cliente|quantidade|descri|produto|valor|total)\b/i.test(l)) || '').slice(0, 80);
    for (const l of linhas) {
      const vals = [...l.matchAll(DIN)].map(m => valor(m[1])).filter(v => v > 0);
      if (/\btotal\b/i.test(l) && !/sub-?total/i.test(l) && vals.length) { out.total = vals[vals.length - 1]; continue; }
      if (!vals.length || PULA.test(l)) continue;
      const semValor = l.replace(DIN, ' ').replace(/R\$\s*/gi, ' ');
      const lead = /^\s*(\d+(?:[.,]\d{1,3})?)\s*(kg|g|l|lt|un|und|cx|pct|fd|x)?\b/i.exec(semValor);
      const nome = semValor.replace(/^\s*\d+(?:[.,]\d{1,3})?\s*(kg|g|l|lt|un|und|cx|pct|fd|x)?\b/i, ' ').replace(/[^A-Za-zÀ-ú0-9 .\/-]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!/[A-Za-zÀ-ú]{3,}/.test(nome)) continue;
      const total = vals[vals.length - 1];
      let vun = vals.length >= 2 ? vals[vals.length - 2] : 0, qtd = lead ? Number(lead[1].replace(',', '.')) : 0;
      if (!(qtd > 0)) qtd = vun > 0 ? Math.round(total / vun * 1000) / 1000 : 1;
      if (!(vun > 0)) vun = Math.round(total / qtd * 10000) / 10000;
      out.itens.push({ nome: nome.slice(0, 80), qtd, vun, total: r2(total) });
      if (out.itens.length >= 30) break;
    }
    return out;
  }

  async function ler(arquivo, andar = () => {}) {
    const img = await imagem(arquivo);
    andar('Abrindo o leitor de imagem…');
    if (typeof Tesseract === 'undefined') await carregar(TESS);
    const w = await Tesseract.createWorker('por', 1);
    try {
      andar('Lendo a foto (uns 10 a 30 segundos)…');
      const { data } = await w.recognize(desenhar(img, 2000, true));
      return interpretar(data.text || '');
    } finally { await w.terminate(); }
  }
  return { reduzir, ler, interpretar };
})();
