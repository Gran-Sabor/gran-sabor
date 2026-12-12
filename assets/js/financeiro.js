/* =====================================================================
   Gran Sabor · financeiro.js — financeiro ligado ao banco
   Usado por contas a pagar, contas a receber, extrato/conciliação,
   categorias financeiras e contas bancárias.
   - Os dados vêm da casca (dados-banco.js): uma lista só para todas as abas,
     ao vivo pelo Supabase Realtime. Aqui só se lê, converte e grava.
   - Importação do fluxo de caixa (planilha da consultoria): recebimentos
     viram contas a receber recebidas (só o valor recebido; o vendido fica
     vazio) e pagamentos viram contas a pagar pagas no dia, com categoria.
   Sem banco (modo demonstração) as telas seguem com os dados de exemplo.
   ===================================================================== */
const FIN = (() => {
  const cb = () => { try { return casca().dadosBanco || null; } catch { return null; } };
  const L = t => cb()?.lista(t) || [];

  // Banco disponível e tabelas do financeiro publicadas? (senão: exemplo)
  async function usar() {
    if (!db || !cb()) return false;
    try { await cb().garantir('unidades', 'categorias_financeiras', 'contas_bancarias'); return true; }
    catch (e) { console.warn('Financeiro ainda não está no banco:', e.message); return false; }
  }
  const garantir = (...t) => cb().garantir(...t);
  const gravou = (...t) => cb().gravou(...t);

  /* ---------- Unidades, empresas, categorias, contas ---------- */
  const unidades = () => L('unidades');
  const unidade = id => unidades().find(u => u.id === id) || {};
  const unidadePorCodigo = cod => unidades().find(u => u.codigo === cod) || {};
  const codUnidade = id => unidade(id).codigo || '';
  const empresaDaUnidade = id => UNIDADE_EMPRESA[codUnidade(id)] || '';
  const categorias = () => L('categorias_financeiras');
  const categoria = id => categorias().find(c => c.id === id) || {};
  const nomeCategoria = id => { const c = categoria(id); return c.nome ? c.nome : 'Sem categoria'; };
  const contas = () => L('contas_bancarias');
  const conta = id => contas().find(c => c.id === id) || {};
  const nomeConta = id => conta(id).apelido || '';
  const empresaDaConta = c => c.unidade_id ? empresaDaUnidade(c.unidade_id) : '';

  /* ---------- Números e datas ---------- */
  // "1.234,56" / "1234.56" / "R$ -12,30" / 12.3 → número
  const num = x => {
    if (typeof x === 'number') return x;
    let s = String(x ?? '').replace(/[R$\s]/g, '');
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
    return Number(s);
  };
  const centavos = v => Math.round(v * 100) / 100;
  const iso = (a, m, d) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const dataBRIso = d => d ? d.split('-').reverse().join('/') : '';

  /* ---------- Leitor de planilhas (carregado só quando precisa) ---------- */
  const CDN_XLSX = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
  const carregarXlsx = () => window.XLSX ? Promise.resolve() : new Promise((ok, falha) => {
    const s = document.createElement('script'); s.src = CDN_XLSX; s.onload = ok;
    s.onerror = () => falha(new Error('não foi possível abrir o leitor de planilhas (sem internet?)')); document.head.appendChild(s); });

  /* Fluxo de caixa: alimentado SÓ por contas a pagar e a receber (regra do Alexandre, 01/12/2026).
     A importação da planilha da consultoria foi retirada: nenhum outro caminho grava no fluxo. */

  /* =====================================================================
     EXTRATO BANCÁRIO (OFX do banco, CSV ou PDF da Caixa)
     CSV: precisa das colunas Data, Histórico e Valor (Saldo, Documento,
     Favorecido e Hora são aproveitados se vierem). Valor com "D" ou sinal
     de menos = saída. Cada linha ganha uma chave para não duplicar.
     ===================================================================== */
  function lerOFX(txt) {
    const tag = (b, t) => (new RegExp(`<${t}>([^<\\r\\n]*)`, 'i').exec(b) || [])[1]?.trim() || '';
    return [...txt.matchAll(/<STMTTRN>([\s\S]*?)(<\/STMTTRN>|(?=<STMTTRN>)|<\/BANKTRANLIST>)/gi)].map(m => {
      const b = m[1], d = tag(b, 'DTPOSTED');
      return { data: iso(d.slice(0, 4), d.slice(4, 6), d.slice(6, 8)), hora: d.length >= 14 ? `${d.slice(8, 10)}:${d.slice(10, 12)}:${d.slice(12, 14)}` : null,
        documento: tag(b, 'CHECKNUM') || tag(b, 'REFNUM'), historico: tag(b, 'MEMO') || tag(b, 'TRNTYPE'), favorecido: tag(b, 'NAME'), cpf_cnpj: '',
        valor: centavos(num(tag(b, 'TRNAMT'))), saldo: null, fitid: tag(b, 'FITID') };
    });
  }
  const chaveTxt = s => normalizar(s).replace(/\s+/g, ' ').trim();
  function lerCSV(txt) {
    const sep = (txt.split('\n')[0].match(/;/g) || []).length >= (txt.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    const linhas = txt.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim()).map(l => {
      const out = []; let cur = '', q = false;
      for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch; }
      out.push(cur); return out.map(s => s.trim());
    });
    const cab = linhas[0].map(chaveTxt), col = (...n) => cab.findIndex(c => n.some(x => c === x || c.startsWith(x)));
    const c = { data: col('data'), hora: col('hora'), doc: col('documento', 'nr. doc', 'doc'), hist: col('historico', 'descricao', 'lancamento'),
      fav: col('favorecido', 'nome'), cpf: col('cpf'), valor: col('valor'), saldo: col('saldo') };
    if (c.data < 0 || c.valor < 0) throw new Error('o CSV precisa das colunas "Data" e "Valor"');
    return linhas.slice(1).map(l => {
      const dt = /(\d{2})\/(\d{2})\/(\d{4})(?:\D+(\d{2}:\d{2}(?::\d{2})?))?/.exec(l[c.data]) || /(\d{4})-(\d{2})-(\d{2})/.exec(l[c.data]);
      if (!dt) return null;
      const data = dt[3].length === 4 ? iso(dt[3], dt[2], dt[1]) : iso(dt[1], dt[2], dt[3]);
      const sinal = s => { s = String(s || ''); const neg = /D\s*$/i.test(s) || /^-/.test(s.trim()); const v = Math.abs(num(s.replace(/[CD]\s*$/i, ''))); return neg ? -v : v; };
      const valor = centavos(sinal(l[c.valor]));
      if (!valor || Number.isNaN(valor)) return null;
      return { data, hora: (c.hora >= 0 ? l[c.hora] : dt[4]) || null, documento: c.doc >= 0 ? l[c.doc] : '', historico: c.hist >= 0 ? l[c.hist] : '',
        favorecido: c.fav >= 0 ? l[c.fav] : '', cpf_cnpj: c.cpf >= 0 ? l[c.cpf] : '', valor, saldo: c.saldo >= 0 && l[c.saldo] ? centavos(sinal(l[c.saldo])) : null };
    }).filter(Boolean).filter(x => !/^saldo/i.test(x.historico));
  }
  // PDF: "Extrato por período" da Caixa (com texto ou em imagem, por OCR), em extrato-pdf.js (EPDF)
  async function lerExtrato(arquivo, andar) {
    const pdf = /\.pdf$/i.test(arquivo.name || '') || arquivo.type === 'application/pdf';
    if (pdf && typeof EPDF === 'undefined') throw new Error('esta tela ainda não lê PDF');
    const linhas = pdf ? await EPDF.ler(arquivo, andar) : (txt => /<OFX>|OFXHEADER/i.test(txt) ? lerOFX(txt) : lerCSV(txt))(await arquivo.text());
    if (!linhas.length) throw new Error('nenhum lançamento encontrado no arquivo');
    // Do mais antigo para o mais novo, mantendo a ordem do banco dentro do dia (é ela que fecha o saldo;
    // a hora nem sempre segue a ordem de lançamento). Extrato que vem do mais novo para o mais antigo é invertido.
    if (linhas.length > 1 && linhas[0].data > linhas[linhas.length - 1].data) linhas.reverse();
    linhas.forEach((l, i) => { l.ordem = i; });
    linhas.sort((a, b) => a.data.localeCompare(b.data) || a.ordem - b.ordem);
    const porDia = {}; linhas.forEach(l => { l.ordem = porDia[l.data] = (porDia[l.data] ?? -1) + 1; });
    const vistos = {};
    linhas.forEach(l => { const base = l.fitid || `${l.data}|${l.hora || ''}|${l.documento}|${l.valor}`; vistos[base] = (vistos[base] || 0) + 1;
      l.chave = vistos[base] > 1 ? `${base}|${vistos[base]}` : base; delete l.fitid; });
    return linhas;
  }
  // Confere o saldo linha a linha (quando o extrato traz o saldo): mostra onde a conta não fecha
  function conferirSaldo(linhas) {
    const com = linhas.filter(l => l.saldo != null);
    if (com.length < 2) return { conferido: false };
    let erros = 0, s = centavos(com[0].saldo - com[0].valor);
    linhas.forEach(l => { s = centavos(s + l.valor); if (l.saldo != null && Math.abs(s - l.saldo) > 0.005) { erros++; s = l.saldo; } });
    return { conferido: true, erros, inicial: centavos(com[0].saldo - com[0].valor), final: com[com.length - 1].saldo };
  }

  // Soma meses a uma data AAAA-MM-DD sem pular mês: 31/01 + 1 mês = 28/02 (ou 29), 31/01 + 2 = 31/03
  function somaMeses(dataIso, n) {
    const [a, m, d] = dataIso.split('-').map(Number), alvo = new Date(a, m - 1 + n, 1);
    const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
    return iso(alvo.getFullYear(), alvo.getMonth() + 1, Math.min(d, ultimo));
  }
  // Soma dias a uma data AAAA-MM-DD (sem fuso: conta em UTC) e dia da semana (0 = domingo)
  const somaDias = (dataIso, n) => { const [a, m, d] = dataIso.split('-').map(Number); return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10); };
  const diaDaSemana = dataIso => { const [a, m, d] = dataIso.split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)).getUTCDay(); };
  const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const MAX_PLANO = 120;
  /* Contas que saem do formulário "Nova conta" (a pagar e a receber, regra num lugar só): única, parcelada
     (divide o valor; a última leva os centavos) ou repete (valor cheio em cada uma).
     Frequência (parcelada e repete): todo mês (dia 31 vira o último dia do mês), quinzenal (a cada 14 dias) ou
     semanal; nas duas últimas o 1º vencimento vai para o dia da semana escolhido (ex.: toda segunda).
     Termina depois de N vezes ou numa data (último vencimento até ela). No máximo 120 contas por vez.
     Competência: a do formulário (já vem igual ao mês do vencimento) e acompanha o mês de cada vencimento;
     só a parcelada pode ficar toda num mês (compModo 'compra'). */
  function plano({ tipo, qtd, valor, vencimento, competencia, compModo, freq = 'mensal', diaSemana, fim = 'qtd', ate }) {
    valor = centavos(valor) || 0;
    if (!vencimento) return [];
    const mensal = tipo === 'unica' || !freq || freq === 'mensal';
    let d0 = vencimento;
    if (!mensal && diaSemana !== '' && diaSemana != null) d0 = somaDias(d0, ((+diaSemana - diaDaSemana(d0)) % 7 + 7) % 7);
    const prox = i => mensal ? somaMeses(d0, i) : somaDias(d0, i * (freq === 'semanal' ? 7 : 14));
    const datas = [];
    if (tipo === 'unica') datas.push(d0);
    else if (fim === 'data') { if (ate) for (let i = 0; i < MAX_PLANO && prox(i) <= ate; i++) datas.push(prox(i)); }
    else { const q = Math.min(MAX_PLANO, Math.max(1, Math.floor(+qtd) || 1)); for (let i = 0; i < q; i++) datas.push(prox(i)); }
    const q = datas.length, comp0 = (competencia || vencimento.slice(0, 7)) + '-01', junto = tipo === 'parcelada' && compModo === 'compra';
    // quantos meses a competência está antes/depois do mês do 1º vencimento (normalmente zero)
    const desloc = (+comp0.slice(0, 4) - +vencimento.slice(0, 4)) * 12 + (+comp0.slice(5, 7) - +vencimento.slice(5, 7));
    const parc = q ? centavos(valor / q) : 0, out = [];
    datas.forEach((venc, i) => {
      const comp = junto ? comp0 : mensal ? somaMeses(comp0, i) : somaMeses(venc.slice(0, 7) + '-01', desloc);
      out.push({ vencimento: venc, competencia: comp,
        valor: tipo === 'repete' ? valor : (i === q - 1 ? centavos(valor - parc * (q - 1)) : parc),
        // parcelada: 1/12, 2/12…; repete todo mês: o mês de referência (água 12/2026); semanal/quinzenal: a data (07/12/2026)
        sufixo: tipo === 'parcelada' ? ` ${i + 1}/${q}` : tipo !== 'repete' ? '' : mensal ? ` ${comp.slice(5, 7)}/${comp.slice(0, 4)}` : ` ${venc.slice(8, 10)}/${venc.slice(5, 7)}/${venc.slice(0, 4)}` });
    });
    out.cortou = tipo !== 'unica' && fim === 'data' && q === MAX_PLANO && prox(q) <= ate;
    return out;
  }

  /* ---------- Formulário de repetição (o mesmo em Contas a pagar e a receber) ---------- */
  // Campos: tipo, frequência, dia da semana, termina (N vezes | data), quantidade, até
  const camposRepeticao = ({ repete = 'valor cheio' } = {}) => `
      <label class="c4">Tipo<select name="tipo" class="campo"><option value="unica">Conta única</option><option value="parcelada">Parcelada (divide o valor)</option><option value="repete">Repete (${repete})</option></select></label>
      <label class="c4" data-so="multi">Frequência<select name="freq" class="campo"><option value="mensal">Todo mês</option><option value="semanal">Toda semana</option><option value="quinzenal">A cada 15 dias (quinzenal)</option></select></label>
      <label class="c4" data-rep="dia">Dia da semana<select name="diaSemana" class="campo">${DIAS_SEMANA.map((d, i) => `<option value="${i}">${d[0].toUpperCase() + d.slice(1)}</option>`).join('')}</select></label>
      <label class="c4" data-so="multi">Termina<select name="fim" class="campo"><option value="qtd">Depois de N vezes</option><option value="data">Numa data</option></select></label>
      <label class="c4" data-rep="qtd">Quantidade<input name="qtd" type="number" min="2" max="${MAX_PLANO}" class="campo" value="12"></label>
      <label class="c4" data-rep="data" title="O último vencimento será nesta data ou antes dela">Até (último vencimento)<input name="ate" type="date" class="campo"></label>`;
  const lerRepeticao = f => ({ tipo: f.tipo.value, qtd: f.qtd.value, freq: f.freq.value, diaSemana: f.diaSemana.value, fim: f.fim.value, ate: f.ate.value });
  // Mostra só os campos que valem para o tipo escolhido; dia da semana acompanha o 1º vencimento até a pessoa mudar
  function ligarRepeticao(v, f) {
    let diaMexido = false;
    ['input', 'change'].forEach(ev => f.diaSemana.addEventListener(ev, () => { diaMexido = true; }));
    const mostrar = () => {
      const t = f.tipo.value, multi = t !== 'unica', sem = multi && f.freq.value !== 'mensal';
      if (!diaMexido && f.vencimento.value) f.diaSemana.value = String(diaDaSemana(f.vencimento.value));
      const ver = { multi, dia: sem, qtd: multi && f.fim.value === 'qtd', data: multi && f.fim.value === 'data' };
      v.querySelectorAll('[data-so]').forEach(el => { el.style.display = (el.dataset.so === 'multi' ? multi : el.dataset.so === t) ? '' : 'none'; });
      v.querySelectorAll('[data-rep]').forEach(el => { el.style.display = ver[el.dataset.rep] ? '' : 'none'; });
    };
    f.addEventListener('input', mostrar); f.addEventListener('change', mostrar); mostrar();
  }
  // Conferência antes de gravar: devolve o texto do erro ou ''
  function erroPlano(f, ps) {
    if (!f.vencimento.value) return 'Informe o vencimento.';
    if (f.tipo.value === 'unica') return '';
    if (f.fim.value === 'data' && !f.ate.value) return 'Escolha até quando repete (data do último vencimento).';
    if (!ps.length) return 'A data final é antes do 1º vencimento: nenhuma conta seria lançada.';
    if (ps.cortou) return `Dá mais de ${MAX_PLANO} vencimentos até essa data. Escolha uma data mais perto (depois lance outra série).`;
    return '';
  }
  // Texto da prévia: "N conta(s), total R$ …: 07/12/2026 · R$ 250,00 | …"
  function textoPrevia(ps, comComp = true) {
    if (ps.length < 2) return '';
    const mostra = ps.length > 6 ? [...ps.slice(0, 3), null, ...ps.slice(-2)] : ps;
    return `<b>${ps.length} conta(s), total ${reais(ps.reduce((s, p) => s + p.valor, 0))}:</b> `
      + mostra.map(p => p ? `${dataBR(p.vencimento + 'T12:00')}${comComp ? ' · comp. ' + p.competencia.slice(5, 7) + '/' + p.competencia.slice(0, 4) : ''} · ${reais(p.valor)}` : '…').join(' &nbsp;|&nbsp; ');
  }

  /* ---------- Série (contas lançadas juntas por "parcelada" ou "repete") ---------- */
  // Cada conta da série leva chave_importacao 'serie|<id>|<n>'. Saldo de pagamento parcial ('...|saldo|n') não conta.
  const novaSerie = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const chaveSerie = (id, i) => `serie|${id}|${i + 1}`;
  const idSerie = chave => { const m = /^serie\|([^|]+)\|(\d+)$/.exec(chave || ''); return m ? { id: m[1], n: +m[2] } : null; };
  // Contas da mesma série a partir desta (inclusive) que ainda estão em aberto e não canceladas.
  // linhas: registros com chave/vencimento/baixa (do banco ou do exemplo); pago = nome do campo da baixa
  function serieAbertas(linhas, c, { chave = 'chave_importacao', pago = 'pago_em' } = {}) {
    const s = idSerie(c[chave]); if (!s) return null;
    const todas = linhas.filter(x => idSerie(x[chave])?.id === s.id);
    const abertas = todas.filter(x => !x[pago] && !x.cancelado_em && x.vencimento >= c.vencimento).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    return { id: s.id, n: s.n, total: todas.length, abertas };
  }
  // Cancela várias contas (nada se exclui), cada uma com conferência pela foto (atualizado_em) e só se ainda em aberto
  async function cancelarVarias(tabela, linhas, motivo, pago = 'pago_em') {
    const agora = new Date().toISOString(); let ok = 0, mudou = 0;
    for (const r of linhas) {
      const { data, error } = await db.from(tabela).update({ cancelado_em: agora, motivo_cancelamento: motivo })
        .eq('id', r.id).eq('atualizado_em', r.atualizado_em).is(pago, null).select('id');
      if (error) throw new Error(error.message);
      if (data.length) ok++; else mudou++;
    }
    await gravou(tabela);
    return { ok, mudou };
  }

  // Partes de uma conta a pagar (rateio entre categorias e unidades). Sem rateio: uma parte só, com a categoria e a unidade da conta.
  // total = o valor que se quer dividir (valor, valor pago...): cada parte leva a sua proporção; a última leva os centavos.
  function partes(r, total) {
    total = Number(total == null ? r.valor : total) || 0;
    const rt = Array.isArray(r.rateio) && r.rateio.length ? r.rateio : null;
    if (!rt) return [{ unidade_id: r.unidade_id, categoria_id: r.categoria_id, valor: total }];
    const soma = rt.reduce((s, x) => s + Number(x.valor || 0), 0) || 1; let acum = 0;
    return rt.map((x, i) => { const v = i === rt.length - 1 ? centavos(total - acum) : centavos(Number(x.valor || 0) * total / soma); acum += v;
      return { unidade_id: x.unidade_id, categoria_id: x.categoria_id, valor: v }; });
  }
  // Saldo de uma conta bancária = saldo inicial + recebido − pago (desde a data do saldo inicial). Uma conta só para tudo.
  function saldoConta(id, ate = '9999-12-31') {
    const k = conta(id), desde = k.saldo_inicial_em || '0000-01-01';
    const ent = L('contas_receber').filter(r => r.conta_bancaria_id === id && r.recebido_em && r.recebido_em >= desde && r.recebido_em <= ate).reduce((s, r) => s + Number(r.valor_recebido || 0), 0);
    const sai = L('contas_pagar').filter(r => r.conta_bancaria_id === id && r.pago_em && r.pago_em >= desde && r.pago_em <= ate).reduce((s, r) => s + Number(r.valor_pago || 0), 0);
    return { inicial: Number(k.saldo_inicial || 0), desde: k.saldo_inicial_em || '', entradas: centavos(ent), saidas: centavos(sai), saldo: centavos(Number(k.saldo_inicial || 0) + ent - sai) };
  }

  return {
    somaMeses, somaDias, diaDaSemana, DIAS_SEMANA, saldoConta, partes, plano,
    camposRepeticao, lerRepeticao, ligarRepeticao, erroPlano, textoPrevia, novaSerie, chaveSerie, idSerie, serieAbertas, cancelarVarias,
    usar, garantir, gravou, L, unidades, unidade, unidadePorCodigo, codUnidade, empresaDaUnidade,
    categorias, categoria, nomeCategoria, carregarXlsx, contas, conta, nomeConta, empresaDaConta,
    num, centavos, dataBRIso, lerExtrato, conferirSaldo
  };
})();
