/* =====================================================================
   Gran Sabor · escala.js — A ESCALA NUM LUGAR SÓ
   Quem trabalha em cada dia, em qual turno e unidade, faltas, cobertura
   mínima e freelancers. A tela Escala, a Configuração, Faltas, Freelancers
   e a folha (desconto de falta) usam estas mesmas funções.
   Regra do dia (da mais forte para a mais fraca):
     fora do contrato > férias > afastado > exceção do dia (troca, folga,
     falta, atestado) > unidade fechada > padrão de folgas do colaborador.
   Dados: com o banco, as tabelas escala_* / feriados / freelancers /
   freela_diarias lidas pela casca (dados-banco.js), ao vivo pelo Realtime.
   Sem o banco: os mesmos formatos em memória (exemplo), avisando as abas.
   ===================================================================== */
const ESC = (() => {
  const cb = () => { try { return casca().dadosBanco || null; } catch { return null; } };
  const banco = () => (typeof db !== 'undefined' ? db : null);
  const REAL = RH_DO_BANCO && !!cb();   // ler basta a casca; gravar usa o db da tela (banco.js)
  const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

  /* ---------- Datas e horas ---------- */
  const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const difDias = (a, b) => Math.round((new Date(a + 'T12:00') - new Date(b + 'T12:00')) / 864e5);
  const dow = iso => new Date(iso + 'T12:00').getDay();
  const hm = t => t ? String(t).slice(0, 5) : '';
  const minutos = t => { if (!t) return null; const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  const hhmm = m => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  // intervalo [a, b) em minutos; saída menor que a entrada = passa da meia-noite
  const faixa = (ini, fim) => { let a = minutos(ini), b = minutos(fim); if (a == null || b == null) return null; if (b <= a) b += 1440; return [a, b]; };
  const mod = (a, n) => ((a % n) + n) % n;
  const dm = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '';

  /* ---------- Exemplo (mesmo formato das tabelas do banco) ---------- */
  function semente(t) {
    const agora = new Date().toISOString(), id = (p, i) => `${p}${i}`;
    if (t === 'escala_turnos') return Object.entries(TURNOS).filter(([k]) => k !== 'F').map(([codigo, [nome, h]], i) => {
      const [entrada, saida] = h.split('–'); return { id: id('t', codigo), codigo, nome, entrada, saida, intervalo_min: 60, ordem: i + 1, ativo: true, atualizado_em: agora }; });
    if (t === 'escala_funcionamento') {
      const r = [], add = (un, d, aberta, abre, fecha, minimo) => r.push({ id: id('h', un + d), unidade_id: un, dia_semana: d, aberta, abre, fecha, minimo, atualizado_em: agora });
      ['loja1', 'loja2', 'loja3'].forEach(un => { for (let d = 1; d <= 6; d++) add(un, d, true, '06:00', '22:20', 1); add(un, 0, true, '06:00', '16:00', 1); });
      for (let d = 1; d <= 6; d++) add('central', d, true, '06:00', '15:00', 1); add('central', 0, false, null, null, 0);
      for (let d = 1; d <= 5; d++) add('escritorio', d, true, '08:00', '18:00', 1); add('escritorio', 6, false, null, null, 0); add('escritorio', 0, false, null, null, 0);
      return r;
    }
    if (t === 'escala_padrao') return COLABORADORES.map(c => {
      const h = [...c.matricula].reduce((a, x) => a + x.charCodeAt(0), 0), com = c.turno === 'C';
      return { id: id('p', c.id), colaborador_id: c.id, regime: 'semanal', folgas: com ? [6] : [1 + (h % 6)], domingo: com ? 'folga' : 'dois_um', domingo_ref: com ? null : somaDias('2026-01-04', 7 * (h % 3)),
        ciclo_trabalho: null, ciclo_folga: null, ciclo_ref: null, turno_sabado: null, turno_domingo: null, atualizado_em: agora };
    });
    if (t === 'escala_dias') return COLABORADORES.some(c => c.id === 'c0304') ? [{ id: 'd1', colaborador_id: 'c0304', data: diasDaqui(-2), tipo: 'falta', turno: null, unidade_id: null, obs: 'Não avisou', atualizado_em: agora }] : [];
    if (t === 'freelancers') return [
      { id: 'fl1', nome: 'Freelancer Exemplo A', cpf: null, telefone: '', pix: 'pix-exemplo-a', funcao: 'Ajud. cozinha', diaria: 120, ativo: true, obs: '', atualizado_em: agora },
      { id: 'fl2', nome: 'Freelancer Exemplo B', cpf: null, telefone: '', pix: '', funcao: 'Atendente', diaria: 110, ativo: true, obs: '', atualizado_em: agora },
      { id: 'fl3', nome: 'Freelancer Exemplo C', cpf: null, telefone: '', pix: 'pix-exemplo-c', funcao: '', diaria: 0, ativo: true, cadastro_pendente: true, obs: '', atualizado_em: agora }];
    if (t === 'freela_diarias') return [
      { id: 'fd1', freelancer_id: 'fl1', unidade_id: 'loja3', data: diasDaqui(-2), entrada: '10:00', saida: '18:20', funcao: 'Ajud. cozinha', motivo: 'falta', cobre_colaborador_id: 'c0304', valor: 120, forma_pagamento: 'banco', situacao: 'trabalhou', avaliacao: 4, previsao_pagamento: diasDaqui(3), conta_pagar_id: null, obs: '', atualizado_em: agora },
      { id: 'fd3', freelancer_id: 'fl3', unidade_id: 'loja2', data: diasDaqui(-1), entrada: '11:00', saida: '15:00', funcao: 'Atendente', motivo: 'demanda', cobre_colaborador_id: null, valor: 70, forma_pagamento: 'dinheiro', situacao: 'combinada', conta_pagar_id: null, obs: '', atualizado_em: agora },
      { id: 'fd2', freelancer_id: 'fl2', unidade_id: 'loja1', data: diasDaqui(2), entrada: '11:00', saida: '15:00', funcao: 'Atendente', motivo: 'demanda', cobre_colaborador_id: null, valor: 60, forma_pagamento: 'banco', situacao: 'combinada', conta_pagar_id: null, obs: 'Evento na região', atualizado_em: agora }];
    return [];
  }
  const L = t => REAL ? cb().lista(t) : dadoComum('ESC_' + t, () => semente(t));

  /* ---------- Unidades: no banco a ligação é pelo id; nas telas, pelo código (loja1...) ---------- */
  const unidadesBanco = () => REAL ? cb().lista('unidades') : [];
  const unCod = id => REAL ? ((unidadesBanco().find(u => u.id === id) || {}).codigo || '') : id;
  const unId = cod => REAL ? ((unidadesBanco().find(u => u.codigo === cod) || {}).id || null) : cod;
  const unidadesEscala = () => UNIDADES.filter(u => u.id !== 'todas');

  /* ---------- Cadastros da escala ---------- */
  const turnos = () => L('escala_turnos').filter(t => t.ativo).sort((a, b) => a.ordem - b.ordem || a.codigo.localeCompare(b.codigo));
  const turno = cod => L('escala_turnos').find(t => t.codigo === cod) || null;
  const funcionamento = (un, d) => L('escala_funcionamento').find(f => unCod(f.unidade_id) === un && f.dia_semana === d) || null;
  const padraoDe = cId => L('escala_padrao').find(p => p.colaborador_id === cId) || null;
  const excecao = (cId, iso) => L('escala_dias').find(x => x.colaborador_id === cId && x.data === iso) || null;
  const feriados = () => REAL ? L('feriados') : Object.entries(FERIADOS).map(([data, nome]) => ({ id: data, data, nome })).sort((a, b) => a.data.localeCompare(b.data));
  const freelancers = () => L('freelancers');
  const freelancer = id => freelancers().find(f => f.id === id) || { nome: '?' };
  const diarias = () => L('freela_diarias');
  const valeDiaria = x => !['cancelada', 'nao_veio'].includes(x.situacao);

  /* ---------- O dia de um colaborador ---------- */
  // tipo: turno | folga | falta | atestado | abonada | ferias | afastado | fechada | fora
  function dia(c, iso) {
    if (!c || !c.id) return { tipo: 'fora' };
    if ((!c.semAdmissao && c.admissao > iso) || (c.demissao && iso > c.demissao) || (c.situacao === 'desligado' && !c.demissao)) return { tipo: 'fora' };
    if (c.situacao === 'ferias' || FERIAS.some(f => f.colab === c.id && iso >= f.inicio && iso <= somaDias(f.inicio, f.dias - 1))) return { tipo: 'ferias' };
    if (c.situacao === 'afastado') return { tipo: 'afastado' };
    const ex = excecao(c.id, iso);
    if (ex) return ex.tipo === 'turno' ? { tipo: 'turno', turno: ex.turno, entrada: ex.entrada || null, saida: ex.saida || null, unidade: ex.unidade_id ? unCod(ex.unidade_id) : c.unidade, origem: 'dia', ex }
      : { tipo: ex.tipo, origem: 'dia', ex };
    return padrao(c, iso);
  }
  function padrao(c, iso) {
    const d = dow(iso), f = funcionamento(c.unidade, d);
    if (f && !f.aberta) return { tipo: 'fechada', origem: 'padrao' };
    const p = padraoDe(c.id) || { regime: 'semanal', folgas: [], domingo: 'folga', semPadrao: true };
    // horário próprio do padrão (entrada/saída) vale nos dias sem turno diferente de sábado/domingo
    const trab = () => { const tf = (d === 6 && p.turno_sabado) || (d === 0 && p.turno_domingo);
      return { tipo: 'turno', turno: tf || c.turno, entrada: !tf && p.entrada ? p.entrada : null, saida: !tf && p.saida ? p.saida : null,
        almocoInicio: !tf && p.almoco_inicio ? p.almoco_inicio : null, almocoFim: !tf && p.almoco_fim ? p.almoco_fim : null, unidade: c.unidade, origem: 'padrao', semPadrao: p.semPadrao }; };
    const folga = { tipo: 'folga', origem: 'padrao', semPadrao: p.semPadrao };
    if (p.regime === 'ciclo' && p.ciclo_ref && p.ciclo_trabalho && p.ciclo_folga)
      return mod(difDias(iso, p.ciclo_ref), p.ciclo_trabalho + p.ciclo_folga) < p.ciclo_folga ? folga : trab();
    if (d === 0) {
      if (p.domingo === 'trabalha') return trab();
      const ciclo = p.domingo === 'alternado' ? 2 : p.domingo === 'dois_um' ? 3 : 0;
      if (!ciclo) return folga;
      return p.domingo_ref && mod(Math.round(difDias(iso, p.domingo_ref) / 7), ciclo) === 0 ? folga : trab();
    }
    return (p.folgas || []).map(Number).includes(d) ? folga : trab();
  }
  const trabalha = r => r.tipo === 'turno';
  const SIGLA = { folga: 'F', falta: 'FA', atestado: 'AT', abonada: 'AB', ferias: 'Fér', afastado: 'Af', fechada: '–', fora: '' };
  const NOME = { turno: 'Trabalha', folga: 'Folga', falta: 'Falta (desconta)', atestado: 'Atestado', abonada: 'Falta abonada', ferias: 'Férias', afastado: 'Afastado', fechada: 'Unidade fechada', fora: 'Fora do contrato' };
  // Entrada e saída do dia: horário digitado (livre) ou o do turno
  const horas = r => { if (r.tipo !== 'turno') return null; if (r.entrada && r.saida) return { entrada: r.entrada, saida: r.saida, livre: true };
    const t = turno(r.turno); return t ? { entrada: t.entrada, saida: t.saida, livre: false } : null; };
  const sigla = r => r.tipo === 'turno' ? (horas(r)?.livre ? hm(r.entrada) : r.turno || '?') : SIGLA[r.tipo] ?? '';
  const horario = r => { const h = horas(r); return h ? `${hm(h.entrada)}–${hm(h.saida)}` : ''; };

  /* ---------- Cobertura: quantas pessoas ao mesmo tempo, de meia em meia hora ---------- */
  function cobertura(un, iso) {
    const f = funcionamento(un, dow(iso));
    const pessoas = COLABORADORES.filter(c => c.ativo).map(c => ({ c, r: dia(c, iso) })).filter(x => trabalha(x.r) && x.r.unidade === un);
    const extras = diarias().filter(x => unCod(x.unidade_id) === un && x.data === iso && valeDiaria(x));
    const base = { n: pessoas.length + extras.length, pessoas, extras, f, buracos: [], minimo: f?.minimo ?? null };
    if (!f) return { ...base, semConfig: true };
    if (!f.aberta) return { ...base, fechada: true };
    const faixas = [...pessoas.map(p => { const h = horas(p.r); return h && faixa(h.entrada, h.saida); }), ...extras.map(x => faixa(x.entrada, x.saida))].filter(Boolean);
    const [a, b] = faixa(f.abre, f.fecha); let atual = null;
    for (let m = a; m < b; m += 30) {
      const q = faixas.filter(([i, s]) => (m >= i && m < s) || (m + 1440 >= i && m + 1440 < s)).length;
      if (q < f.minimo) { if (atual) { atual.fim = m + 30; atual.falta = Math.max(atual.falta, f.minimo - q); } else atual = { ini: m, fim: m + 30, falta: f.minimo - q }; }
      else if (atual) { base.buracos.push(atual); atual = null; }
    }
    if (atual) base.buracos.push(atual);
    base.buracos.forEach(x => x.fim = Math.min(x.fim, b));
    return base;
  }
  const textoBuracos = bs => bs.map(x => `${hhmm(x.ini)}–${hhmm(x.fim)} (falta${x.falta > 1 ? 'm' : ''} ${x.falta})`).join(', ');

  /* ---------- Faltas (a folha desconta daqui: nada de lançar de novo) ---------- */
  /* Regra ÚNICA de falta (5.11): a folha e a tela Faltas usam esta. Só vale a marcação que manda no dia
     (férias, afastamento ou desligamento por cima não contam) e dentro do contrato. */
  const valeAusencia = (c, x) => (!c.demissao || x.data <= c.demissao) && (!c.admissao || x.data >= c.admissao) && dia(c, x.data).ex?.id === x.id;
  const faltasEntre = (c, ini, fim, tipos = ['falta']) => L('escala_dias').filter(x => x.colaborador_id === c.id && tipos.includes(x.tipo) && x.data >= ini && x.data <= fim && valeAusencia(c, x));
  const faltasNoMes = (c, comp) => faltasEntre(c, comp + '-01', comp + '-31').length;

  /* ---------- Alertas da escala de um colaborador numa janela ---------- */
  function alertas(c, inicio, dias) {
    const a = [], ds = Array.from({ length: dias + 21 }, (_, i) => somaDias(inicio, i - 21));
    let seg = 0, max = 0, ate = '';
    ds.forEach(d => { if (trabalha(dia(c, d))) { seg++; if (seg > max) { max = seg; ate = d; } } else seg = 0; });
    if (max > 6 && ate >= inicio) a.push(`${max} dias seguidos sem folga (até ${dm(ate)})`);
    const doms = ds.filter(d => dow(d) === 0 && d >= somaDias(inicio, -7));
    for (let i = 0; i + 2 < doms.length; i++) if (doms.slice(i, i + 3).every(d => trabalha(dia(c, d)))) { a.push(`3 domingos seguidos trabalhando (até ${dm(doms[i + 2])})`); break; }
    return a;
  }

  /* ---------- Gravar ---------- */
  const novoId = () => REAL ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const traduz = e => e.code === '23505' ? 'Já existe um registro igual (alguém gravou agora em outra tela?). Confira e tente de novo.'
    : e.code === '23514' ? 'Algum valor não é aceito pelo banco: ' + e.message : e.message;
  function depoisMemoria(t) {
    if (t === 'escala_turnos') { Object.keys(TURNOS).forEach(k => delete TURNOS[k]); turnos().forEach(x => TURNOS[x.codigo] = [x.nome, `${hm(x.entrada)}–${hm(x.saida)}`]); TURNOS.F = ['Folga', '']; }
  }
  const avisar = async (...ts) => { if (REAL) await cb().gravou(...ts); else ts.forEach(t => { depoisMemoria(t); avisarMudanca(t); }); };
  // A própria tela redesenha depois de gravar (o aviso às abas não volta para quem avisou)
  const redesenhar = () => { try { api.aoGravar?.(); } catch (e) { console.warn(e); } };
  // Grava (inclui ou altera conferindo se ninguém mudou antes). Devolve '' ou o texto do erro.
  async function salvar(tabela, dados, atual) { const e = await salvar0(tabela, dados, atual); if (!e) redesenhar(); return e; }
  async function apagar(tabela, atual, motivo) { const e = await apagar0(tabela, atual, motivo); if (!e) redesenhar(); return e; }
  async function salvar0(tabela, dados, atual) {
    if (REAL) {
      if (atual) {
        const { data, error } = await banco().from(tabela).update(dados).eq('id', atual.id).eq('atualizado_em', atual.atualizado_em).select('id');
        if (error) return traduz(error);
        if (!data.length) { await cb().gravou(tabela); return 'Alguém alterou isto em outra tela enquanto você editava. Nada foi gravado: confira o valor novo.'; }
      } else { const { error } = await banco().from(tabela).insert({ id: novoId(), ...dados }); if (error) return traduz(error); }
      await cb().gravou(tabela); return '';
    }
    const lista = L(tabela), agora = new Date().toISOString();
    if (atual) {
      const x = lista.find(y => y.id === atual.id);
      if (!x) return 'Isto foi apagado em outra tela. Nada foi gravado.';
      if (x.atualizado_em !== atual.atualizado_em) return 'Alguém alterou isto em outra tela enquanto você editava. Nada foi gravado: confira o valor novo.';
      Object.assign(x, dados, { atualizado_em: agora });
    } else lista.push({ id: novoId(), criado_em: agora, ...dados, atualizado_em: agora });
    depoisMemoria(tabela); avisarMudanca(tabela); return '';
  }
  async function apagar0(tabela, atual, motivo) {
    if (REAL) {
      // nada se exclui: cancela (fica no histórico e na tela Cancelados)
      const { data, error } = await banco().from(tabela).update({ cancelado_em: new Date().toISOString(), ...(motivo ? { motivo_cancelamento: motivo } : {}) }).eq('id', atual.id).eq('atualizado_em', atual.atualizado_em).select('id');
      if (error) return traduz(error);
      await cb().gravou(tabela);
      return data.length ? '' : 'Isto mudou em outra tela. Nada foi cancelado: confira.';
    }
    const lista = L(tabela), i = lista.findIndex(y => y.id === atual.id);
    if (i < 0) return '';
    if (lista[i].atualizado_em !== atual.atualizado_em) return 'Isto mudou em outra tela. Nada foi apagado: confira.';
    lista.splice(i, 1); depoisMemoria(tabela); avisarMudanca(tabela); return '';
  }

  /* ---------- Colaborador (turno padrão mora no cadastro) ---------- */
  async function salvarColaborador(c, dados) {
    const atual = COLABORADORES.find(x => x.id === c.id);
    if (!atual) return 'Colaborador não encontrado (saiu do cadastro?).';
    if (REAL) {
      const { data, error } = await banco().from('colaboradores').update(dados).eq('id', c.id).eq('atualizado_em', c.atualizado_em).select('id');
      if (error) return traduz(error);
      await cb().gravou('colaboradores');
      if (!data.length) return 'O cadastro deste colaborador mudou em outra tela. Nada foi gravado: confira e tente de novo.';
    } else { Object.assign(atual, dados); avisarMudanca('colaboradores'); }
    redesenhar(); return '';
  }

  /* ---------- Pagamento do freelancer → contas a pagar ---------- */
  async function garantirPagar() { if (REAL) await cb().garantir('contas_pagar', 'categorias_financeiras'); }
  function contaDe(x) {
    if (!x.conta_pagar_id) return null;
    if (REAL) { const c = cb().lista('contas_pagar').find(y => y.id === x.conta_pagar_id); return c ? { valor: Number(c.valor), pago: !!c.pago_em, pagoEm: c.pago_em, vencimento: c.vencimento } : null; }
    const c = CONTAS_PAGAR.find(y => y.id === x.conta_pagar_id); return c ? { valor: c.valor, pago: !!c.pagoEm, pagoEm: c.pagoEm, vencimento: c.vencimento } : null;
  }
  // Gerar o pagamento (uma ou várias diárias numa conta, tudo ou nada) mora em freelas.js: FL.gerarPagamentos

  /* ---------- Jornada do colaborador (entrada, almoço, saída e folgas), em texto ---------- */
  const DOMINGO = { folga: 'folga todo domingo', trabalha: 'trabalha todo domingo', alternado: 'domingo alternado', dois_um: 'trabalha 2 domingos, folga 1' };
  function textoFolgas(p) {
    if (!p) return 'sem padrão (folga no domingo)';
    if (p.regime === 'ciclo') return `ciclo ${p.ciclo_trabalho}x${p.ciclo_folga}`;
    const fs = (p.folgas || []).map(d => SEM[d]);
    return [fs.length ? 'folga ' + fs.join(', ') : '', DOMINGO[p.domingo] || ''].filter(Boolean).join(' · ');
  }
  function jornada(c) {
    const p = padraoDe(c.id), t = turno(c.turno);
    const ent = p?.entrada || t?.entrada, sai = p?.saida || t?.saida;
    return { entrada: hm(ent), saida: hm(sai), almocoInicio: hm(p?.almoco_inicio), almocoFim: hm(p?.almoco_fim), proprio: !!p?.entrada, folgas: textoFolgas(p),
      texto: [ent && sai ? `${hm(ent)}–${hm(sai)}` : '', p?.almoco_inicio ? `almoço ${hm(p.almoco_inicio)}–${hm(p.almoco_fim)}` : '', textoFolgas(p)].filter(Boolean).join(' · ') };
  }

  const api = { REAL, DOMINGO, textoFolgas, jornada, SEM, SEMANA, NOME, somaDias, difDias, dow, hm, dm, faixa, hhmm, unCod, unId, unidadesEscala,
    turnos, turno, funcionamento, padraoDe, excecao, feriados, freelancers, freelancer, diarias, valeDiaria,
    dia, padrao, trabalha, sigla, horas, horario, cobertura, textoBuracos, valeAusencia, faltasEntre, faltasNoMes, alertas,
    lista: L, salvar, apagar, avisar, salvarColaborador, novoId, garantirPagar, contaDe, aoGravar: null };
  return api;
})();

/* ---------- Janela da diária de freelancer (usada na Escala e em RH › Freelancers) ----------
   preset: { unidade, data, motivo, cobre, entrada, saida } para nova diária.
   Pesquisa ao digitar (campoBusca em tela.js): freelancer por nome, função, telefone ou CPF; "cobrindo quem" mostra
   primeiro quem está fora naquele dia (falta, folga, atestado, férias) e já acerta o motivo e o horário da pessoa. */
ESC.MOTIVOS = { falta: 'Cobrir falta', folga: 'Cobrir folga', ferias: 'Cobrir férias', demanda: 'Movimento alto', evento: 'Evento', outro: 'Outro' };
ESC.SITUACOES = { combinada: 'Combinada', trabalhou: 'Trabalhou', nao_veio: 'Não veio', cancelada: 'Cancelada' };
// Motivo da diária conforme o dia de quem é coberto
ESC.MOTIVO_DO_DIA = { falta: 'falta', atestado: 'falta', abonada: 'falta', folga: 'folga', ferias: 'ferias', afastado: 'falta' };
ESC.janelaDiaria = function (atual, preset = {}) {
  // Etapa 1 (solicitação). Unidade sempre em branco: escolhida à mão e obrigatória (pedido do Alexandre, 12/12/2026).
  // Paga pelo financeiro: não se edita mais (Alexandre, 12/12/2026); o banco também barra (gatilho freela_diaria_paga_trava)
  if (atual && ESC.contaDe(atual)?.pago) return FL.janelaPaga(atual);
  const x = atual || { unidade_id: '', forma_pagamento: '', data: preset.data || hojeISO(), entrada: preset.entrada || '11:00', saida: preset.saida || '15:00',
    motivo: preset.motivo || 'demanda', cobre_colaborador_id: preset.cobre || null, situacao: 'combinada', valor: null, funcao: '', obs: '', freelancer_id: '' };
  const foto = atual ? JSON.parse(JSON.stringify(atual)) : null, temConta = !!x.conta_pagar_id, ro = temConta ? ' disabled' : '';
  // precisa de freelas.js (FL) na página: regras de bloqueio, frequência e ficha moram lá
  const un = ESC.unCod(x.unidade_id);
  const opUn = `<option value="">— escolha a unidade —</option>` + ESC.unidadesEscala().map(u => `<option value="${u.id}"${u.id === un ? ' selected' : ''}>${esc(u.nome)}</option>`).join('');
  const corpo = `<div class="form-grade">
    <label class="c6">Freelancer *<input name="flBusca" class="campo" maxlength="80" placeholder="Digite nome, função, telefone ou CPF"${ro}></label>
    <div class="c6 ficha-escolhida" id="flFicha" aria-live="polite">Escolha da lista ou digite o nome de alguém novo.</div>
    <label class="c4">Unidade *<select name="un" class="campo"${ro}>${opUn}</select></label>
    <label class="c4">Dia da execução *<input name="data" type="date" class="campo" value="${x.data}"${ro}></label>
    <label class="c2">Entrada<input name="ent" type="time" class="campo" value="${ESC.hm(x.entrada)}"></label>
    <label class="c2">Saída<input name="sai" type="time" class="campo" value="${ESC.hm(x.saida)}"></label>
    <label class="c4">Motivo<select name="motivo" class="campo">${Object.entries(ESC.MOTIVOS).map(([k, n]) => `<option value="${k}"${k === x.motivo ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="c8">Cobrindo quem<input name="cobreBusca" class="campo" maxlength="80" placeholder="Ninguém · digite para procurar"></label>
    <label class="c4">Função<input name="funcao" class="campo" maxlength="40" value="${esc(x.funcao)}" placeholder="Ex.: Ajud. cozinha"></label>
    <label class="c4">Valor (R$) *<input name="valor" class="campo" inputmode="decimal" value="${x.valor != null ? numero(x.valor, 2) : ''}"${ro}></label>
    <label class="c4">Forma de pagamento *<select name="forma" class="campo"${ro}><option value="">— escolha —</option>${Object.entries(FL.FORMAS).map(([k, n]) => `<option value="${k}"${k === x.forma_pagamento ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="c8 oculto" data-pix-novo>Chave Pix do freelancer novo<input name="pixNovo" class="campo" maxlength="80" placeholder="Para pagar pelo banco (o financeiro completa o resto do cadastro)"></label>
    <label class="c12">Observação<input name="obs" class="campo" maxlength="200" value="${esc(x.obs)}"></label></div>
    <div class="form-nota">${temConta ? 'Pagamento já gerado em Contas a pagar: valor, dia e forma ficam travados. Diferença? Ajuste em Contas a pagar, com acerto visível.'
      : 'Esta é a solicitação (etapa 1). Depois do dia, a loja confirma se trabalhou e a qualidade (etapa 2) e o financeiro gera o pagamento (etapa 3), em RH › Freelancers.'}
    ${atual && !temConta ? ' <button type="button" class="btn btn-mini" data-excluir>Cancelar solicitação</button>' : ''}</div>`;
  const v = janela(atual ? `Solicitação · ${ESC.freelancer(x.freelancer_id).nome}` : 'Solicitar freelancer', corpo, 'Salvar', async f => {
    const valor = f.valor.value.trim() === '' ? 0 : Number(f.valor.value.replace(/\./g, '').replace(',', '.'));
    const nomeNovo = f.flBusca.value.trim();
    let fl = busFl.id();
    // digitou o nome inteiro de quem já existe sem clicar na lista: usa o cadastro (não duplica)
    if (!fl && nomeNovo) { const igual = ESC.freelancers().find(y => normalizar(y.nome) === normalizar(nomeNovo)); if (igual) fl = igual.id; }
    if (!fl && nomeNovo.length < 3) return 'Escolha o freelancer na lista (digite parte do nome) ou o nome completo de alguém novo.';
    if (!fl && !busFl.novo() && FL.itensBusca(f.un.value, f.data.value, x).some(i => casaBusca([i.nome, i.sub, i.busca].join(' '), nomeNovo)))
      return `Já existe freelancer com “${nomeNovo}”: escolha na lista. Se for outra pessoa, escolha “+ Cadastrar novo”.`;
    if (!f.un.value) return 'Escolha a unidade.';
    if (!f.data.value || !f.ent.value || !f.sai.value) return 'Informe dia, entrada e saída.';
    if (!temConta && !(valor > 0)) return 'Informe o valor da diária.';
    if (!f.forma.value) return 'Escolha a forma de pagamento (banco ou dinheiro).';
    if (f.cobreBusca.value.trim() && !busCob.id()) return 'Em "Cobrindo quem", escolha a pessoa na lista (ou apague o texto).';
    if (atual) { const agora = ESC.diarias().find(y => y.id === atual.id); const m = mudouDesde(foto, agora, Object.keys(foto), 'A diária'); if (m) return m; }
    if (fl && !FL.ehColab(fl) && fl !== x.freelancer_id && !FL.podeChamar(ESC.freelancers().find(y => y.id === fl))) return 'Este freelancer está bloqueado ou inativo.';
    // mesmo freelancer em outra diária no mesmo dia, em horário que encosta: não deixa marcar duas vezes
    if (fl && !FL.ehColab(fl) && x.situacao !== 'cancelada') {
      const [a, b] = ESC.faixa(f.ent.value, f.sai.value) || [0, 0];
      const choque = ESC.diarias().find(y => y.id !== x.id && y.freelancer_id === fl && y.data === f.data.value && ESC.valeDiaria(y) && (() => { const [c, d] = ESC.faixa(y.entrada, y.saida) || [0, 0]; return a < d && c < b; })());
      if (choque) return `${ESC.freelancer(fl).nome} já está na escala neste dia: ${nomeUnidade(ESC.unCod(choque.unidade_id))}, ${ESC.hm(choque.entrada)}–${ESC.hm(choque.saida)}.`;
    }
    // Frequência alta (risco de vínculo): avisa uma vez; Salvar de novo confirma
    const aviso = fl && !FL.ehColab(fl) && !temConta && (!atual || f.data.value !== x.data || fl !== x.freelancer_id) ? FL.avisoHabitual(fl, f.data.value) : '';
    if (aviso && f.dataset.avisado !== aviso) { f.dataset.avisado = aviso; return '⚠ ' + aviso + ' Para marcar mesmo assim, clique em Salvar de novo.'; }
    if (!fl) {
      fl = ESC.novoId();
      // nome novo digitado na solicitação: cadastro pendente (o financeiro completa CPF e documentos)
      const e = await ESC.salvar('freelancers', { id: fl, nome: nomeNovo, funcao: f.funcao.value.trim(), diaria: valor, ativo: true, pix: f.pixNovo.value.trim(), cadastro_pendente: true });
      if (e) return e;
    }
    if (FL.ehColab(fl)) { const r = await FL.virarFreelancer(fl, { funcao: f.funcao.value.trim(), diaria: valor }); if (r.erro) return r.erro; fl = r.id; }
    const dados = { entrada: f.ent.value, saida: f.sai.value, motivo: f.motivo.value, cobre_colaborador_id: busCob.id() || null, funcao: f.funcao.value.trim(), obs: f.obs.value.trim() };
    if (!temConta) Object.assign(dados, { freelancer_id: fl, unidade_id: ESC.unId(f.un.value), data: f.data.value, valor, forma_pagamento: f.forma.value });
    if (!atual) dados.situacao = 'combinada';
    return ESC.salvar('freela_diarias', dados, atual);
  });
  const f = v.querySelector('form'), ficha = v.querySelector('#flFicha');

  let valorAuto = '', funcaoAuto = '';
  // nome novo (sem cadastro): pede a chave Pix ali mesmo
  const verPix = () => v.querySelector('[data-pix-novo]').classList.toggle('oculto', !!busFl.id() || f.flBusca.value.trim().length < 3 || temConta);
  function mostrarFicha(fl, item) {
    setTimeout(verPix);
    if (!fl) { ficha.innerHTML = item?.novo || (f.flBusca.value.trim().length >= 3 && !busFl.id())
      ? `<span class="etiqueta destaque">novo</span> <b>${esc(f.flBusca.value.trim())}</b> será cadastrado ao salvar (cadastro pendente: o financeiro completa CPF e documentos em RH › Freelancers).`
      : 'Escolha da lista ou digite o nome de alguém novo.'; return; }
    const p = FL.pendencias(fl), av = FL.avaliacao(fl.id), h = FL.habitualidade(fl.id, f.data.value || hojeISO());
    ficha.innerHTML = [fl.funcao && esc(fl.funcao), fl.diaria ? 'diária ' + reais(fl.diaria) : '', fl.telefone && esc(fl.telefone),
      av ? `<span class="estrelas" title="Média das avaliações">${FL.estrelas(av.media)}</span>` : '', `${h.trinta} diária(s) em 30 dias`,
      p.length ? `<span class="etiqueta pendente" title="Falta na ficha: ${esc(p.join(', '))}">ficha incompleta</span>` : '', FL.etqHabitual(h)].filter(Boolean).join(' · ');
  }
  const busFl = campoBusca(f.flBusca, { itens: () => FL.itensBusca(f.un.value, f.data.value, x), vazio: 'Ninguém com esse nome. Digite o nome completo para cadastrar.',
    novo: q => q.length >= 3 ? `+ Cadastrar novo freelancer: “${q}”` : '',
    aoEscolher: (it, bruto) => {
      if (it?.colab) {   // funcionário: vira freelancer ao salvar; função do cargo
        if (!temConta && (!f.funcao.value || f.funcao.value === funcaoAuto)) { const c = COLABORADORES.find(y => 'col:' + y.id === it.id); f.funcao.value = funcaoAuto = (CARGOS[c?.cargo] || c?.cargo || '').slice(0, 40); }
        ficha.innerHTML = `<span class="etiqueta">funcionário</span> ${esc(it.sub)}. Ao salvar vira também freelancer (nome, CPF e Pix do cadastro). Informe o valor da diária.`;
        return;
      }
      const fl = it ? ESC.freelancers().find(y => y.id === it.id) : null;
      // valor e função vêm do cadastro (só troca o que ainda não foi mexido à mão)
      if (fl && !temConta) {
        if (fl.diaria && (!f.valor.value || f.valor.value === valorAuto)) f.valor.value = valorAuto = numero(fl.diaria, 2);
        if (fl.funcao && (!f.funcao.value || f.funcao.value === funcaoAuto)) f.funcao.value = funcaoAuto = fl.funcao;
      }
      mostrarFicha(fl, bruto);
    } });
  // digitando: diz quantos já existem com esse texto (evita cadastrar de novo quem já está na lista)
  f.flBusca.addEventListener('input', () => { if (busFl.id()) return; const q = f.flBusca.value.trim();
    const n = q ? FL.itensBusca(f.un.value, f.data.value, x).filter(i => casaBusca([i.nome, i.sub, i.busca].join(' '), q)).length : 0;
    if (n) ficha.innerHTML = `${n} freelancer(s) com “${esc(q)}”: escolha na lista. Se for alguém novo, digite o nome completo e escolha “+ Cadastrar novo”.`; else mostrarFicha(null); });
  if (x.freelancer_id) { busFl.definir(x.freelancer_id); if (!busFl.id()) { f.flBusca.value = ESC.freelancer(x.freelancer_id).nome; f.flBusca.dataset.id = x.freelancer_id; } mostrarFicha(ESC.freelancers().find(y => y.id === x.freelancer_id)); }

  /* Cobrindo quem: colaboradores da unidade; quem está fora no dia (falta, atestado, folga, férias) vem primeiro */
  const itensCob = () => {
    const unSel = f.un.value, dia = f.data.value;
    return COLABORADORES.filter(c => (c.ativo && c.unidade === unSel) || c.id === x.cobre_colaborador_id).map(c => {
      const r = dia ? ESC.dia(c, dia) : { tipo: '' }, fora = !!ESC.MOTIVO_DO_DIA[r.tipo];
      return { id: c.id, nome: c.nome, fora, tipo: r.tipo, r,
        sub: [CARGOS?.[c.cargo] || c.cargo, r.tipo === 'turno' ? 'trabalha ' + ESC.horario(r) : ESC.NOME[r.tipo]].filter(Boolean).join(' · '),
        etq: fora ? ` <span class="etiqueta ${r.tipo === 'falta' ? 'perigo' : 'pendente'}">${esc(ESC.NOME[r.tipo])}</span>` : '' };
    }).sort((a, b) => b.fora - a.fora || a.nome.localeCompare(b.nome));
  };
  const busCob = campoBusca(f.cobreBusca, { itens: itensCob, vazio: 'Escolha a unidade antes (a lista é de quem trabalha nela).',
    aoEscolher: it => {
      if (!it) return;
      // o motivo segue o dia da pessoa; o horário vem do dia em que ela trabalharia (escala padrão)
      if (ESC.MOTIVO_DO_DIA[it.tipo]) f.motivo.value = ESC.MOTIVO_DO_DIA[it.tipo];
      // (na folga o padrão do dia não tem horário: usa a jornada do cadastro)
      const c = COLABORADORES.find(y => y.id === it.id), p = c && f.data.value ? ESC.padrao(c, f.data.value) : null, hs = p && ESC.horas(p), j = c && ESC.jornada(c);
      const ent = hs ? ESC.hm(hs.entrada) : j?.entrada, sai = hs ? ESC.hm(hs.saida) : j?.saida;
      if (ent && sai && !atual) { f.ent.value = ent; f.sai.value = sai; }
    } });
  if (x.cobre_colaborador_id) busCob.definir(x.cobre_colaborador_id);
  // trocou unidade ou dia: quem era coberto e não é mais da unidade sai do campo
  const conferirCob = () => { if (busCob.id() && !itensCob().some(i => i.id === busCob.id())) busCob.definir(''); };
  f.un.addEventListener('change', conferirCob);
  f.data.addEventListener('change', () => { conferirCob(); mostrarFicha(ESC.freelancers().find(y => y.id === busFl.id())); });
  // nova diária: já abre a lista de freelancers
  if (!atual) setTimeout(() => f.flBusca.focus(), 0);

  v.querySelector('[data-excluir]')?.addEventListener('click', async () => {
    v.remove(); FL.janelaCancelar(atual); });
  return v;
};
