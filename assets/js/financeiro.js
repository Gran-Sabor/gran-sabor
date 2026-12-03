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
     EXTRATO BANCÁRIO (OFX do banco ou CSV)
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
  async function lerExtrato(arquivo) {
    const txt = await arquivo.text();
    const linhas = /<OFX>|OFXHEADER/i.test(txt) ? lerOFX(txt) : lerCSV(txt);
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
  /* Contas que saem do formulário "Nova conta" (a pagar e a receber, regra num lugar só): única, parcelada
     (divide o valor; a última leva os centavos) ou repete todo mês (valor cheio). Vencimento avança mês a mês
     (dia 31 vira o último dia do mês). Competência: a do formulário (já vem igual ao mês do vencimento) e avança
     junto; só a parcelada pode ficar toda num mês (compModo 'compra'). */
  function plano({ tipo, qtd, valor, vencimento, competencia, compModo }) {
    const q = tipo === 'unica' ? 1 : Math.min(60, Math.max(1, Math.floor(+qtd) || 1));
    valor = centavos(valor) || 0;
    if (!vencimento) return [];
    const comp0 = (competencia || vencimento.slice(0, 7)) + '-01', junto = tipo === 'parcelada' && compModo === 'compra';
    const parc = centavos(valor / q), out = [];
    for (let i = 0; i < q; i++) {
      const comp = junto ? comp0 : somaMeses(comp0, i);
      out.push({ vencimento: somaMeses(vencimento, i), competencia: comp,
        valor: tipo === 'repete' ? valor : (i === q - 1 ? centavos(valor - parc * (q - 1)) : parc),
        // repete: o documento leva o mês de referência (água 12/2026); parcelada: 1/12, 2/12…
        sufixo: tipo === 'parcelada' ? ` ${i + 1}/${q}` : tipo === 'repete' ? ` ${comp.slice(5, 7)}/${comp.slice(0, 4)}` : '' });
    }
    return out;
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
    somaMeses, saldoConta, partes, plano,
    usar, garantir, gravou, L, unidades, unidade, unidadePorCodigo, codUnidade, empresaDaUnidade,
    categorias, categoria, nomeCategoria, carregarXlsx, contas, conta, nomeConta, empresaDaConta,
    num, centavos, dataBRIso, lerExtrato, conferirSaldo
  };
})();
