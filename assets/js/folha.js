/* =====================================================================
   Gran Sabor · folha.js — A CONTA DA FOLHA, NUM LUGAR SÓ
   Holerite, fechamento, adiantamento, 13º, férias e escala usam estas
   mesmas funções (lição da Drogarema: cada tela fazendo a sua conta gerou
   pagamento errado). Mudou uma regra? Muda AQUI e sobe o ?v= nas telas.
   Tabelas, códigos e regras conferidos com os holerites do contador (2026):
   INSS, DSR, vale-transporte, uniforme, gorjeta estimada, salário-família,
   cargo de confiança, arredondamento e adiantamento. Ver PARAM.
   ===================================================================== */
const FOLHA = (() => {
  const r2 = v => Math.round(v * 100) / 100;
  const trunc2 = v => Math.floor(v * 100 + 1e-7) / 100;
  const C = COD_FOLHA;

  /* ---------- Parâmetros conferidos com os holerites do contador (2026) ---------- */
  const PARAM = {
    // INSS 2026: cada faixa é truncada no centavo (assim o contador calcula: 83 de 83 holerites conferem)
    inss: [[1621.00, 0.075], [2902.84, 0.09], [4354.27, 0.12], [8475.55, 0.14]],
    // Taxa de uniforme: valor fixo do mês para todos, por vigência (convenção coletiva). Não incide INSS/FGTS/IRRF.
    uniforme: [['2026-06', 122.30], ['2026-07', 130.15]],
    gorjetaEstimada: 140.00,            // 173 (provento, entra na base) e 561 (desconto do mesmo valor)
    salarioFamilia: { cota: 67.54, limite: 1980.38 },   // cota 2026 conferida; limite de remuneração: confirmar com o contador
    cargoConfiancaPct: 40,              // 330: 40% do salário, proporcional aos dias
    arredondarLiquido: true             // 299: líquido arredondado para cima até o real inteiro
  };
  const vigente = (lista, comp) => { let v = 0; lista.forEach(([desde, x]) => { if (desde <= comp) v = x; }); return v; };

  // INSS progressivo, faixa a faixa
  function inss(base) {
    let ant = 0, tot = 0;
    for (const [teto, aliq] of PARAM.inss) { if (base <= ant) break; tot += trunc2((Math.min(base, teto) - ant) * aliq); ant = teto; }
    return r2(tot);
  }
  // IRRF mensal + redução da lei nova (isenção até R$ 5.000, parcial até R$ 7.350). Dedução simplificada e dependente conferidas.
  const FAIXAS_IR = [[2428.80, 0, 0], [2826.65, 0.075, 182.16], [3751.05, 0.15, 394.16], [4664.68, 0.225, 675.49], [Infinity, 0.275, 908.73]];
  const DEP_IR = 189.59, SIMPLIFICADO = 607.20;
  function irrf(bruto, inssDesc, dependentes = 0, comReducao = true) {
    const deducoes = Math.max(inssDesc + dependentes * DEP_IR, SIMPLIFICADO);
    const base = Math.max(0, bruto - deducoes);
    const [, aliq, ded] = FAIXAS_IR.find(([teto]) => base <= teto);
    let ir = Math.max(0, base * aliq - ded);
    if (comReducao) { const red = bruto <= 5000 ? ir : bruto <= 7350 ? Math.max(0, 978.62 - 0.133145 * bruto) : 0; ir = Math.max(0, ir - red); }
    return r2(ir);
  }
  const valorHora = c => c.salario / 220;

  /* ---------- Eventos: cadastro do banco (RH › Eventos) por cima do padrão ---------- */
  const cb = () => { try { return casca().dadosBanco || null; } catch { return null; } };
  const doBanco = cod => { try { return (RH_DO_BANCO && cb()?.lista('eventos_folha').find(r => r.codigo === cod)) || null; } catch { return null; } };
  function evento(cod) {
    const p = (typeof EVENTOS !== 'undefined' && EVENTOS.find(e => e.codigo === cod)) || { codigo: cod, nome: cod, tipo: 'provento', forma: 'valor', inss: true, fgts: true, irrf: true, ativo: true };
    const b = doBanco(cod); if (!b) return p;
    // Nome e situação vêm do cadastro; incidências só depois de "revisado" (o PDF não traz incidência)
    return { ...p, nome: b.nome || p.nome, ativo: b.ativo !== false, categoria: b.categoria_financeira_id || null,
      ...(b.revisado ? { tipo: b.tipo, inss: !!b.inss, fgts: !!b.fgts, irrf: !!b.irrf } : {}) };
  }

  /* ---------- Calendário do mês ---------- */
  const diasDoMes = comp => { const [a, m] = comp.split('-').map(Number); return new Date(a, m, 0).getDate(); };
  // DSR = domingos + feriados (fora de domingo); úteis = o resto. Junho/2026: 25 úteis e 5 DSR, como no contador.
  function calendario(comp) {
    const [a, m] = comp.split('-').map(Number), n = diasDoMes(comp); let dsr = 0;
    for (let d = 1; d <= n; d++) { const dt = new Date(a, m - 1, d, 12), iso = `${comp}-${String(d).padStart(2, '0')}`;
      if (dt.getDay() === 0 || (typeof FERIADOS !== 'undefined' && FERIADOS[iso])) dsr++; }
    return { dias: n, dsr, uteis: n - dsr };
  }
  // Dia útil igual ou anterior (pagamento que cai em fim de semana ou feriado é antecipado)
  function diaUtilAte(iso) {
    const d = new Date(iso + 'T12:00');
    const util = x => { const i = x.toISOString().slice(0, 10); return x.getDay() !== 0 && x.getDay() !== 6 && !(typeof FERIADOS !== 'undefined' && FERIADOS[i]); };
    while (!util(d)) d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  }
  const diaAdiantamento = comp => diaUtilAte(`${comp}-${String(REGRA_ADIANTAMENTO.dia).padStart(2, '0')}`);

  // Lançamento → valor em R$ (horas e dias viram dinheiro aqui, e só aqui)
  function valorLancamento(c, l) {
    const h = valorHora(c);
    switch (l.evento) {
      case C.he50: return r2(h * 1.5 * l.qtd);
      case C.he100: return r2(h * 2 * l.qtd);
      case C.noturno: return r2(h * 0.2 * l.qtd);
      case C.faltas: return r2(c.salario / 30 * l.qtd);
      case C.atrasos: return r2(h * l.qtd);
      default: return r2(l.valor || 0);
    }
  }
  // Dias trabalhados no mês (admissão no meio do mês = proporcional)
  function diasNoMes(c, comp) {
    const fim = diasDoMes(comp);
    if (c.admissao > `${comp}-${fim}`) return 0;
    return c.admissao.slice(0, 7) === comp ? Math.min(30, fim - Number(c.admissao.slice(8)) + 1) : 30;
  }
  const HORAS = [C.he50, C.he100, C.noturno];

  /* Holerite de UM colaborador numa competência, no formato do holerite do contador. Lê tudo da origem (nada de cópia). */
  function holerite(c, comp) {
    const itens = [], add = (cod, ref, valor) => { if (Math.abs(valor) >= 0.005) itens.push({ ...pick(evento(cod)), ref, valor: r2(valor) }); };
    const pick = e => ({ codigo: e.codigo, nome: e.nome, tipo: e.tipo, inss: e.inss, fgts: e.fgts, irrf: e.irrf });
    const dias = diasNoMes(c, comp), cal = calendario(comp);
    if (!dias || c.situacao === 'afastado') return { colab: c, comp, itens: [], dias, bruto: 0, descontos: 0, liquido: 0, fgts: 0, baseInss: 0, afastado: c.situacao === 'afastado' };
    const salMes = r2(c.salario / 30 * dias);
    add(C.salario, `${dias} d`, salMes);
    if (c.cargoConfianca) add(C.cargoConfianca, `${PARAM.cargoConfiancaPct}%`, c.salario * PARAM.cargoConfiancaPct / 100 / 30 * dias);
    if (c.quebraCaixa > 0) add(C.quebraCaixa, '', c.quebraCaixa);
    const lancs = LANCAMENTOS.filter(l => l.comp === comp && l.colab === c.id);
    let he = 0, faltas = 0;
    // Consumo interno (559): uma linha só no holerite com a soma do mês; o detalhe fica em RH › Consumo interno
    const consumos = lancs.filter(l => l.evento === C.consumo);
    if (consumos.length) add(C.consumo, `${consumos.length} consumo${consumos.length > 1 ? 's' : ''}`, consumos.reduce((s, l) => s + valorLancamento(c, l), 0));
    lancs.filter(l => l.evento !== C.consumo).forEach(l => { const v = valorLancamento(c, l);
      add(l.evento, l.qtd ? `${numero(l.qtd, l.evento === C.faltas ? 0 : 2)} ${l.evento === C.faltas ? 'd' : 'h'}` : '', v);
      if (HORAS.includes(l.evento)) he += v; if (l.evento === C.faltas) faltas += l.qtd; });
    // Faltas marcadas na escala: descontam direto daqui (a escala é a origem; não se lança de novo)
    const faltasEscala = typeof ESC !== 'undefined' ? ESC.faltasNoMes(c, comp) : 0;
    if (faltasEscala) { add(C.faltas, `${faltasEscala} d (escala)`, c.salario / 30 * faltasEscala); faltas += faltasEscala; }
    // DSR sobre horas extras ("média variáveis"): horas extras ÷ dias úteis × domingos e feriados do mês
    if (he) add(C.dsrHe, `${cal.uteis}/${cal.dsr}`, he / cal.uteis * cal.dsr);
    if (faltas) { const n = Math.min(faltas, cal.dsr); add(C.dsrFaltas, `${n} d`, c.salario / 30 * n); }
    // Valores fixos do mês (iguais para todos no holerite do contador)
    add(C.uniforme, '', vigente(PARAM.uniforme, comp));
    add(C.gorjeta, '', PARAM.gorjetaEstimada); add(C.gorjetaDesconto, '', PARAM.gorjetaEstimada);
    const soma = (tipo, campo) => itens.filter(i => i.tipo === tipo && (!campo || i[campo])).reduce((a, i) => a + i.valor, 0);
    const base = campo => r2(soma('provento', campo) - soma('desconto', campo));
    const baseInss = base('inss'), baseFgts = base('fgts'), baseIr = base('irrf');
    // Salário-família: por filho, se a remuneração do mês não passa do limite
    if (c.filhosSF > 0 && baseInss <= PARAM.salarioFamilia.limite) add(C.salarioFamilia, `${c.filhosSF}`, PARAM.salarioFamilia.cota * c.filhosSF);
    const vInss = inss(baseInss); add(C.inss, '', vInss);
    const vIr = irrf(baseIr, vInss, c.dependentes); add(C.irrf, `${c.dependentes} dep.`, vIr);
    // Vale-transporte: 6% do salário do mês (limitado ao custo do vale, se informado no cadastro)
    if (c.optanteVT) add(C.vt, '6%', c.vt > 0 ? Math.min(salMes * 0.06, c.vt * cal.uteis * dias / 30) : salMes * 0.06);
    const adi = ADIANTAMENTOS.filter(a => a.comp === comp && a.colab === c.id && adiantamentoPago(a)).reduce((s, a) => s + a.valor, 0);
    add(C.adiantamento, '', adi);
    // Arredondamento (299): o contador paga o líquido em reais inteiros, sempre para cima
    if (PARAM.arredondarLiquido) { const liq = r2(soma('provento') - soma('desconto')); const arr = r2(Math.ceil(liq - 1e-9) - liq); if (liq > 0 && arr > 0) add(C.arredondamento, '', arr); }
    const bruto = r2(soma('provento')), descontos = r2(soma('desconto'));
    return { colab: c, comp, itens, dias, bruto, descontos, liquido: r2(bruto - descontos), fgts: r2(baseFgts * 0.08), baseInss, baseFgts, baseIr, inss: vInss, irrf: r2(vIr), adiantamento: r2(adi) };
  }
  /* Folha inteira de uma competência, com totais por empresa (os 3 CNPJs sempre separados) */
  function folha(comp, filtro = () => true) {
    const hs = COLABORADORES.filter(c => c.ativo && filtro(c)).map(c => holerite(c, comp)).filter(h => h.dias || h.afastado);
    const porEmpresa = {}, porUnidade = {};
    const zero = () => ({ bruto: 0, descontos: 0, liquido: 0, inss: 0, fgts: 0, irrf: 0, pessoas: 0 });
    const somar = (t, h) => { t.bruto += h.bruto; t.descontos += h.descontos; t.liquido += h.liquido; t.inss += h.inss || 0; t.fgts += h.fgts; t.irrf += h.irrf || 0; t.pessoas++; };
    EMPRESAS.forEach(e => porEmpresa[e.id] = zero());
    // Por unidade (4.11): o custo de cada loja/central/escritório fica na unidade de cada pessoa, não na do primeiro da lista
    hs.forEach(h => { const t = porEmpresa[h.colab.empresa]; if (!t) return; somar(t, h);
      const u = porUnidade[h.colab.unidade] ||= { ...zero(), empresa: h.colab.empresa }; somar(u, h); });
    [...Object.values(porEmpresa), ...Object.values(porUnidade)].forEach(t => Object.keys(t).forEach(k => { if (k !== 'empresa') t[k] = r2(t[k]); }));
    return { comp, holerites: hs, porEmpresa, porUnidade };
  }

  /* ---------- Contas a pagar da folha (adiantamento, salários, INSS, FGTS) ----------
     Com o banco: tabela contas_pagar (o financeiro paga ali). Sem o banco: CONTAS_PAGAR do exemplo. */
  const real = () => typeof RH_DO_BANCO !== 'undefined' && RH_DO_BANCO && !!cb();
  function conta(id) {
    if (!id) return null;
    if (real()) { const x = cb().lista('contas_pagar').find(y => y.id === id);
      if (!x) return null; const un = (cb().lista('unidades').find(u => u.id === x.unidade_id) || {}).codigo;
      return { id, valor: Number(x.valor), pagoEm: x.pago_em, documento: x.documento, unidade: un, empresa: UNIDADE_EMPRESA[un], atualizado_em: x.atualizado_em }; }
    const x = CONTAS_PAGAR.find(y => y.id === id); return x ? { ...x } : null;
  }
  /* Adiantamento pago = o registro diz que foi pago OU a conta dele foi paga no contas a pagar (uma fonte só) */
  function adiantamentoPago(a) { return a.pagoEm || (conta(a.conta) || {}).pagoEm || null; }
  /* Adiantamento: quem tem direito e quanto (valor = desconta no mês; pagar = valor + arredondamento) */
  function adiantamentoDe(c, comp) {
    if (c.situacao === 'afastado' || !c.ativo) return { direito: false, motivo: 'afastado' };
    const dia = Number(c.admissao.slice(8)), mesAdm = c.admissao.slice(0, 7);
    if (mesAdm > comp) return { direito: false, motivo: 'admitido depois' };
    if (mesAdm === comp && dia > REGRA_ADIANTAMENTO.minimoDiasCasa) return { direito: false, motivo: `admitido depois do dia ${REGRA_ADIANTAMENTO.minimoDiasCasa}` };
    const valor = r2(c.salario * REGRA_ADIANTAMENTO.pct / 100), arred = REGRA_ADIANTAMENTO.arredondar ? r2(Math.ceil(valor - 1e-9) - valor) : 0;
    return { direito: true, valor, arred, pagar: r2(valor + arred) };
  }
  const valorPago = a => r2(a.valor + (a.arred || 0));

  /* Gera contas a pagar da folha. itens: [{ chave, tipo: 'salario'|'inss'|'fgts', favorecido, documento, unidade, valor, vencimento, obs }]
     chave fixa (ex.: adiantamento:2026-11:emp1): gerar duas vezes, em dois computadores, não duplica.
     Devolve { ids } ou { erro }. Categoria financeira obrigatória: sem ela, nada é gerado. */
  // Categoria de cada conta da folha (revisão 4.2: "triangulação" evento → conta → categoria). Código do plano da DRE
  // (plano-dre.js) + nome conferido; [3] = código no modo demonstração (plano de exemplo).
  const CAT = {
    salario:      [/^sal[aá]rios?\b|folha de pag/i, '4.01', 'Salários', '4.01'],
    adiantamento: [/vale|adiantamento/i, '4.02', 'Vale (adiantamento 40%)', '4.01'],
    fgts:         [/fgts/i, '4.04', 'FGTS', '4.02'],
    inss:         [/inss|previd/i, '4.05', 'INSS', '4.02'],
    ferias:       [/f[eé]rias/i, '4.07', 'Férias', '4.04'],
    decimo:       [/13|d[eé]cimo/i, '4.08', '13º salário', '4.04'],
    irrf:         [/darf|federa|irrf|imposto de renda/i, '2.04', 'Tributos federais (DARF)', '2.01']
  };
  function categoriaFolha(tipo, cats) {
    const [re, cod] = CAT[tipo];
    return cats.find(k => k.codigo === cod && re.test(k.nome)) || cats.find(k => re.test(k.nome)) || null;
  }
  const banco = () => (typeof db !== 'undefined' ? db : null);
  async function criarContas(itens) {
    itens = itens.filter(x => x.valor >= 0.01);
    if (!itens.length) return { ids: [] };
    if (!real()) {
      const ids = itens.map(x => { const id = 'cp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        CONTAS_PAGAR.push({ id, favorecido: x.favorecido, documento: x.documento, unidade: x.unidade, empresa: UNIDADE_EMPRESA[x.unidade],
          centro: (CENTROS.find(c => c.unidade === x.unidade) || {}).id, categoria: CAT[x.tipo][3], valor: r2(x.valor), vencimento: x.vencimento, pagoEm: null, origem: 'folha', obs: x.obs || '', chave: x.chave });
        return id; });
      return { ids };
    }
    if (!banco()) return { erro: 'Esta tela não está ligada ao banco. Recarregue o sistema.' };
    await cb().garantir('categorias_financeiras', 'contas_pagar', 'unidades');
    const cats = cb().lista('categorias_financeiras').filter(x => x.tipo === 'despesa' && x.ativo !== false);
    const linhas = [];
    for (const x of itens) {
      const cat = categoriaFolha(x.tipo, cats);
      if (!cat) return { erro: `Cadastre antes a categoria financeira "${CAT[x.tipo][1]} ${CAT[x.tipo][2]}" em Cadastros › Categoria financeira: todo pagamento precisa de categoria.` };
      const un = cb().lista('unidades').find(u => u.codigo === x.unidade);
      if (!un) return { erro: `Unidade ${x.unidade} não encontrada no banco.` };
      linhas.push({ id: crypto.randomUUID(), unidade_id: un.id, categoria_id: cat.id, favorecido: x.favorecido.slice(0, 120), documento: x.documento.slice(0, 60),
        valor: r2(x.valor), vencimento: x.vencimento, obs: (x.obs || '').slice(0, 500), origem: 'folha', chave_importacao: x.chave });
    }
    const { error } = await banco().from('contas_pagar').insert(linhas);
    await cb().gravou('contas_pagar');
    if (error) return { erro: error.code === '23505' ? 'Estas contas acabaram de ser geradas em outra tela. Nada foi gerado de novo.' : 'Não foi possível gerar as contas a pagar: ' + error.message };
    return { ids: linhas.map(l => l.id) };
  }
  // Tira contas ainda não pagas (reabrir a folha). Se alguma já foi paga, não tira nenhuma.
  async function apagarContas(ids) {
    ids = ids.filter(Boolean); if (!ids.length) return '';
    if (!real()) { if (ids.some(id => (conta(id) || {}).pagoEm)) return 'Uma das contas já foi paga no financeiro.';
      ids.forEach(id => { const i = CONTAS_PAGAR.findIndex(c => c.id === id); if (i >= 0) CONTAS_PAGAR.splice(i, 1); }); return ''; }
    await cb().gravou('contas_pagar');
    if (ids.some(id => (conta(id) || {}).pagoEm)) return 'Uma das contas acabou de ser paga no financeiro. Nada foi alterado.';
    const { error } = await banco().from('contas_pagar').update({ cancelado_em: new Date().toISOString() }).in('id', ids).is('pago_em', null);   // cancela (não exclui)
    await cb().gravou('contas_pagar');
    return error ? 'Não foi possível tirar as contas: ' + error.message : '';
  }
  // Conta ainda não paga recebe o valor novo (conferindo que ninguém mudou nem pagou antes)
  async function ajustarConta(id, valor) {
    const x = conta(id); if (!x) return 'A conta a pagar não existe mais.';
    if (x.pagoEm) return 'A conta já foi paga: a diferença vira acerto.';
    if (!real()) { CONTAS_PAGAR.find(c => c.id === id).valor = r2(valor); return ''; }
    const { data, error } = await banco().from('contas_pagar').update({ valor: r2(valor) }).eq('id', id).is('pago_em', null).eq('atualizado_em', x.atualizado_em).select('id');
    await cb().gravou('contas_pagar');
    if (error) return 'Não foi possível ajustar a conta: ' + error.message;
    return data.length ? '' : 'A conta a pagar mudou em outra tela (ou foi paga). Nada foi gravado: confira.';
  }

  /* 13º: avos = meses do ano com 15 dias ou mais de trabalho */
  function avos13(c, ano) {
    const adm = new Date(c.admissao + 'T12:00'); let n = 0;
    for (let m = 0; m < 12; m++) { const fim = new Date(ano, m + 1, 0);
      if (adm > fim) continue;
      const ini = adm.getFullYear() === ano && adm.getMonth() === m ? adm.getDate() : 1;
      if (fim.getDate() - ini + 1 >= 15) n++; }
    return n;
  }
  function decimo(c, ano) {
    const avos = avos13(c, ano), total = r2(c.salario / 12 * avos);
    const primeira = r2(total / 2);
    const vInss = inss(total), vIr = irrf(total, vInss, c.dependentes, false);   // 13º: tributação exclusiva, sem a redução mensal
    return { avos, total, primeira, inss: vInss, irrf: vIr, segunda: r2(total - primeira - vInss - vIr) };
  }

  /* Férias */
  const INICIO_HISTORICO = (() => { const d = new Date(); d.setDate(d.getDate() - 330); return d.toISOString().slice(0, 10); })();
  const DIAS_POR_FALTAS = [[5, 30], [14, 24], [23, 18], [32, 12], [Infinity, 0]];
  function periodosFerias(c, hoje = hojeISO()) {
    const lista = []; let ini = new Date(c.admissao + 'T12:00');
    while (true) {
      const fim = new Date(ini); fim.setFullYear(fim.getFullYear() + 1); fim.setDate(fim.getDate() - 1);
      const limite = new Date(fim); limite.setFullYear(limite.getFullYear() + 1);
      const iso = d => d.toISOString().slice(0, 10), aq = iso(ini);
      if (aq > hoje) break;
      const faltas = LANCAMENTOS.filter(l => l.colab === c.id && l.evento === C.faltas && l.comp >= aq.slice(0, 7) && l.comp <= iso(fim).slice(0, 7)).reduce((a, l) => a + l.qtd, 0)
        + (typeof ESC !== 'undefined' ? ESC.faltasEntre(c, aq, iso(fim)).length : 0);
      const direito = DIAS_POR_FALTAS.find(([max]) => faltas <= max)[1];
      const tiradas = FERIAS.filter(f => f.colab === c.id && f.aquisitivo === aq);
      // Períodos antigos, de antes do sistema, contam como quitados (o histórico real entra na implantação)
      const antigo = iso(fim) < INICIO_HISTORICO;
      const usados = antigo ? direito : tiradas.reduce((a, f) => a + f.dias + (f.abono ? 10 : 0), 0);
      lista.push({ aquisitivo: aq, fimAquisitivo: iso(fim), limite: iso(limite), completo: iso(fim) < hoje, antigo, faltas, direito, usados, saldo: Math.max(0, direito - usados), ferias: tiradas });
      ini = new Date(fim); ini.setDate(ini.getDate() + 1);
    }
    return lista;
  }
  function calculoFerias(c, dias, abono) {
    const base = r2(c.salario / 30 * dias), terco = r2(base / 3);
    const vAbono = abono ? r2(c.salario / 30 * 10 * 4 / 3) : 0;                 // abono pecuniário + 1/3 (sem INSS/IRRF)
    const vInss = inss(base + terco), vIr = irrf(base + terco, vInss, c.dependentes);
    return { base, terco, abono: vAbono, inss: vInss, irrf: vIr, liquido: r2(base + terco + vAbono - vInss - vIr) };
  }

  /* A escala (turno do dia, folgas, faltas) fica em escala.js */
  const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

  return { CAT, categoriaFolha, r2, PARAM, evento, calendario, diaUtilAte, diaAdiantamento, conta, real, criarContas, apagarContas, ajustarConta, adiantamentoPago, valorPago, inss, irrf, valorHora, valorLancamento, holerite, folha, adiantamentoDe, avos13, decimo, periodosFerias, calculoFerias, somaDias, diasNoMes };
})();
