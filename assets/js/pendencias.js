/* =====================================================================
   Gran Sabor · pendencias.js — O QUE PRECISA SER CONFERIDO, NUM LUGAR SÓ (grupo 9)
   Cada regra olha o dado de agora (nada guardado): corrigiu o dado, a pendência
   some sozinha em todas as telas. A tela Pendências, o Início e o sino do topo
   usam esta mesma lista.
   Pendência: { id, nivel: 'perigo'|'alerta'|'info', grupo, titulo, texto, tela, n }
   Precisa de: tela.js, exemplo.js (folha.js, prazos-rh.js e aprovacao.js, se carregados, entram também).
   ===================================================================== */
const PEND = (() => {
  const cb = () => { try { return casca().dadosBanco || null; } catch { return null; } };
  const REAL = typeof MODO_DEMO !== 'undefined' && !MODO_DEMO && !!cb();
  const L = t => { try { return cb()?.lista(t) || []; } catch { return []; } };
  const ORDEM = { perigo: 0, alerta: 1, info: 2 };
  const NIVEL = { perigo: 'Corrigir já', alerta: 'Conferir', info: 'Para saber' };
  // Tabelas que as regras leem (cada uma à parte: a que o perfil não abre fica vazia e não atrapalha)
  const TABELAS = ['contas_bancarias', 'contas_pagar', 'contas_receber', 'extrato_lancamentos', 'eventos_folha', 'holerites_contador', 'categorias_produto', 'insumos'];
  async function garantir() { if (!REAL) return; await Promise.all(TABELAS.map(t => cb().garantir(t).catch(() => null))); }
  const br = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '';
  const lista1 = (xs, n = 4) => xs.slice(0, n).join(', ') + (xs.length > n ? ` e mais ${xs.length - n}` : '');
  const primeiro = s => String(s || '').split(' ')[0];

  function lista(hoje = hojeISO()) {
    const r = [];
    const add = (id, nivel, grupo, titulo, texto, tela, n = 1) => { if (n) r.push({ id, nivel, grupo, titulo, texto, tela, n }); };

    /* ---------- Financeiro ---------- */
    if (REAL) {
      if (!L('contas_bancarias').some(x => x.ativo !== false))
        add('fin-sem-conta', 'perigo', 'Financeiro', 'Nenhuma conta bancária cadastrada', 'Sem conta bancária não dá para pagar nem receber. Cadastre com o saldo inicial.', 'contas_bancarias');
      const abertas = L('contas_pagar').filter(c => !c.pago_em);
      const venc = abertas.filter(c => c.vencimento < hoje).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
      add('fin-vencidas', 'perigo', 'Financeiro', `${venc.length} conta(s) a pagar vencida(s)`,
        `${reais(venc.reduce((a, c) => a + Number(c.valor), 0))} em aberto · a mais antiga venceu em ${br(venc[0]?.vencimento)}`, 'pagar', venc.length);
      const hojeV = abertas.filter(c => c.vencimento === hoje);
      add('fin-hoje', 'alerta', 'Financeiro', `${hojeV.length} conta(s) vencem hoje`, reais(hojeV.reduce((a, c) => a + Number(c.valor), 0)), 'pagar', hojeV.length);
      const rec = L('contas_receber').filter(c => !c.recebido_em && c.vencimento < hoje);
      add('fin-receber', 'alerta', 'Financeiro', `${rec.length} conta(s) a receber atrasada(s)`, reais(rec.reduce((a, c) => a + Number(c.valor), 0)) + ' sem baixa', 'receber', rec.length);
      const ext = L('extrato_lancamentos').filter(x => !x.conta_pagar_id && !x.conta_receber_id);
      // Conciliado com data de liquidação diferente da do extrato: o fluxo de caixa fica no dia errado
      const liq = x => { const c = x.conta_pagar_id ? L('contas_pagar').find(k => k.id === x.conta_pagar_id) : L('contas_receber').find(k => k.id === x.conta_receber_id); return c ? (x.conta_pagar_id ? c.pago_em : c.recebido_em) : null; };
      const difData = L('extrato_lancamentos').filter(x => (x.conta_pagar_id || x.conta_receber_id) && liq(x) && liq(x) !== x.data);
      add('fin-data-liq', 'alerta', 'Financeiro', `${difData.length} conciliação(ões) com data de liquidação diferente do extrato`, 'O fluxo de caixa usa a data de liquidação: estorne a baixa e liquide na data do extrato.', 'conciliacao', difData.length);
      // Nome do extrato diferente do favorecido do título (NOMEX, nome-extrato.js; regra de 12/12/2026)
      if (typeof NOMEX !== 'undefined') {
        const tit = x => x.conta_pagar_id ? L('contas_pagar').find(k => k.id === x.conta_pagar_id) : null;
        const nomeDif = L('extrato_lancamentos').filter(x => x.conta_pagar_id && x.aprovacao !== 'aprovada' && tit(x) && NOMEX.divergencia(x, tit(x), 'pagar'));
        const aguard = nomeDif.filter(x => x.aprovacao === 'pendente'), semJust = nomeDif.filter(x => x.aprovacao !== 'pendente');
        add('fin-aprov-conc', 'perigo', 'Financeiro', `${nomeDif.length} conciliação(ões) com nome diferente para aprovar`,
          `${aguard.length} com justificativa, ${semJust.length} sem · ${reais(nomeDif.reduce((a, x) => a + Math.abs(Number(x.valor)), 0))}`, 'aprovacao_conciliacao', nomeDif.length);
        add('fin-nome-dif', 'alerta', 'Financeiro', `${semJust.length} conciliação(ões) com nome diferente sem justificativa`,
          'Corrija o favorecido do título em Contas a pagar ou escreva a justificativa na Conciliação (vai para a aprovação da Fernanda).', 'conciliacao', semJust.length);
        const recus = L('extrato_lancamentos').filter(x => x.aprovacao === 'recusada' && !x.conta_pagar_id && !x.conta_receber_id);
        add('fin-conc-recusada', 'alerta', 'Financeiro', `${recus.length} conciliação(ões) recusada(s) na aprovação`, 'Veja o motivo na Conciliação e acerte o título.', 'conciliacao', recus.length);
      }
      add('fin-extrato', 'alerta', 'Financeiro', `${ext.length} lançamento(s) do extrato sem conciliar`, 'Ligue cada lançamento do banco à conta paga ou recebida.', 'conciliacao', ext.length);
    }

    /* ---------- Caixa e vendas ---------- */
    const caixas = typeof CAIXAS !== 'undefined' ? CAIXAS : [];
    const ontem = caixas.filter(c => !c.fechadoEm && (c.abertoEm || '').slice(0, 10) < hoje);
    add('cx-aberto', 'perigo', 'Caixa e vendas', `${ontem.length} caixa(s) aberto(s) de outro dia`, lista1(ontem.map(c => `${nomeUnidade(c.unidade)} PDV ${c.pdv || ''} (${br(c.abertoEm)})`)), 'fechamento_cx', ontem.length);
    const desde = (() => { const d = new Date(hoje + 'T12:00'); d.setDate(d.getDate() - 2); return d.toISOString().slice(0, 10); })();
    const quebra = caixas.filter(c => c.fechadoEm && c.fechadoEm.slice(0, 10) >= desde && Math.abs(c.conferencia?.diferenca || 0) >= 0.01);
    add('cx-dif', 'alerta', 'Caixa e vendas', `${quebra.length} caixa(s) com diferença no fechamento`, lista1(quebra.map(c => `${nomeUnidade(c.unidade)} ${reais(c.conferencia.diferenca)}`)), 'fechamento_cx', quebra.length);
    const cort = caixas.filter(c => c.fechadoEm && c.fechadoEm.slice(0, 10) >= desde && c.conferencia?.cortesias?.qtd);
    add('cx-cortesia', 'alerta', 'Caixa e vendas', `${cort.reduce((a, c) => a + c.conferencia.cortesias.qtd, 0)} cortesia(s) ou degustação nos caixas`, 'Sem nota fiscal: a Fernanda confere no fechamento.', 'fechamento_cx', cort.length);

    /* ---------- RH: cadastro ---------- */
    const ativos = (typeof COLABORADORES !== 'undefined' ? COLABORADORES : []).filter(c => c.ativo && c.situacao !== 'desligado');
    if (ativos.length && ativos.some(c => 'cpf' in c)) {
      const falta = {
        CPF: ativos.filter(c => !c.cpf), 'Pix ou banco': ativos.filter(c => !c.pix && !c.banco),
        'matrícula do contador': ativos.filter(c => c.temContador !== false && !c.matriculaContador), 'CNPJ da empresa': ativos.filter(c => c.temContador !== false && !c.empresaCnpj),
        PIS: ativos.filter(c => c.temCamposRH && !c.pis), CBO: ativos.filter(c => c.temCamposRH && !c.cbo), admissão: ativos.filter(c => c.semAdmissao) };
      const algum = new Set(Object.values(falta).flat().map(c => c.id));
      add('rh-cadastro', 'alerta', 'RH', `${algum.size} colaborador(es) com cadastro incompleto`,
        Object.entries(falta).filter(([, l]) => l.length).map(([k, l]) => `${l.length} sem ${k}`).join(' · '), 'colaboradores', algum.size);
    }
    // VT no holerite do contador e sem valor no cadastro (a folha não desconta)
    const hc = L('holerites_contador').filter(h => !h.cancelado_em);
    if (hc.length) {
      const ult = hc.filter(h => h.tipo === 'mensal').reduce((m, h) => h.competencia > m ? h.competencia : m, '');
      const vt = ativos.filter(c => !(c.vt > 0) && hc.some(h => h.colaborador_id === c.id && h.tipo === 'mensal' && h.competencia === ult && (h.itens || []).some(i => i.codigo === '510')));
      add('rh-vt', 'alerta', 'RH', `${vt.length} com vale-transporte no contador e sem valor no cadastro`, lista1(vt.map(c => primeiro(c.nome))) + ': a folha do sistema não desconta.', 'colaboradores', vt.length);
      const sem = new Set(hc.filter(h => !h.colaborador_id).map(h => h.cnpj + ':' + h.matricula_contador));
      add('rh-contador', 'alerta', 'RH', `${sem.size} pessoa(s) do contador sem ligação com o cadastro`, `${hc.filter(h => !h.colaborador_id).length} holerite(s) só no histórico: ligue cada pessoa ao colaborador.`, 'holerites_contador', sem.size);
    }
    const evs = L('eventos_folha').filter(e => e.ativo !== false);
    const naoRev = evs.filter(e => !e.revisado);
    add('rh-eventos', 'alerta', 'RH', `${naoRev.length} evento(s) da folha a revisar`, 'Confira incidências (INSS, FGTS, IRRF) e a categoria financeira: "Sugerir categorias" ajuda.', 'eventos_folha', naoRev.length);
    const semCat = evs.filter(e => e.revisado && e.tipo !== 'informativo' && !e.categoria_financeira_id);
    add('rh-eventos-cat', 'alerta', 'RH', `${semCat.length} evento(s) revisado(s) sem categoria financeira`, lista1(semCat.map(e => `${e.codigo} ${e.nome}`)), 'eventos_folha', semCat.length);
    // Consumo de funcionário: ninguém autorizado = o PDV não desconta
    const aut = (() => { try { return (casca().__gsDados || {}).AUTORIZACOES_CONSUMO; } catch { return null; } })();   // só lê (não cria a lista)
    if (Array.isArray(aut) && ativos.length && !aut.some(a => a.assinadaEm && !a.revogadaEm))
      add('rh-consumo', 'info', 'RH', 'Nenhum colaborador autorizou o desconto de consumo', 'Sem a autorização assinada o PDV não lança consumo de funcionário (CLT art. 462).', 'consumo_interno');
    // Folha do mês passado ainda aberta depois do dia 5
    if (typeof FECHAMENTOS_FOLHA !== 'undefined' && ativos.length && Number(hoje.slice(8)) > 5) {
      const d = new Date(hoje.slice(0, 7) + '-01T12:00'); d.setMonth(d.getMonth() - 1); const ant = d.toISOString().slice(0, 7);
      if (!FECHAMENTOS_FOLHA.some(f => f.comp === ant && !f.reabertaEm))
        add('rh-folha', 'alerta', 'RH', `Folha de ${br(ant + '-01').slice(3)} ainda aberta`, 'Feche a folha para gerar salários, INSS, FGTS e IRRF nas contas a pagar.', 'holerites');
    }
    // 13º: 1ª parcela até 30/11, 2ª até 20/12
    if (typeof PAGAMENTOS_13 !== 'undefined' && ativos.length) {
      const ano = hoje.slice(0, 4), md = hoje.slice(5);
      const falta13 = p => ativos.filter(c => (c.admissao || '') <= `${ano}-12-01` && !PAGAMENTOS_13.some(x => x.colab === c.id && String(x.ano) === ano && Number(x.parcela) === p));
      if (md >= '11-15' && md <= '11-30') { const f = falta13(1); add('rh-13-1', md >= '11-25' ? 'perigo' : 'alerta', 'RH', `1ª parcela do 13º: ${f.length} sem gerar`, `Vence em 30/11/${ano}.`, 'decimo', f.length); }
      if (md >= '12-05' && md <= '12-20') { const f = falta13(2); add('rh-13-2', md >= '12-15' ? 'perigo' : 'alerta', 'RH', `2ª parcela do 13º: ${f.length} sem gerar`, `Vence em 20/12/${ano}.`, 'decimo', f.length); }
    }
    // Aprovações do RH (aprovacao.js): o que foge do normal espera a Fernanda. Para ela, vermelho; para o RH, amarelo
    if (typeof APR !== 'undefined') {
      try {
        const apr = APR.pendentes(), eu = APR.souAprovador();
        const desc = [...new Set(apr.map(p => p.fonte.nome))].join(', ');
        add('rh-aprovar', eu ? 'perigo' : 'alerta', 'RH', eu ? `${apr.length} pedido(s) do RH esperando a sua aprovação` : `${apr.length} pedido(s) do RH aguardando ${APR.QUEM}`,
          `${desc}: ${lista1(apr.map(p => primeiro(p.titulo)))}. Só sai para o financeiro depois de aprovado.`, 'aprovacoes_rh', apr.length);
      } catch (e) { console.warn(e); }
    }
    // Prazos de férias e experiência (mesma conta do sino e do Início)
    if (typeof PRAZOS !== 'undefined') {
      try { PRAZOS.avisos().forEach(a => add(`rh-prazo-${a.tipo}-${a.colab}`, a.nivel, 'RH', a.titulo, a.texto, a.tela)); } catch (e) { console.warn(e); }
    }

    /* ---------- Cadastros: produtos e insumos ---------- */
    if (REAL) {
      const cats = L('categorias_produto').filter(c => c.ativo !== false && !c.revisada);
      add('cad-cat', 'info', 'Cadastros', `${cats.length} categoria(s) de produto a revisar`, 'A Fernanda confere cada categoria (marca "revisada").', 'categorias_produto', cats.length);
      const ins = L('insumos').filter(i => i.ativo !== false);
      const semCusto = ins.filter(i => !(Number(i.custo_medio) > 0));
      add('cad-ins-custo', 'info', 'Cadastros', `${semCusto.length} insumo(s) sem custo`, 'O custo médio entra sozinho com a primeira nota (XML).', 'insumos', semCusto.length);
    }
    const prods = typeof PRODUTOS_VENDA !== 'undefined' ? PRODUTOS_VENDA.filter(p => p.ativo !== false) : [];
    if (REAL && prods.length) {
      const semFicha = prods.filter(p => !(p.comp || []).length);
      add('cad-ficha', 'info', 'Cadastros', `${semFicha.length} produto(s) sem ficha técnica`, 'Sem ficha o CMV fica sem custo ("sem ficha" nos indicadores).', 'produtos', semFicha.length);
    }
    // Só o que a pessoa pode abrir (perfil sem a tela não vê a pendência dela)
    const libera = (() => { try { return casca().telaLiberada || (() => true); } catch { return () => true; } })();
    return r.filter(p => libera(p.tela)).sort((a, b) => ORDEM[a.nivel] - ORDEM[b.nivel]);
  }

  // Manda para o sino do topo (contador vermelho em todas as abas; popup ao entrar se houver vermelha nova)
  function avisarSino(ls = lista()) {
    try { casca().postMessage({ tipo: 'alertas', origem: 'pendencias', lista: ls.map(p => ({ nivel: p.nivel, titulo: p.titulo, texto: p.texto, tela: p.tela, id: p.id })) }, location.origin); } catch {}
  }
  // Tabelas que mudam alguma pendência (para vigiarDados)
  const VIGIAR = ['contas_bancarias', 'contas_pagar', 'contas_receber', 'extrato_lancamentos', 'caixas', 'colaboradores', 'holerites_contador', 'eventos_folha',
    'autorizacoes_consumo', 'fechamentos_folha', 'pagamentos_13', 'ferias', 'contratos_experiencia', 'escala_dias', 'categorias_produto', 'insumos', 'produtos',
    'produto_composicao', 'unidades', 'vt_mes'];
  return { REAL, ORDEM, NIVEL, garantir, lista, avisarSino, VIGIAR };
})();
