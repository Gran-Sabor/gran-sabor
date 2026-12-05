/* =====================================================================
   Gran Sabor · dados-banco.js — dados do banco num lugar só, sempre ao vivo
   Roda na casca (sistema.html). Cada tabela é lida uma vez e fica guardada
   aqui; todas as abas usam a MESMA lista (nenhuma tela guarda cópia).
   Ao vivo: o banco sobe a versão da tabela a cada gravação (dados_versao);
   a casca escuta pelo Supabase Realtime, relê só o que mudou e avisa todas
   as abas abertas (avisarMudanca), inclusive de outros computadores.
   ===================================================================== */
const TABELAS_BANCO = {
  unidades: { ordem: 'ordem' },
  // incremental: relê só as linhas alteradas desde a última leitura (tabelas grandes; nelas não se apaga linha)
  categorias_financeiras: { ordem: 'codigo' },
  grupos_financeiros: { ordem: 'numero' },   // grupo = número antes do ponto no código da categoria
  contas_bancarias: { ordem: 'apelido' },
  // Produtos e insumos: categorias de produto (sequência própria), insumos (código I0001…) e códigos de fornecedor
  categorias_produto: { ordem: 'codigo' },
  insumos: { ordem: 'codigo' },
  insumo_codigos: { ordem: 'insumo_id' },
  contas_pagar: { ordem: 'vencimento', incremental: true },
  contas_receber: { ordem: 'vencimento', incremental: true },
  extrato_lancamentos: { ordem: 'data' },
  estornos_baixa: { ordem: 'criado_em' },   // histórico dos estornos de pagamento/recebimento  // dentro do dia, a tela ordena pela coluna ordem
  // RH e escala (pequenas: relê inteiras; nelas se apaga linha, ex.: voltar o dia ao padrão)
  colaboradores: { ordem: 'nome' },   // fonte = 'colaboradores_basico' para quem não tem tela de RH (sem salário, CPF, Pix)
  escala_turnos: { ordem: 'ordem' },
  escala_funcionamento: { ordem: 'dia_semana' },
  escala_padrao: { ordem: 'colaborador_id' },
  escala_dias: { ordem: 'data' },
  feriados: { ordem: 'data' },
  freelancers: { ordem: 'nome' },
  freela_diarias: { ordem: 'data' },
  rescisoes: { ordem: 'data_saida' },   // desligamentos (as verbas são recalculadas por rescisao.js)
  // Férias e contrato de experiência (prazos e avisos: prazos-rh.js)
  ferias: { ordem: 'inicio' },
  contratos_experiencia: { ordem: 'inicio' },
  // Folha do contador: eventos (códigos do contador) e holerites importados do PDF (histórico e comparativo)
  eventos_folha: { ordem: 'codigo' },
  holerites_contador: { ordem: 'competencia' },
  // Indicadores (grupo 6): meta de CMV, imposto, cartão e rateio do escritório (exemplo.js lê por param())
  parametros: { ordem: 'id' },
  // Inventário (contagem por unidade): gravado só pelas funções lancar_inventario / cancelar_inventario
  inventarios: { ordem: 'criado_em' }
};
const TABELAS_RH = ['colaboradores', 'escala_turnos', 'escala_funcionamento', 'escala_padrao', 'escala_dias', 'feriados', 'freelancers', 'freela_diarias'];
// Lidas à parte: se a migração ainda não foi publicada, o resto do RH segue no banco
const TABELAS_PRAZOS = ['ferias', 'contratos_experiencia'];

window.dadosBanco = (() => {
  const listas = {}, estado = {}, ouvintes = [];
  const canceladas = {};   // linhas canceladas (nada se exclui): fora das contas, só na tela Cancelados
  let canal = null, conectado = null;   // null = ainda não sabe: o primeiro erro também acende a faixa vermelha
  const POR_VEZ = 1000;   // o Supabase devolve no máximo 1.000 linhas por pedido

  // Lê em páginas de 1.000; depois da primeira (que diz o total), pede até 4 páginas ao mesmo tempo
  async function lerTudo(tabela, desde) {
    const cfg = TABELAS_BANCO[tabela];
    const pagina = (de, contar) => { let q = db.from(cfg.fonte || tabela).select('*', contar ? { count: 'exact' } : undefined);
      if (desde) q = q.gte('atualizado_em', desde);
      if (cfg.filtro) q = cfg.filtro(q);   // ex.: só os últimos dias (tabelas que crescem todo dia)
      return q.order(cfg.ordem).order('id').range(de, de + POR_VEZ - 1); };
    const { data, error, count } = await pagina(0, true);
    if (error) throw error;
    const linhas = [...data], resto = [];
    for (let de = POR_VEZ; de < (count ?? 0); de += POR_VEZ) resto.push(de);
    for (let i = 0; i < resto.length; i += 4) {
      const r = await Promise.all(resto.slice(i, i + 4).map(de => pagina(de)));
      for (const x of r) { if (x.error) throw x.error; linhas.push(...x.data); }
    }
    return linhas;
  }
  // Tabelas lidas aos pedaços (incremental): o banco anota cada linha apagada em dados_apagados
  async function lerApagadas(tabela, desde) {
    const { data, error } = await db.from('dados_apagados').select('linha_id').eq('tabela', tabela).gte('apagado_em', desde);
    if (error) { console.warn('Sem registro de apagadas para', tabela, error.message); return new Set(); }
    return new Set(data.map(r => r.linha_id));
  }
  const maisRecente = l => l.reduce((m, r) => r.atualizado_em > m ? r.atualizado_em : m, '');

  // Lê (ou relê) a tabela e troca o conteúdo da lista sem trocar o objeto: quem já tem a lista vê o novo na hora
  async function recarregar(tabela, completo = false) {
    const cfg = TABELAS_BANCO[tabela], est = estado[tabela] || (estado[tabela] = {});
    if (est.lendo) { est.deNovo = true; return est.lendo; }
    est.lendo = (async () => {
      const lista = listas[tabela] || (listas[tabela] = []), canc = canceladas[tabela] || (canceladas[tabela] = []);
      if (cfg.incremental && est.ultimo && !completo) {
        // margem de 2 minutos: gravação que começou antes e terminou depois não fica de fora
        const desde = new Date(new Date(est.ultimo).getTime() - 120000).toISOString();
        const [novas, apagadas] = await Promise.all([lerTudo(tabela, desde), lerApagadas(tabela, desde)]);
        const pos = new Map(lista.map((r, i) => [r.id, i]));
        novas.filter(r => !r.cancelado_em).forEach(r => pos.has(r.id) ? (lista[pos.get(r.id)] = r) : lista.push(r));
        // Cancelada em qualquer tela: sai da lista das contas e relatórios e vai para a lista de canceladas
        const cancNovas = novas.filter(r => r.cancelado_em);
        if (cancNovas.length) {
          const ids = new Set(cancNovas.map(r => r.id));
          for (let i = lista.length - 1; i >= 0; i--) if (ids.has(lista[i].id)) lista.splice(i, 1);
          const cpos = new Map(canc.map((r, i) => [r.id, i]));
          cancNovas.forEach(r => cpos.has(r.id) ? (canc[cpos.get(r.id)] = r) : canc.push(r));
        }
        // Linha apagada em qualquer tela ou computador sai também daqui (e de todas as telas que usam a lista)
        if (apagadas.size) for (let i = lista.length - 1; i >= 0; i--) if (apagadas.has(lista[i].id) && !novas.some(r => r.id === lista[i].id)) lista.splice(i, 1);
        est.ultimo = maisRecente(novas) > est.ultimo ? maisRecente(novas) : est.ultimo;
      } else {
        const todas = await lerTudo(tabela);
        lista.splice(0, lista.length, ...todas.filter(r => !r.cancelado_em));
        canc.splice(0, canc.length, ...todas.filter(r => r.cancelado_em));
        est.ultimo = maisRecente(todas);
      }
      est.carregado = true; est.lidoEm = Date.now();
      return lista;
    })();
    try { return await est.lendo; }
    finally { est.lendo = null; if (est.deNovo) { est.deNovo = false; recarregar(tabela).then(() => avisar(tabela)); } }
  }

  // Primeira vez que uma tela pede a tabela: lê do banco e passa a escutar
  async function garantir(...tabelas) {
    ligarAoVivo();
    await Promise.all(tabelas.map(t => estado[t]?.carregado ? null : (estado[t]?.lendo || recarregar(t))));   // já lendo: espera a mesma leitura
    return tabelas.map(t => listas[t]);
  }

  // Avisa todas as abas abertas desta janela (cada aba redesenha o que usa a tabela: vigiarDados)
  function avisar(tabela) {
    ouvintes.forEach(f => { try { f(tabela); } catch {} });
    const msg = { tipo: 'dados', tabelas: [tabela], quando: Date.now(), de: 'banco' };
    [window, ...Array.from({ length: window.frames.length }, (_, i) => window.frames[i])]
      .forEach(f => { try { f.postMessage(msg, location.origin); } catch {} });
  }

  // Depois de gravar: relê e avisa todas as abas (o Realtime também avisa, mas assim é imediato)
  async function gravou(...tabelas) {
    await Promise.all(tabelas.map(t => recarregar(t)));
    tabelas.forEach(avisar);
  }

  // AO VIVO (mesma dinâmica da Drogarema, "novo projeto folha"): cada gravação no banco sobe a versão da tabela
  // em dados_versao. 1) Realtime: o banco avisa na hora e a casca relê só o que mudou. 2) Reserva: a cada 10 s
  // a casca confere as versões (consulta pequena); se o Realtime caiu, nada fica velho por mais de 10 s.
  const pendentes = new Set(), versoes = {}, extras = {}, ouvintesConexao = [];
  let relogio = null, jaConectou = false;
  // tabela ainda sendo lida também conta: o aviso que chega no meio da primeira leitura não se perde
  const conhecida = t => estado[t]?.carregado || estado[t]?.lendo || extras[t];
  function agendar(t) {
    if (!conhecida(t)) return;
    pendentes.add(t); clearTimeout(relogio);
    // espera um instante: gravações em lote (importação) viram uma releitura só
    relogio = setTimeout(async () => {
      const ts = [...pendentes]; pendentes.clear();
      await Promise.all(ts.map(async x => {
        try { if (extras[x]) await extras[x](); else await recarregar(x); avisar(x); }
        catch (e) { console.warn('Não foi possível reler', x, e.message); pendentes.add(x); clearTimeout(relogio); relogio = setTimeout(() => agendar(x), 3000); }
      }));
    }, 250);
  }
  function versaoMudou(t, v) {
    if (!t) return;
    const antes = versoes[t]; versoes[t] = v;
    if (antes !== undefined && antes !== v) agendar(t);
  }
  async function conferirVersoes() {
    if (!window.db) return;
    const { data, error } = await db.from('dados_versao').select('tabela, versao');
    if (error) return;
    data.forEach(r => versaoMudou(r.tabela, r.versao));
  }
  function mudouConexao(ok) {
    if (ok === conectado) return;
    conectado = ok;
    ouvintesConexao.forEach(f => { try { f(ok); } catch {} });
  }
  function ligarAoVivo() {
    if (canal || !window.db) return;
    conferirVersoes();
    canal = db.channel('gs-dados-versao')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dados_versao' }, p => versaoMudou(p.new?.tabela, p.new?.versao))
      .subscribe(st => {
        const ok = st === 'SUBSCRIBED';
        // Voltou a conexão (internet caiu, computador dormiu): relê tudo o que está aberto. Na 1ª conexão não (acabou de ler).
        if (ok && jaConectou && !conectado) { Object.keys(estado).forEach(t => recarregar(t, true).then(() => avisar(t)).catch(() => {})); Object.keys(extras).forEach(agendar); }
        if (ok) jaConectou = true;
        mudouConexao(ok);
        if (!ok) console.warn('Ao vivo desligado:', st);
      });
    setInterval(() => { if (document.visibilityState === 'visible' || !conectado) conferirVersoes(); }, 10000);
  }
  // Aba do navegador volta a ficar visível: confere se algo mudou enquanto estava escondida
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    conferirVersoes();   // relê só o que mudou enquanto estava escondida
  });

  return {
    garantir, recarregar, gravou, avisar,
    // Dado que não é uma lista simples (ex.: cardápio com preços): a casca diz como reler quando a versão mudar
    aoVivoExtra: (tabelas, reler) => { ligarAoVivo(); tabelas.forEach(t => { extras[t] = reler; }); },
    aoMudarConexao: f => ouvintesConexao.push(f),
    lista: t => listas[t] || (listas[t] = []),
    canceladas: t => canceladas[t] || (canceladas[t] = []),
    aoMudar: f => ouvintes.push(f),
    aoVivo: () => conectado
  };
})();
