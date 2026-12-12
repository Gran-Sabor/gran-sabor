/* =====================================================================
   Gran Sabor · rescisao.js — A CONTA DA RESCISÃO, NUM LUGAR SÓ
   Projeção de rescisão (simula, só Fernanda e Alexandre) e Rescisão (lançamento, financeiro:
   lança o TRCT do contador) usam só estas funções.
   Reaproveita a folha (folha.js: INSS, IRRF, holerite do mês, 13º, férias)
   e a escala (faltas): nada é digitado de novo, tudo vem da origem.
   Regras CLT de EXEMPLO (o contador da Gran Sabor confirma):
   - Aviso prévio: 30 dias + 3 por ano completo de casa, até 90 (Lei 12.506).
     Trabalhado: 30 dias trabalhados, o que passa de 30 é indenizado.
     O aviso indenizado conta como tempo de casa (projeção) para 13º e férias.
   - Sem justa causa: tudo + multa de 40% do FGTS, saque e seguro-desemprego.
   - Pedido de demissão: sem multa nem saque; se não cumprir o aviso, desconta 30 dias.
   - Justa causa: só saldo de salário e férias vencidas (+1/3).
   - Acordo (art. 484-A): metade do aviso indenizado, multa de 20%, saque de 80%.
   - Fim da experiência: saldo, 13º e férias proporcionais, saque; sem aviso e sem multa.
   - Pagamento em até 10 dias corridos depois do último dia (art. 477).
   Mudou uma regra? Muda AQUI e sobe o ?v= na tela.
   ===================================================================== */
const RESC = (() => {
  const r2 = FOLHA.r2;
  const cb = () => { try { return casca().dadosBanco || null; } catch { return null; } };
  const banco = () => (typeof db !== 'undefined' ? db : null);
  const REAL = RH_DO_BANCO && !!cb() && !!banco();

  const TIPOS = {
    sem_justa_causa: { nome: 'Sem justa causa (empresa demite)', curto: 'Sem justa causa', multa: 0.40, saque: 1, seguro: true, aviso: 'empresa', prop: true },
    pedido_demissao: { nome: 'Pedido de demissão', curto: 'Pedido de demissão', multa: 0, saque: 0, seguro: false, aviso: 'empregado', prop: true },
    acordo:          { nome: 'Acordo entre as partes (484-A)', curto: 'Acordo', multa: 0.20, saque: 0.8, seguro: false, aviso: 'metade', prop: true },
    fim_experiencia: { nome: 'Fim do contrato de experiência', curto: 'Fim da experiência', multa: 0, saque: 1, seguro: false, aviso: null, prop: true },
    justa_causa:     { nome: 'Justa causa', curto: 'Justa causa', multa: 0, saque: 0, seguro: false, aviso: null, prop: false }
  };
  const AVISOS = { indenizado: 'Indenizado (sai já)', trabalhado: 'Trabalhado', dispensado: 'Empresa dispensa o cumprimento', descontado: 'Não cumpriu (desconta)', nao_se_aplica: 'Não se aplica' };
  // Quais formas de aviso cada tipo aceita (a primeira é a sugestão)
  const avisosDo = tipo => ({ sem_justa_causa: ['indenizado', 'trabalhado'], acordo: ['indenizado', 'trabalhado'],
    pedido_demissao: ['trabalhado', 'dispensado', 'descontado'] }[tipo] || ['nao_se_aplica']);

  /* ---------- Datas ---------- */
  const somaDias = FOLHA.somaDias;
  const dt = iso => new Date(iso + 'T12:00');
  const iso = d => d.toISOString().slice(0, 10);
  const somaMeses = (s, n) => { const d = dt(s); const dia = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n);
    d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return iso(d); };
  const anosCompletos = (de, ate) => { let n = 0; while (somaMeses(de, 12 * (n + 1)) <= somaDias(ate, 1)) n++; return n; };
  function tempoCasa(c, ate) {
    let m = 0; while (somaMeses(c.admissao, m + 1) <= somaDias(ate, 1)) m++;
    const a = Math.floor(m / 12), mm = m % 12;
    return [a ? `${a} ano${a > 1 ? 's' : ''}` : '', mm ? `${mm} ${mm > 1 ? 'meses' : 'mês'}` : ''].filter(Boolean).join(' e ') || 'menos de 1 mês';
  }
  // Avos: meses cheios desde o início + fração de 15 dias ou mais conta 1
  function avosDesde(inicio, ate) {
    let n = 0;
    while (n < 12) { const fimMes = somaDias(somaMeses(inicio, n + 1), -1);
      if (fimMes <= ate) { n++; continue; }
      if (ESC_dif(ate, somaMeses(inicio, n)) + 1 >= 15) n++;
      break; }
    return n;
  }
  const ESC_dif = (a, b) => Math.round((dt(a) - dt(b)) / 864e5);
  // 13º: avos do ano até a data = meses do calendário com 15 dias ou mais de trabalho (como em folha.js · avos13)
  function avos13Ate(c, ate) {
    const ano = ate.slice(0, 4); let n = 0;
    for (let m = 1; m <= Number(ate.slice(5, 7)); m++) {
      const mm = String(m).padStart(2, '0'), ini0 = `${ano}-${mm}-01`, fim0 = `${ano}-${mm}-${new Date(+ano, m, 0).getDate()}`;
      const ini = c.admissao > ini0 ? c.admissao : ini0, fim = ate < fim0 ? ate : fim0;
      if (ini <= fim && ESC_dif(fim, ini) + 1 >= 15) n++;
    }
    return n;
  }
  const avisoDias = (c, dataAviso) => Math.min(90, 30 + 3 * anosCompletos(c.admissao, dataAviso));
  const emExperiencia = (c, data) => !c.semAdmissao && ESC_dif(data, c.admissao) < 90;

  /* ---------- Cálculo ----------
     op: { tipo, aviso, dataAviso, saida (último dia trabalhado), saldoFgts (opcional) }
     Devolve as verbas (como num TRCT), descontos, líquido, FGTS, multa, custo e prazos. */
  function calcular(c, op) {
    const T = TIPOS[op.tipo] || TIPOS.sem_justa_causa;
    const aviso = avisosDo(op.tipo).includes(op.aviso) ? op.aviso : avisosDo(op.tipo)[0];
    const saida = op.saida, dataAviso = op.dataAviso || saida, comp = saida.slice(0, 7);
    const alertas = [];
    const itens = [], add = (grupo, nome, ref, valor, tipo = 'provento', inc = {}) => { valor = r2(valor); if (valor > 0) itens.push({ grupo, nome, ref, valor, tipo, ...inc }); };

    // Aviso prévio
    const dAviso = avisoDias(c, dataAviso);
    let indenizados = 0, descontoAviso = 0;
    if (T.aviso === 'empresa') indenizados = aviso === 'indenizado' ? dAviso : Math.max(0, dAviso - 30);
    if (T.aviso === 'metade') indenizados = aviso === 'indenizado' ? Math.floor(dAviso / 2) : Math.floor(Math.max(0, dAviso - 30) / 2);
    if (T.aviso === 'empregado' && aviso === 'descontado') descontoAviso = 30;
    const projetada = somaDias(saida, indenizados);

    // 1. Saldo de salário (dias do mês até a saída) + o que já foi lançado no mês (horas extras, faltas, consumo, vale)
    const ini = c.admissao.slice(0, 7) === comp ? Number(c.admissao.slice(8)) : 1;
    const diasSaldo = Math.max(0, Math.min(30, Number(saida.slice(8))) - ini + 1);
    add('salario', 'Saldo de salário', `${diasSaldo} dias`, c.salario / 30 * diasSaldo, 'provento', { inss: true, fgts: true, irrf: true });
    // Holerite do mês SÓ até a saída (5.10): cargo de confiança, quebra de caixa e vale-transporte proporcionais aos dias
    const hol = FOLHA.holerite(c, comp, { ate: saida });
    hol.itens.filter(i => ![COD_FOLHA.salario, COD_FOLHA.inss, COD_FOLHA.irrf, COD_FOLHA.arredondamento, COD_FOLHA.uniforme, COD_FOLHA.gorjeta, COD_FOLHA.gorjetaDesconto].includes(i.codigo))
      .forEach(i => add('salario', `${i.nome}`, i.ref, i.valor, i.tipo, { codigo: i.codigo, inss: i.inss, fgts: i.fgts, irrf: i.irrf }));

    // 2. Aviso prévio indenizado
    if (indenizados) add('aviso', 'Aviso prévio indenizado', `${indenizados} dias${T.aviso === 'metade' ? ' (metade)' : ''}`, c.salario / 30 * indenizados, 'provento', { fgts: true });
    if (descontoAviso) add('aviso', 'Aviso prévio não cumprido (desconto)', '30 dias', c.salario, 'desconto');

    // 3. 13º proporcional (até a saída) e sobre o aviso (até a data projetada)
    const ano = Number(saida.slice(0, 4)), fimAno = `${ano}-12-31`;
    const avos13 = T.prop ? avos13Ate(c, saida) : 0;
    // Projeção que passa de dezembro: os avos do ano seguinte também entram
    const avos13Proj = !T.prop ? 0 : avos13Ate(c, projetada < fimAno ? projetada : fimAno) + (projetada > fimAno ? avos13Ate(c, projetada) : 0);
    add('decimo', '13º salário proporcional', `${avos13}/12`, c.salario / 12 * avos13, 'provento', { d13: true, fgts: true });
    add('decimo', '13º sobre o aviso indenizado', `${avos13Proj - avos13}/12`, c.salario / 12 * (avos13Proj - avos13), 'provento', { d13: true, fgts: true });
    const adiant13 = (typeof PAGAMENTOS_13 !== 'undefined' ? PAGAMENTOS_13 : []).filter(p => p.colab === c.id && p.ano === ano && p.parcela === 1 && pago13(p)).reduce((s, p) => s + (p.valor || 0), 0);
    add('decimo', '13º · 1ª parcela já paga', '', Math.min(adiant13, c.salario / 12 * avos13Proj), 'desconto');

    // 4. Férias: vencidas (dobro se passou do limite) e proporcionais (até a data projetada); +1/3
    const ps = FOLHA.periodosFerias(c, projetada);
    ps.filter(p => p.completo && p.saldo > 0).forEach(p => {
      const dobro = p.limite < saida, v = c.salario / 30 * p.saldo * (dobro ? 2 : 1);
      add('ferias', `Férias vencidas ${dataBR(p.aquisitivo + 'T12:00')} a ${dataBR(p.fimAquisitivo + 'T12:00')}${dobro ? ' (em dobro)' : ''}`, `${p.saldo} dias`, v);
      add('ferias', '1/3 sobre férias vencidas', '', v / 3);
      if (dobro) alertas.push('Há férias vencidas fora do prazo: saem em dobro.');
    });
    const aberto = ps.find(p => !p.completo);
    if (T.prop && aberto) {
      const avosF = avosDesde(aberto.aquisitivo, projetada), diasF = r2(Math.max(0, aberto.direito * avosF / 12 - aberto.usados));
      const vProp = c.salario / 30 * diasF;
      add('ferias', 'Férias proporcionais', `${avosF}/12 · ${numero(diasF, 1)} d`, vProp);
      add('ferias', '1/3 sobre férias proporcionais', '', vProp / 3);
    }

    // 5. Impostos: INSS e IRRF do mês (saldo + variáveis) e do 13º (à parte). Aviso e férias indenizados: isentos.
    const soma = f => itens.filter(f).reduce((a, i) => a + (i.tipo === 'provento' ? i.valor : -i.valor), 0);
    const baseInss = Math.max(0, r2(soma(i => i.grupo === 'salario' && i.inss)));
    const baseIr = Math.max(0, r2(soma(i => i.grupo === 'salario' && i.irrf)));
    const inss = FOLHA.inss(baseInss), irrf = FOLHA.irrf(baseIr, inss, c.dependentes);
    const total13 = r2(itens.filter(i => i.d13).reduce((a, i) => a + i.valor, 0));
    const inss13 = FOLHA.inss(total13), irrf13 = FOLHA.irrf(total13, inss13, c.dependentes, false);
    add('impostos', 'INSS', `base ${reais(baseInss)}`, inss, 'desconto');
    add('impostos', 'IRRF', '', irrf, 'desconto');
    add('impostos', 'INSS sobre 13º', `base ${reais(total13)}`, inss13, 'desconto');
    add('impostos', 'IRRF sobre 13º', '', irrf13, 'desconto');

    const bruto = r2(itens.filter(i => i.tipo === 'provento').reduce((a, i) => a + i.valor, 0));
    const descontos = r2(itens.filter(i => i.tipo === 'desconto').reduce((a, i) => a + i.valor, 0));
    let liquido = r2(bruto - descontos);
    if (liquido < 0) { alertas.push(`Os descontos passam das verbas em ${reais(-liquido)}: o líquido fica zero e a diferença não pode ser cobrada além do limite legal (confira com o contador).`); liquido = 0; }

    // 6. FGTS: depósito do mês, do aviso e do 13º; multa sobre o saldo (informado ou estimado) + esses depósitos
    // Saque: saldo × (100%, 80% no acordo, 0%) + a multa, que vai inteira para o colaborador
    const baseFgts = Math.max(0, r2(soma(i => (i.grupo === 'salario' && i.fgts) || i.grupo === 'aviso' && i.tipo === 'provento' || i.d13)));
    const fgtsRescisao = r2(baseFgts * 0.08);
    const informado = op.saldoFgts != null && op.saldoFgts !== '' && !isNaN(op.saldoFgts);
    const saldoFgts = informado ? Number(op.saldoFgts) : estimarSaldoFgts(c, saida);
    const baseMulta = r2(saldoFgts + fgtsRescisao), multa = r2(baseMulta * T.multa);
    const guiaFgts = r2(fgtsRescisao + multa);
    const custo = r2(bruto + guiaFgts);

    if (op.tipo === 'fim_experiencia' && !emExperiencia(c, saida)) alertas.push('Pela admissão, este contrato já passou dos 90 dias de experiência: o tipo certo seria outro.');
    if (op.tipo !== 'fim_experiencia' && op.tipo !== 'justa_causa' && emExperiencia(c, saida)) alertas.push('Ainda em experiência: se a empresa encerrar antes do fim do contrato, a regra é a do art. 479 (metade dos dias que faltam). Confira com o contador.');
    if (saida < dataAviso) alertas.push('O último dia é antes do aviso.');
    if (T.aviso === 'empresa' && aviso === 'trabalhado' && ESC_dif(saida, dataAviso) + 1 < 30) alertas.push('Aviso trabalhado: o último dia deveria ser 30 dias depois do aviso.');
    if (c.semAdmissao) alertas.unshift('Sem data de admissão no cadastro: aviso, 13º, férias e FGTS ficam errados. Preencha a admissão em Colaboradores.');
    if (c.situacao === 'afastado') alertas.push('Colaborador afastado: confira estabilidade antes de desligar.');

    return { c, op: { ...op, aviso }, T, itens, bruto, descontos, liquido, avisoDias: dAviso, indenizados, projetada,
      inss, irrf, inss13, irrf13, fgtsRescisao, saldoFgts: r2(saldoFgts), fgtsEstimado: !informado, baseMulta, multa, guiaFgts, custo,
      saque: r2((saldoFgts + fgtsRescisao) * T.saque + multa), prazo: somaDias(saida, 10), tempo: tempoCasa(c, saida), alertas };
  }
  // Sem o extrato da Caixa: 8% do salário de hoje por mês de casa, com o 13º (é só uma estimativa)
  function estimarSaldoFgts(c, ate) {
    if (c.semAdmissao) return 0;
    let m = 0; while (somaMeses(c.admissao, m + 1) <= somaDias(ate, 1)) m++;
    return r2(c.salario * 0.08 * m * 13 / 12);
  }
  function pago13(p) { return p.pagoEm || (p.conta && (FOLHA.conta(p.conta) || {}).pagoEm); }   // 13º no banco (5.2): conta real

  /* ---------- Dados (banco ou exemplo) ---------- */
  const memoria = () => dadoComum('RESCISOES', () => []);
  const lista = () => REAL ? cb().lista('rescisoes') : memoria();
  async function garantir() { if (REAL) await cb().garantir('rescisoes', 'contas_pagar', 'categorias_financeiras'); }
  const opDe = r => ({ tipo: r.tipo, aviso: r.aviso, dataAviso: r.data_aviso, saida: r.data_saida, saldoFgts: r.saldo_fgts == null ? null : Number(r.saldo_fgts) });
  function conta(id) {
    if (!id) return null;
    if (REAL) { const x = cb().lista('contas_pagar').find(y => y.id === id); return x ? { valor: Number(x.valor), pagoEm: x.pago_em, vencimento: x.vencimento } : null; }
    const x = CONTAS_PAGAR.find(y => y.id === id); return x ? { valor: x.valor, pagoEm: x.pagoEm, vencimento: x.vencimento } : null;
  }

  // Registrar: relê o colaborador, refaz a conta e confere com o que a pessoa viu; depois grava tudo de uma vez
  // Todas as contas a pagar de uma rescisão (líquido ou parcelas, FGTS, INSS, IRRF), na ordem do vencimento
  const ehDa = (ch, id) => !!ch && (ch === `rescisao:${id}` || ch.startsWith(`rescisao-parc:${id}:`) || ['fgts', 'inss', 'irrf'].some(t => ch === `rescisao-${t}:${id}`));
  function contas(r) {
    const ls = REAL ? cb().lista('contas_pagar').filter(x => ehDa(x.chave_importacao, r.id) || [r.conta_pagar_id, r.conta_fgts_id].includes(x.id))
        .map(x => ({ id: x.id, valor: Number(x.valor), pagoEm: x.pago_em, vencimento: x.vencimento, forma: x.forma || '', documento: x.documento || '', chave: x.chave_importacao || '' }))
      : CONTAS_PAGAR.filter(x => ehDa(x.chave, r.id) || [r.conta_pagar_id, r.conta_fgts_id].includes(x.id))
        .map(x => ({ id: x.id, valor: x.valor, pagoEm: x.pagoEm, vencimento: x.vencimento, forma: x.forma || '', documento: x.documento || '', chave: x.chave || '' }));
    return ls.sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  }
  // Parcelas do líquido (à vista = uma). Soma = líquido da conta de hoje.
  const liquidoDe = r => contas(r).filter(x => x.chave === `rescisao:${r.id}` || x.chave.startsWith(`rescisao-parc:${r.id}:`) || (!x.chave && x.id === r.conta_pagar_id));
  const FORMAS = ['Pix', 'Boleto', 'FGTS'];
  // Divide o líquido em n parcelas mensais a partir do prazo (centavos na última)
  function sugerirParcelas(liquido, n, primeiro, forma = 'Pix') {
    const base = Math.floor(liquido / n * 100) / 100;
    return Array.from({ length: n }, (_, i) => {
      const d = new Date(primeiro + 'T12:00'), dia = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + i); d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
      return { vencimento: d.toISOString().slice(0, 10), valor: i === n - 1 ? FOLHA.r2(liquido - base * (n - 1)) : base, forma };
    });
  }
  function conferirParcelas(ps, liquido) {
    if (!ps.length) return 'Informe ao menos uma parcela.';
    if (ps.length > 24) return 'No máximo 24 parcelas.';
    if (ps.some(p => !p.vencimento || !(p.valor > 0) || !FORMAS.includes(p.forma))) return 'Cada parcela precisa de vencimento, valor maior que zero e forma (Pix, Boleto ou FGTS).';
    const soma = FOLHA.r2(ps.reduce((a, p) => a + p.valor, 0));
    if (Math.abs(soma - liquido) > 0.009) return `As parcelas somam ${reais(soma)} e o líquido é ${reais(liquido)}: ajuste os valores.`;
    return '';
  }

  /* Lançar (tela Rescisão (lançamento), financeiro): os valores vêm do TRCT do CONTADOR, digitados.
     v = { liquido, guiaFgts, inss, irrf, vencimento }. Relê o cadastro na hora e grava tudo de uma vez:
     colaborador desligado + rescisão + contas a pagar (líquido à vista ou parcelado, FGTS, INSS, IRRF). */
  const prazoDe = saida => somaDias(saida, 10);   // art. 477: até 10 dias depois do último dia
  const guiaDe = saida => { const d = new Date(saida + 'T12:00'); d.setDate(1); d.setMonth(d.getMonth() + 1); d.setDate(20); return d.toISOString().slice(0, 10); };
  function conferirLancamento(op, v) {
    if (!TIPOS[op.tipo]) return 'Escolha o tipo de desligamento.';
    if (!op.dataAviso || !op.saida) return 'Informe a data do aviso e o último dia trabalhado.';
    if (op.saida < op.dataAviso) return 'O último dia não pode ser antes da data do aviso.';
    if (['liquido', 'guiaFgts', 'inss', 'irrf'].some(k => !(v[k] >= 0))) return 'Informe os valores do TRCT do contador (zero quando não houver).';
    if (!(v.liquido > 0) && !(v.guiaFgts > 0)) return 'Informe ao menos o líquido ou a guia do FGTS do TRCT.';
    if (!v.vencimento) return 'Informe o vencimento.';
    return '';
  }
  async function lancar(foto, op, v, obs = '', parcelas = null) {
    const c = COLABORADORES.find(x => x.id === foto.c.id);
    if (!c) return 'Colaborador não encontrado.';
    const mudou = mudouDesde(foto.c, c, ['situacao', 'unidade', 'atualizado_em'], 'O cadastro do colaborador');
    if (mudou) return mudou;
    if (c.situacao === 'desligado') return 'Este colaborador já está desligado.';
    if (lista().some(r => r.colaborador_id === c.id)) return 'Já existe uma rescisão registrada para este colaborador.';
    const e0 = conferirLancamento(op, v); if (e0) return e0;
    const r2v = k => FOLHA.r2(v[k] || 0), liq = r2v('liquido'), fg = r2v('guiaFgts'), vInss = r2v('inss'), vIrrf = r2v('irrf');
    const fav = `Rescisão · ${c.nome}`;
    const ps = parcelas && parcelas.length ? parcelas : [{ vencimento: v.vencimento, valor: liq, forma: '' }];
    if (liq > 0 && parcelas && parcelas.length) { const e = conferirParcelas(ps, liq); if (e) return e; }
    const aviso = avisosDo(op.tipo).includes(op.aviso) ? op.aviso : avisosDo(op.tipo)[0];
    if (REAL) {
      const cats = cb().lista('categorias_financeiras').filter(x => x.tipo === 'despesa' && x.ativo);
      const cat = cats.find(x => x.codigo === '4.10') || cats.find(x => /rescis/i.test(x.nome)) || cats.find(x => /sal[aá]rio|folha/i.test(x.nome)) || cats.find(x => /pessoal|folha/i.test(x.grupo)) || null;
      if (!cat) return 'Cadastre antes uma categoria financeira de folha (ex.: 4.10 Rescisões) em Cadastros › Categoria financeira: toda conta a pagar precisa de categoria.';
      const catFgts = FOLHA.categoriaFolha('fgts', cats), catInss = FOLHA.categoriaFolha('inss', cats), catIrrf = FOLHA.categoriaFolha('irrf', cats);
      if ((vInss > 0 && !catInss) || (vIrrf > 0 && !catIrrf)) return 'Cadastre antes as categorias financeiras 4.05 INSS e 2.04 Tributos federais (DARF): as guias da rescisão viram contas a pagar.';
      const { error } = await banco().rpc('registrar_rescisao', { p_colaborador: c.id, p_visto_em: c.atualizado_em, p_tipo: op.tipo, p_aviso: aviso,
        p_data_aviso: op.dataAviso, p_data_saida: op.saida, p_saldo_fgts: null, p_obs: obs.slice(0, 500),
        p_liquido: liq, p_guia_fgts: fg, p_categoria: cat.id, p_favorecido: fav, p_vencimento: v.vencimento,
        p_inss: vInss, p_irrf: vIrrf, p_cat_fgts: catFgts?.id || null, p_cat_inss: catInss?.id || null, p_cat_irrf: catIrrf?.id || null,
        p_parcelas: parcelas && parcelas.length ? ps.map(p => ({ vencimento: p.vencimento, valor: FOLHA.r2(p.valor), forma: p.forma })) : null });
      await cb().gravou('rescisoes', 'contas_pagar', 'colaboradores');
      if (error) return error.code === '23505' ? 'Alguém registrou a rescisão deste colaborador agora em outra tela.' : error.message;
      return '';
    }
    const id = 'rs' + Date.now(), un = c.unidade, base = { fornecedor: null, categoria: '4.10', unidade: un, empresa: UNIDADE_EMPRESA[un], centro: null, vencimento: v.vencimento, pagoEm: null, valorPago: null, forma: '', origem: 'folha' };
    const cf = fg > 0 ? 'cg' + Date.now() : null;
    let cp = null;
    if (liq > 0) ps.slice().sort((a, b) => a.vencimento.localeCompare(b.vencimento)).forEach((p, i, l) => {
      const idc = 'cr' + Date.now() + '_' + i; if (!i) cp = idc;
      CONTAS_PAGAR.push({ ...base, id: idc, favorecido: fav, documento: l.length > 1 ? `Rescisão (TRCT) ${i + 1}/${l.length}` : 'Rescisão (TRCT)', valor: FOLHA.r2(p.valor), vencimento: p.vencimento, forma: p.forma,
        obs: l.length > 1 ? `Rescisão parcelada, parcela ${i + 1} de ${l.length} (${p.forma}). Lançado na tela Rescisão (lançamento).` : 'Líquido do TRCT. Lançado na tela Rescisão (lançamento).',
        chave: l.length > 1 ? `rescisao-parc:${id}:${i + 1}` : `rescisao:${id}` }); });
    if (cf) CONTAS_PAGAR.push({ ...base, id: cf, categoria: FOLHA.CAT.fgts[3], favorecido: 'FGTS rescisório', documento: 'Guia FGTS · rescisão', valor: fg, forma: 'FGTS', obs: 'FGTS do mês, do aviso e do 13º + multa. ' + fav, chave: `rescisao-fgts:${id}` });
    const guia = guiaDe(op.saida);
    if (vInss > 0) CONTAS_PAGAR.push({ ...base, id: 'ci' + Date.now(), categoria: FOLHA.CAT.inss[3], favorecido: 'Receita Federal (INSS)', documento: 'INSS · rescisão', forma: 'Guia', valor: vInss, vencimento: guia, obs: fav, chave: 'rescisao-inss:' + id });
    if (vIrrf > 0) CONTAS_PAGAR.push({ ...base, id: 'cd' + Date.now(), categoria: FOLHA.CAT.irrf[3], favorecido: 'Receita Federal (IRRF)', documento: 'IRRF · rescisão (DARF)', forma: 'DARF', valor: vIrrf, vencimento: guia, obs: fav, chave: 'rescisao-irrf:' + id });
    memoria().push({ id, colaborador_id: c.id, tipo: op.tipo, aviso, data_aviso: op.dataAviso, data_saida: op.saida, saldo_fgts: null,
      liquido: liq, guia_fgts: fg, inss: vInss, irrf: vIrrf, conta_pagar_id: cp, conta_fgts_id: cf, obs, criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() });
    Object.assign(c, { situacao: 'desligado', demissao: op.saida, ativo: false, atualizado_em: new Date().toISOString() });
    avisarMudanca('rescisoes', 'contas_pagar', 'colaboradores');
    return '';
  }
  async function desfazer(foto) {
    const r = lista().find(x => x.id === foto.id);
    if (!r || r.atualizado_em !== foto.atualizado_em) return 'Esta rescisão mudou em outra tela. Nada foi desfeito: confira.';
    if (contas(r).some(x => x.pagoEm)) return 'Uma das contas desta rescisão já foi paga. Não dá para desfazer: a diferença vira acerto.';
    if (REAL) {
      const { error } = await banco().rpc('desfazer_rescisao', { p_id: r.id, p_visto_em: r.atualizado_em });
      await cb().gravou('rescisoes', 'contas_pagar', 'colaboradores');
      return error ? error.message : '';
    }
    for (let i = CONTAS_PAGAR.length - 1; i >= 0; i--) { const x = CONTAS_PAGAR[i];
      if ([r.conta_pagar_id, r.conta_fgts_id].includes(x.id) || ehDa(x.chave, r.id)) CONTAS_PAGAR.splice(i, 1); }
    const c = COLABORADORES.find(x => x.id === r.colaborador_id);
    if (c) Object.assign(c, { situacao: 'ativo', demissao: '', ativo: true, atualizado_em: new Date().toISOString() });
    memoria().splice(memoria().indexOf(r), 1);
    avisarMudanca('rescisoes', 'contas_pagar', 'colaboradores');
    return '';
  }

  return { REAL, TIPOS, AVISOS, avisosDo, avisoDias, calcular, tempoCasa, emExperiencia, lista, garantir, opDe, conta, contas, liquidoDe, FORMAS, sugerirParcelas, conferirParcelas, lancar, prazoDe, guiaDe, desfazer, somaDias };
})();
