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
  // Todos os códigos conhecidos: os do sistema + os novos do cadastro de eventos (banco)
  const codigosEventos = () => [...new Set([...(typeof EVENTOS !== 'undefined' ? EVENTOS.map(e => e.codigo) : []),
    ...(RH_DO_BANCO ? (cb()?.lista('eventos_folha') || []).map(e => e.codigo) : [])])].sort();
  function evento(cod) {
    const fixo = typeof EVENTOS !== 'undefined' && EVENTOS.find(e => e.codigo === cod);
    const b = doBanco(cod);
    // Evento novo do contador (só no cadastro RH › Eventos): tipo e forma vêm de lá (5.14)
    const p = fixo || { codigo: cod, nome: cod, tipo: b?.tipo || 'provento', forma: b?.forma || 'valor', inss: true, fgts: true, irrf: true, ativo: true };
    if (!b) return p;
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
  // Período do contrato dentro do mês: admissão e demissão (ou a data de saída da rescisão, opção "ate")
  const isoDia = (comp, d) => `${comp}-${String(d).padStart(2, '0')}`;
  function periodoNoMes(c, comp, ate) {
    const fim = diasDoMes(comp), saida = ate || c.demissao || '';
    if (c.admissao > isoDia(comp, fim) || (saida && saida < isoDia(comp, 1))) return null;
    const ini = c.admissao.slice(0, 7) === comp ? Number(c.admissao.slice(8)) : 1;
    const ult = saida && saida.slice(0, 7) === comp ? Number(saida.slice(8)) : fim;
    return ult < ini ? null : { ini, ult, fim };
  }
  // Dias do mês comercial (30) dentro do contrato: admissão no meio = fim − dia + 1; saída no meio = dias até a saída (5.9 e 5.10)
  function diasNoMes(c, comp, ate) {
    const p = periodoNoMes(c, comp, ate); if (!p) return 0;
    if (p.ini === 1 && p.ult === p.fim) return 30;
    return Math.min(30, p.ult - p.ini + 1);
  }
  // Dias de férias do mês (5.1): as férias vêm da contabilidade (recibo à parte); o holerite do mês paga só os outros dias
  function diasFeriasNoMes(c, comp, ate) {
    const p = periodoNoMes(c, comp, ate); if (!p || typeof FERIAS === 'undefined') return 0;
    let n = 0;
    for (let d = p.ini; d <= p.ult; d++) { if (d === 31) continue;   // mês comercial: o dia 31 não conta
      const iso = isoDia(comp, d); if (FERIAS.some(f => f.colab === c.id && iso >= f.inicio && iso <= somaDias(f.inicio, f.dias - 1))) n++; }
    return n;
  }
  // Dias trabalhados pela ESCALA (turno) no período: base do vale-transporte (5.6), aqui e no custo por colaborador
  function diasTrabalhados(c, comp, ate) {
    const p = periodoNoMes(c, comp, ate); if (!p) return 0;
    if (typeof ESC === 'undefined' || !ESC.dia) return Math.round(calendario(comp).uteis * (diasNoMes(c, comp, ate) - diasFeriasNoMes(c, comp, ate)) / 30);
    let n = 0; for (let d = p.ini; d <= p.ult; d++) if (ESC.dia(c, isoDia(comp, d)).tipo === 'turno') n++;
    return n;
  }
  // Vale-transporte do mês de uso lançado na tela RH › Vale-transporte (recusado pelo gestor não vale)
  function registroVT(c, comp) {
    return typeof VT_MES === 'undefined' ? null : VT_MES.find(x => x.comp === comp && x.colab === c.id && x.status !== 'recusado') || null;
  }
  // Regra do desconto (510): 6% do salário dos dias pagos, limitado ao custo do vale (valor/dia × dias). Mesma conta na tela do VT.
  function regraVT(c, salDias, valorDia, dias) {
    if (!(salDias > 0)) return 0;
    const seis = c.salario / 30 * salDias * 0.06;
    return r2(valorDia > 0 ? Math.min(seis, valorDia * dias) : seis);
  }
  // Desconto na folha (510). Com o vale lançado na tela do VT, manda o que está lá (não recebe = 0; sem desconto ou valor
  // digitado, com justificativa). Sem o lançamento, a regra pelo cadastro. Uma conta só (folha, rescisão, custos, tela do VT).
  function descontoVT(c, comp, salDias, ate) {
    const r = registroVT(c, comp);
    if (r) {
      if (r.status === 'nao_recebe' || r.descontoTipo === 'isento') return 0;
      if (r.descontoTipo === 'valor') return r2(Number(r.desconto) || 0);
      return regraVT(c, salDias, Number(r.valorDia) || 0, ate ? Math.min(Number(r.dias) || 0, diasTrabalhados(c, comp, ate)) : Number(r.dias) || 0);
    }
    if (!(c.optanteVT || c.vt > 0)) return 0;
    return regraVT(c, salDias, c.vt, c.vt > 0 ? diasTrabalhados(c, comp, ate) : 0);
  }
  const HORAS = [C.he50, C.he100, C.noturno];

  /* Holerite de UM colaborador numa competência, no formato do holerite do contador. Lê tudo da origem (nada de cópia). */
  function holerite(c, comp, opc = {}) {
    const itens = [], add = (cod, ref, valor) => { if (Math.abs(valor) >= 0.005) itens.push({ ...pick(evento(cod)), ref, valor: r2(valor) }); };
    const pick = e => ({ codigo: e.codigo, nome: e.nome, tipo: e.tipo, inss: e.inss, fgts: e.fgts, irrf: e.irrf });
    const dias = diasNoMes(c, comp, opc.ate), cal = calendario(comp);
    if (!dias || c.situacao === 'afastado') return { colab: c, comp, itens: [], dias, bruto: 0, descontos: 0, liquido: 0, fgts: 0, baseInss: 0, afastado: c.situacao === 'afastado' };
    // Férias do mês saem daqui (o recibo de férias é da contabilidade e é pago à parte): sem isso, os dias são pagos duas vezes
    const diasFerias = diasFeriasNoMes(c, comp, opc.ate), salDias = Math.max(0, dias - diasFerias);
    const salMes = r2(c.salario / 30 * salDias);
    add(C.salario, `${salDias} d`, salMes);
    if (c.cargoConfianca) add(C.cargoConfianca, `${PARAM.cargoConfiancaPct}%`, c.salario * PARAM.cargoConfiancaPct / 100 / 30 * salDias);
    if (c.quebraCaixa > 0) add(C.quebraCaixa, salDias < 30 ? `${salDias} d` : '', c.quebraCaixa / 30 * salDias);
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
    // Vale-transporte: 6% do salário dos dias pagos, limitado ao custo do vale nos dias trabalhados da escala
    add(C.vt, '6%', descontoVT(c, comp, salDias, opc.ate));
    const adi = ADIANTAMENTOS.filter(a => a.comp === comp && a.colab === c.id && adiantamentoPago(a)).reduce((s, a) => s + a.valor, 0);
    add(C.adiantamento, '', adi);
    // Arredondamento (299): o contador paga o líquido em reais inteiros, sempre para cima
    if (PARAM.arredondarLiquido) { const liq = r2(soma('provento') - soma('desconto')); const arr = r2(Math.ceil(liq - 1e-9) - liq); if (liq > 0 && arr > 0) add(C.arredondamento, '', arr); }
    const bruto = r2(soma('provento')), descontos = r2(soma('desconto'));
    return { colab: c, comp, itens, dias, diasFerias, salDias, bruto, descontos, liquido: r2(bruto - descontos), fgts: r2(baseFgts * 0.08), baseInss, baseFgts, baseIr, inss: vInss, irrf: r2(vIr), adiantamento: r2(adi) };
  }
  /* ---------- Rateio do colaborador entre unidades (cadastro: c.rateio = [{ unidade, pct }]) ----------
     A conta a pagar continua uma só (um pagamento, o total vai para o fluxo); ela leva o rateio e os relatórios
     (DRE, CMV, Contas a pagar por loja) mostram só a parte de cada unidade. */
  // Partes do valor de uma pessoa: [{ unidade, valor }]; sem rateio, tudo na unidade dela. A última parte leva os centavos.
  function partesColab(c, valor) {
    const rt = c && Array.isArray(c.rateio) && c.rateio.length ? c.rateio : null;
    if (!rt) return [{ unidade: c.unidade, valor: r2(valor) }];
    const soma = rt.reduce((a, x) => a + (Number(x.pct) || 0), 0) || 100; let acum = 0;
    return rt.map((x, i) => { const v = i === rt.length - 1 ? r2(valor - acum) : r2(valor * (Number(x.pct) || 0) / soma); acum = r2(acum + v); return { unidade: x.unidade, valor: v }; });
  }
  const somarPartes = (alvo, ps) => { ps.forEach(p => alvo[p.unidade] = r2((alvo[p.unidade] || 0) + p.valor)); return alvo; };
  // Partes de várias pessoas juntas (conta da unidade): { unidade: valor }
  const partesPessoas = pessoas => pessoas.reduce((a, x) => somarPartes(a, partesColab(x.c, x.valor || 0)), {});

  /* Folha inteira de uma competência, com totais por empresa (os 3 CNPJs sempre separados) */
  function folha(comp, filtro = () => true) {
    // Desligado entra só nos meses em que ainda tinha contrato (até a demissão); depois some (5.9)
    const hs = COLABORADORES.filter(c => (c.ativo || (c.demissao && c.demissao >= comp + '-01')) && filtro(c)).map(c => holerite(c, comp)).filter(h => h.dias || h.afastado);
    const porEmpresa = {}, porUnidade = {};
    const zero = () => ({ bruto: 0, descontos: 0, liquido: 0, inss: 0, fgts: 0, irrf: 0, pessoas: 0 });
    const somar = (t, h) => { t.bruto += h.bruto; t.descontos += h.descontos; t.liquido += h.liquido; t.inss += h.inss || 0; t.fgts += h.fgts; t.irrf += h.irrf || 0; t.pessoas++; };
    EMPRESAS.forEach(e => porEmpresa[e.id] = zero());
    // Por unidade (4.11): o custo de cada loja/central/escritório fica na unidade de cada pessoa, não na do primeiro da lista
    // partesUn[unidade][liquido|inss|fgts|irrf] = { unidade de custo: valor } (rateio do cadastro): a conta da unidade nasce rateada
    const partesUn = {};
    hs.forEach(h => { const t = porEmpresa[h.colab.empresa]; if (!t) return; somar(t, h);
      const u = porUnidade[h.colab.unidade] ||= { ...zero(), empresa: h.colab.empresa }; somar(u, h);
      const pu = partesUn[h.colab.unidade] ||= {};
      ['liquido', 'inss', 'fgts', 'irrf'].forEach(k => somarPartes(pu[k] ||= {}, partesColab(h.colab, h[k] || 0))); });
    [...Object.values(porEmpresa), ...Object.values(porUnidade)].forEach(t => Object.keys(t).forEach(k => { if (k !== 'empresa') t[k] = r2(t[k]); }));
    return { comp, holerites: hs, porEmpresa, porUnidade, partesUn };
  }

  /* ---------- Contas a pagar da folha (adiantamento, salários, INSS, FGTS) ----------
     Com o banco: tabela contas_pagar (o financeiro paga ali). Sem o banco: CONTAS_PAGAR do exemplo. */
  const real = () => typeof RH_DO_BANCO !== 'undefined' && RH_DO_BANCO && !!cb();
  function conta(id) {
    if (!id) return null;
    if (real()) { const x = cb().lista('contas_pagar').find(y => y.id === id);
      if (!x) return null; const un = (cb().lista('unidades').find(u => u.id === x.unidade_id) || {}).codigo;
      // conta rateada: unidade_id = a maior parte; a unidade da folha que gerou a conta fica na chave (folha:comp:unidade:tipo)
      // o tipo (salario, inss, fgts, irrf) e se é acerto também vêm da chave: o Documento pode ser editado em Contas a pagar
      const daChave = /^folha:[^:]+:([^:]+):([a-z]+)(.*)$/.exec(x.chave_importacao || '');
      return { id, valor: Number(x.valor), pagoEm: x.pago_em, documento: x.documento, unidade: un, unidadeFolha: daChave ? daChave[1] : un, empresa: UNIDADE_EMPRESA[un],
        tipoFolha: daChave ? daChave[2] : null, acerto: daChave ? /acerto/.test(daChave[3]) : /acerto/.test(x.documento || ''), chave: x.chave_importacao, atualizado_em: x.atualizado_em }; }
    const x = CONTAS_PAGAR.find(y => y.id === id); return x ? { ...x, unidadeFolha: x.unidade } : null;
  }
  /* Adiantamento pago = o registro diz que foi pago OU a conta dele foi paga no contas a pagar (uma fonte só) */
  function adiantamentoPago(a) { return a.pagoEm || (conta(a.conta) || {}).pagoEm || null; }
  /* Adiantamento: quem tem direito e quanto (valor = desconta no mês; pagar = valor + arredondamento) */
  function adiantamentoDe(c, comp) {
    if (c.situacao === 'afastado' || !c.ativo) return { direito: false, motivo: 'afastado' };
    const dia = Number(c.admissao.slice(8)), mesAdm = c.admissao.slice(0, 7);
    if (mesAdm > comp) return { direito: false, motivo: 'admitido depois' };
    if (mesAdm === comp && dia > REGRA_ADIANTAMENTO.minimoDiasCasa) return { direito: false, motivo: `admitido depois do dia ${REGRA_ADIANTAMENTO.minimoDiasCasa}` };
    // Férias no mês: o adiantamento é proporcional aos dias que o holerite do mês paga (5.1)
    const dias = diasNoMes(c, comp), salDias = Math.max(0, dias - diasFeriasNoMes(c, comp));
    if (!salDias) return { direito: false, motivo: 'de férias o mês todo' };
    const valor = r2(c.salario * REGRA_ADIANTAMENTO.pct / 100 * (dias === 30 && salDias === 30 ? 1 : salDias / 30)), arred = REGRA_ADIANTAMENTO.arredondar ? r2(Math.ceil(valor - 1e-9) - valor) : 0;
    return { direito: true, valor, arred, pagar: r2(valor + arred), proporcional: salDias < 30 ? salDias : 0 };
  }
  const valorPago = a => r2(a.valor + (a.arred || 0));

  /* Gera contas a pagar da folha. itens: [{ chave, tipo: 'salario'|'inss'|'fgts', favorecido, documento, unidade, valor, vencimento, obs, partes? }]
     partes = { unidade: valor } (rateio do cadastro do colaborador, de partesPessoas/partesColab): com mais de uma unidade,
     a conta nasce com rateio (mesma categoria; soma = valor da conta, a maior parte leva os centavos).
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
    irrf:         [/darf|federa|irrf|imposto de renda/i, '2.04', 'Tributos federais (DARF)', '2.01'],
    vt:           [/vale.?transporte/i, '4.03', 'Vale-transporte', '4.03']
  };
  // Evento do contador de cada tipo de conta (5.8): evento REVISADO com categoria manda; sem isso, a regra acima.
  const EVENTO_DA_CONTA = { salario: '001', adiantamento: '600', inss: '770', irrf: '780', ferias: '120', decimo: '111' };
  function categoriaFolha(tipo, cats, codEvento) {
    const ev = doBanco(codEvento || EVENTO_DA_CONTA[tipo]);
    if (ev && ev.revisado && ev.categoria_financeira_id) { const k = cats.find(x => x.id === ev.categoria_financeira_id); if (k) return k; }
    const [re, cod] = CAT[tipo];
    return cats.find(k => k.codigo === cod && re.test(k.nome)) || cats.find(k => re.test(k.nome)) || null;
  }
  const banco = () => (typeof db !== 'undefined' ? db : null);
  // { unidade: valor } → [{ unidade, valor }] somando exatamente o valor da conta; uma unidade só (ou nenhuma parte) = sem rateio
  function rateioConta(x) {
    const m = {}; Object.entries(x.partes || {}).forEach(([k, v]) => { const u = k && k !== 'undefined' && k !== 'null' ? k : x.unidade; m[u] = (m[u] || 0) + (Number(v) || 0); });   // pessoa sem unidade: na da conta
    const ps = Object.entries(m).filter(([, v]) => Math.abs(v) >= 0.005).map(([unidade, valor]) => ({ unidade, valor: r2(valor) }));
    if (ps.length < 2 || ps.some(p => p.valor <= 0)) return null;
    const soma = ps.reduce((a, p) => a + p.valor, 0), alvo = r2(x.valor);
    const out = ps.map(p => ({ unidade: p.unidade, valor: r2(p.valor * alvo / soma) })).sort((a, b) => b.valor - a.valor);
    out[0].valor = r2(alvo - out.slice(1).reduce((a, p) => a + p.valor, 0));
    return out;
  }
  // Rateio pronto para gravar em contas_pagar.rateio (ids do banco), para quem insere a conta direto (recibo de férias)
  function rateioBanco(partes, valor, categoriaId, unidade) {
    const rt = rateioConta({ partes, valor, unidade }); if (!rt || !real()) return null;
    const us = cb().lista('unidades'), id = c => (us.find(u => u.codigo === c) || {}).id;
    return rt.every(p => id(p.unidade)) ? rt.map(p => ({ unidade_id: id(p.unidade), categoria_id: categoriaId, valor: p.valor })) : null;
  }
  async function criarContas(itens) {
    itens = itens.filter(x => x.valor >= 0.01);
    if (!itens.length) return { ids: [] };
    if (!real()) {
      const ids = itens.map(x => { const id = 'cp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), rt = rateioConta(x);
        CONTAS_PAGAR.push({ id, favorecido: x.favorecido, documento: x.documento, unidade: x.unidade, empresa: UNIDADE_EMPRESA[x.unidade],
          rateio: rt ? rt.map(p => ({ unidade: p.unidade, categoria: CAT[x.tipo][3], valor: p.valor })) : null,
          centro: (CENTROS.find(c => c.unidade === x.unidade) || {}).id, categoria: CAT[x.tipo][3], valor: r2(x.valor), vencimento: x.vencimento, pagoEm: null, origem: 'folha', obs: x.obs || '', chave: x.chave });
        return id; });
      return { ids };
    }
    if (!banco()) return { erro: 'Esta tela não está ligada ao banco. Recarregue o sistema.' };
    await cb().garantir('categorias_financeiras', 'contas_pagar', 'unidades');
    const cats = cb().lista('categorias_financeiras').filter(x => x.tipo === 'despesa' && x.ativo !== false);
    const linhas = [];
    for (const x of itens) {
      const cat = categoriaFolha(x.tipo, cats, x.evento);
      if (!cat) return { erro: `Cadastre antes a categoria financeira "${CAT[x.tipo][1]} ${CAT[x.tipo][2]}" em Cadastros › Categoria financeira: todo pagamento precisa de categoria.` };
      const un = cb().lista('unidades').find(u => u.codigo === x.unidade);
      if (!un) return { erro: `Unidade ${x.unidade} não encontrada no banco.` };
      const rt = rateioConta(x), unDe = c => cb().lista('unidades').find(u => u.codigo === c);
      if (rt && rt.some(p => !unDe(p.unidade))) return { erro: 'Uma unidade do rateio do colaborador não existe mais no banco. Confira o cadastro dele.' };
      // conta rateada: unidade da conta = a maior parte (regra do rateio de contas a pagar)
      linhas.push({ id: crypto.randomUUID(), unidade_id: rt ? unDe(rt[0].unidade).id : un.id, categoria_id: cat.id,
        rateio: rt ? rt.map(p => ({ unidade_id: unDe(p.unidade).id, categoria_id: cat.id, valor: p.valor })) : null, favorecido: x.favorecido.slice(0, 120), documento: x.documento.slice(0, 60),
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
    // valor novo zero (a pessoa saiu da folha, o imposto zerou): a conta é cancelada (o banco não aceita conta de R$ 0)
    const mud = r2(valor) > 0 ? { valor: r2(valor) } : { cancelado_em: new Date().toISOString(), motivo_cancelamento: 'Ajuste na tela de origem: o valor zerou' };
    const { data, error } = await banco().from('contas_pagar').update(mud).eq('id', id).is('pago_em', null).eq('atualizado_em', x.atualizado_em).select('id');
    await cb().gravou('contas_pagar');
    if (error) return 'Não foi possível ajustar a conta: ' + error.message;
    return data.length ? '' : 'A conta a pagar mudou em outra tela (ou foi paga). Nada foi gravado: confira.';
  }

  /* 13º: avos = meses do ano com 15 dias ou mais de trabalho */
  function avos13(c, ano, ate) {
    let n = 0;
    for (let m = 1; m <= 12; m++) { const p = periodoNoMes(c, `${ano}-${String(m).padStart(2, '0')}`, ate);
      if (p && p.ult - p.ini + 1 >= 15) n++; }
    return n;
  }
  function decimo(c, ano) {
    const avos = avos13(c, ano), total = r2(c.salario / 12 * avos);
    // 1ª parcela já gerada vale pelo VALOR GRAVADO (5.2): aumento depois não muda o que foi pago
    const p1 = typeof PAGAMENTOS_13 !== 'undefined' ? PAGAMENTOS_13.find(x => x.colab === c.id && x.ano === ano && x.parcela === 1) : null;
    // 1ª parcela já gerada para os outros e não para esta pessoa (entrou depois): ela não recebeu a 1ª, então a 2ª paga tudo
    const loteGerado = !p1 && typeof PAGAMENTOS_13 !== 'undefined' && PAGAMENTOS_13.some(x => x.ano === ano && x.parcela === 1);
    const primeira = p1 ? r2(p1.valor) : loteGerado ? 0 : r2(total / 2);
    const vInss = inss(total), vIr = irrf(total, vInss, c.dependentes, false);   // 13º: tributação exclusiva, sem a redução mensal
    return { avos, total, primeira, primeiraGravada: !!p1, semPrimeira: loteGerado, inss: vInss, irrf: vIr, segunda: r2(total - primeira - vInss - vIr) };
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
    return { base, terco, abono: vAbono, inss: vInss, irrf: vIr, fgts: r2((base + terco) * 0.08), liquido: r2(base + terco + vAbono - vInss - vIr) };   // FGTS não incide no abono
  }

  /* ---------- Holerite em recibo (5.5, formato Drogarema): um por página, impressão em lote ----------
     fotoHolerite(h) = o que o fechamento guarda de cada pessoa (mês fechado imprime a foto, não a conta de agora). */
  const soDig = x => String(x || '').replace(/\D/g, '');
  const fmtDoc = (d, n) => (d = soDig(d)).length !== n ? (d || '—') : n === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
    : n === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d;
  const fmtPis = d => (d = soDig(d)).length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 8)}.${d.slice(8, 10)}-${d.slice(10)}` : (d || '—');
  function fotoHolerite(h) {
    const c = h.colab, e = (typeof EMPRESAS !== 'undefined' ? EMPRESAS : []).find(x => x.id === c.empresa) || {};
    return { colab: c.id, nome: c.nome, matricula: c.matriculaContador || c.matricula, cargo: (typeof CARGOS !== 'undefined' && CARGOS[c.cargo]) || c.cargo || '',
      cbo: c.cbo || '', cpf: c.cpf || '', pis: c.pis || '', admissao: c.admissao || '', unidade: c.unidade, salario: c.salario,
      empresa: c.empresa, razao: e.razao || e.nome || '', cnpj: soDig(c.empresaCnpj) || e.cnpj || '',
      itens: h.itens.map(i => ({ codigo: i.codigo, nome: i.nome, ref: i.ref, tipo: i.tipo, valor: i.valor })),
      bruto: h.bruto, descontos: h.descontos, liquido: h.liquido, baseInss: h.baseInss || 0, baseFgts: h.baseFgts || 0, baseIr: h.baseIr || 0, fgts: h.fgts || 0,
      diasFerias: h.diasFerias || 0 };
  }
  const CSS_RECIBO = `.recibo{font:11px/1.35 Inter,Arial,sans-serif;color:#111;border:1px solid #333;padding:0;margin:0 0 14px;page-break-after:always;break-after:page}
    .recibo:last-child{page-break-after:auto;break-after:auto}.recibo table{width:100%;border-collapse:collapse}.recibo td,.recibo th{border:1px solid #333;padding:3px 5px;vertical-align:top}
    .recibo th{background:#eee;font-weight:600;text-align:left}.recibo .n{text-align:right;white-space:nowrap}.recibo .r{font-size:9px;color:#444;display:block}
    .recibo .cab td{border:0;border-bottom:1px solid #333}.recibo .itens td{border-top:0;border-bottom:0}.recibo .itens tr:last-child td{border-bottom:1px solid #333}
    .recibo .itens{min-height:200px}.recibo .assina{padding:10px 6px 6px}.recibo .linha{border-top:1px solid #333;display:inline-block;min-width:240px;margin-top:22px;text-align:center}
    @media print{body{margin:0;padding:8mm!important}.recibo{margin:0}}`;
  function recibo(r, comp) {
    const e = x => String(x ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const v = x => x ? Number(x).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
    const [a, m] = comp.split('-'), dt = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—';
    const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
    const pro = r.itens.filter(i => i.tipo === 'provento'), des = r.itens.filter(i => i.tipo === 'desconto'), linhas = [...pro, ...des];
    const vazias = Math.max(0, 12 - linhas.length);
    return `<div class="recibo"><table class="cab"><tr><td><b>${e(r.razao || 'Empresa sem razão social cadastrada')}</b><span class="r">CNPJ ${e(fmtDoc(r.cnpj, 14))}</span></td>
        <td class="n"><b>Recibo de pagamento de salário</b><span class="r">Referente ao mês: ${MESES[+m - 1]}/${a}</span></td></tr></table>
      <table><tr><th>Código</th><th>Nome do funcionário</th><th>CBO</th><th>Função</th></tr>
        <tr><td>${e(r.matricula)}</td><td><b>${e(r.nome)}</b></td><td>${e(r.cbo || '—')}</td><td>${e(r.cargo)}</td></tr>
        <tr><th>Admissão</th><th>CPF</th><th>PIS</th><th>Unidade</th></tr>
        <tr><td>${dt(r.admissao)}</td><td>${e(fmtDoc(r.cpf, 11))}</td><td>${e(fmtPis(r.pis))}</td><td>${e(typeof nomeUnidade === 'function' ? nomeUnidade(r.unidade) : r.unidade)}</td></tr></table>
      <table class="itens"><tr><th style="width:52px">Código</th><th>Descrição</th><th class="n" style="width:70px">Referência</th><th class="n" style="width:90px">Vencimentos</th><th class="n" style="width:90px">Descontos</th></tr>
        ${linhas.map(i => `<tr><td>${e(i.codigo)}</td><td>${e(i.nome)}</td><td class="n">${e(i.ref)}</td><td class="n">${i.tipo === 'provento' ? v(i.valor) : ''}</td><td class="n">${i.tipo === 'desconto' ? v(i.valor) : ''}</td></tr>`).join('')}
        ${'<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td></tr>'.repeat(vazias)}</table>
      <table><tr><td rowspan="2" style="width:50%">${r.diasFerias ? `<span class="r">${r.diasFerias} dia(s) de férias no mês: pagos no recibo de férias.</span>` : ''}</td>
          <th class="n">Total de vencimentos</th><th class="n">Total de descontos</th></tr>
        <tr><td class="n">${v(r.bruto)}</td><td class="n">${v(r.descontos)}</td></tr>
        <tr><td></td><th class="n">Valor líquido</th><td class="n"><b>${v(r.liquido) || '0,00'}</b></td></tr></table>
      <table><tr><th>Salário base</th><th>Sal. contr. INSS</th><th>Base cálc. FGTS</th><th>FGTS do mês</th><th>Base cálc. IRRF</th></tr>
        <tr><td class="n">${v(r.salario)}</td><td class="n">${v(r.baseInss)}</td><td class="n">${v(r.baseFgts)}</td><td class="n">${v(r.fgts)}</td><td class="n">${v(r.baseIr)}</td></tr></table>
      <div class="assina">Declaro ter recebido a importância líquida discriminada neste recibo.<br>
        <span class="linha">____/____/________<br><small>Data</small></span> &nbsp; &nbsp; <span class="linha">&nbsp;<br><small>Assinatura do funcionário</small></span></div></div>`;
  }
  // Abre a janela de impressão com um ou vários recibos (um por página)
  function imprimirRecibos(fotos, comp, titulo) {
    const w = window.open('', '_blank'); if (!w) return 'O navegador bloqueou a janela de impressão: permita pop-ups para este site.';
    w.document.write(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>${titulo}</title><style>${CSS_RECIBO}</style><body style="padding:16px;background:#fff">
      ${fotos.map(r => recibo(r, comp)).join('')}<script>setTimeout(()=>print(),300)<\/script></body></html>`);
    w.document.close(); return '';
  }

  /* A escala (turno do dia, folgas, faltas) fica em escala.js */
  const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

  return { codigosEventos, fotoHolerite, recibo, imprimirRecibos, periodoNoMes, diasFeriasNoMes, diasTrabalhados, descontoVT, registroVT, regraVT, CAT, categoriaFolha, r2, PARAM, evento, calendario, diaUtilAte, diaAdiantamento, conta, real, criarContas, partesColab, partesPessoas, rateioBanco, apagarContas, ajustarConta, adiantamentoPago, valorPago, inss, irrf, valorHora, valorLancamento, holerite, folha, adiantamentoDe, avos13, decimo, periodosFerias, calculoFerias, somaDias, diasNoMes };
})();
