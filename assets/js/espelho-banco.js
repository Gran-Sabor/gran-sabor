/* =====================================================================
   Gran Sabor · espelho-banco.js — listas das telas espelhadas no banco, ao vivo
   Roda na casca (sistema.html). As telas continuam usando as listas de sempre
   (LANCAMENTOS, FORNECEDORES, ESTOQUE...); com o banco ligado, cada lista passa
   a ser o espelho de uma tabela (registro inteiro em "dados"):
   - ao entrar, a casca lê as tabelas ANTES de abrir as abas;
   - quando uma tela grava (avisarMudanca('fornecedores' | ...)), descobre o que
     entrou, mudou ou saiu e grava no banco com conferência (atualizado_em): se
     outro computador mudou antes, nada é gravado e a tela mostra o valor novo;
   - o que saiu da lista é CANCELADO no banco (nada se exclui: tela Cancelados);
   - quando o banco muda (Realtime), troca o conteúdo do MESMO objeto e todas
     as abas abertas se redesenham sozinhas.
   Lista "mapa" (objeto chave → valor, ex.: COMPRA_ITENS, REGRA_CONSUMO): uma
   linha por chave. Sem as tabelas (migração ainda não aplicada) ou no modo
   demonstração, tudo segue como antes, em memória.
   ===================================================================== */
function criarEspelho({ TAB, NOME, CFG = {}, rotulo, marca, antes = [] }) {
  const salvo = {}; Object.keys(TAB).forEach(t => salvo[t] = new Map());   // id → { json, em }: o que o banco tem
  const forcar = new Set();   // t|id que devem receber o valor do banco mesmo com mudança local (conflito)
  let ligado = false, fila = Promise.resolve(), relogio = null, pendentesAvisados = 0;
  Object.keys(TAB).forEach(t => { TABELAS_BANCO[t] = { ordem: 'criado_em' }; });

  const raiz = () => {
    let w = window;
    try { while (w.parent !== w && w.parent.location.origin === location.origin) w = w.parent; } catch {}
    return w.__gsDados || (w.__gsDados = {});
  };
  const lista = t => raiz()[TAB[t]];
  const mapa = t => !!CFG[t]?.mapa;
  const chave = (t, id) => t + '|' + id;
  const novoId = (t, o) => CFG[t]?.id?.(o) || t.slice(0, 2) + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  // [id, valor] de cada item da lista (o item ganha id se ainda não tem)
  function entradas(t) {
    const x = lista(t); if (!x) return [];
    if (mapa(t)) return Object.keys(x).map(k => [k, x[k]]);
    return x.map(o => { if (!o.id) o.id = novoId(t, o); return [o.id, o]; });
  }
  function tirar(t, id) {
    const x = lista(t);
    if (mapa(t)) delete x[id]; else { const i = x.findIndex(o => o.id === id); if (i >= 0) x.splice(i, 1); }
  }
  function por(t, id, atual, novo) {
    const x = lista(t);
    if (mapa(t)) { x[id] = novo; return; }
    if (atual) { Object.keys(atual).forEach(k => delete atual[k]); Object.assign(atual, novo); }   // o MESMO objeto
    else x.push(novo);
  }

  /* ---------- Banco → telas ---------- */
  function mesclar(t) {
    if (!lista(t)) return;
    const doBanco = dadosBanco.lista(t), noBanco = new Set(doBanco.map(r => r.id)), atual = new Map(entradas(t));
    // Cancelado em outro computador: sai daqui também (se aqui não há mudança ainda não gravada)
    for (const [id, v] of atual) {
      const s = salvo[t].get(id), f = forcar.has(chave(t, id));
      if (s && !noBanco.has(id) && (JSON.stringify(v) === s.json || f)) { tirar(t, id); salvo[t].delete(id); forcar.delete(chave(t, id)); }
    }
    for (const r of doBanco) {
      const s = salvo[t].get(r.id), v = atual.get(r.id), f = forcar.has(chave(t, r.id));
      if (s && s.em === r.atualizado_em && !f) continue;                    // nada novo
      if (s && !f && (v === undefined || JSON.stringify(v) !== s.json)) continue;   // mudado/tirado aqui e ainda não gravado: a gravação decide
      const json = JSON.stringify(r.dados);
      salvo[t].set(r.id, { json, em: r.atualizado_em }); forcar.delete(chave(t, r.id));
      por(t, r.id, mapa(t) ? undefined : v, JSON.parse(json));
    }
  }

  /* ---------- Telas → banco ---------- */
  const agendar = () => { clearTimeout(relogio); relogio = setTimeout(() => { fila = fila.then(gravarTudo).catch(e => console.warn(rotulo + ':', e)); }, 60); };

  async function gravarTudo() {
    let aguardando = 0;
    for (const t of Object.keys(TAB)) {
      const aqui = new Set();
      for (const [id, v] of entradas(t)) {
        aqui.add(id);
        if (v === undefined) continue;
        const json = JSON.stringify(v), s = salvo[t].get(id);
        if (s && s.json === json) continue;
        const dados = JSON.parse(json);
        const res = s ? await db.from(t).update({ dados }).eq('id', id).eq('atualizado_em', s.em).select('id, atualizado_em')
                      : await db.from(t).insert({ id, dados }).select('id, atualizado_em');
        if (res.error) { if (await erro(t, id, res.error)) aguardando++; continue; }
        if (!res.data?.length) { await conflito(t, id); continue; }
        salvo[t].set(id, { json, em: res.data[0].atualizado_em });
      }
      // Saiu da lista (excluído na tela): CANCELA no banco (nada se exclui: fica no histórico, tela Cancelados),
      // conferindo que ninguém mudou antes
      for (const [id, s] of [...salvo[t]]) {
        if (aqui.has(id)) continue;
        const res = await db.from(t).update({ cancelado_em: new Date().toISOString() }).eq('id', id).eq('atualizado_em', s.em).select('id');
        if (res.error) { if (await erro(t, id, res.error)) aguardando++; continue; }
        if (!res.data?.length) { await conflito(t, id); continue; }
        salvo[t].delete(id);
      }
    }
    if (aguardando && aguardando !== pendentesAvisados)
      aviso(`${aguardando} registro(s) de ${rotulo} ainda não chegaram ao banco (sem internet?). Ficam guardados nesta janela e sobem sozinhos quando a conexão voltar: não feche o sistema.`);
    if (!aguardando && pendentesAvisados) aviso(`Conexão de volta: ${rotulo} chegou ao banco.`);
    pendentesAvisados = aguardando;
  }

  // Devolve true quando vale tentar de novo depois (sem conexão)
  async function erro(t, id, e) {
    const semRede = !e.code || /fetch|network|failed/i.test(e.message || '');
    if (e.code === '23505') { await conflito(t, id, /_cnpj/.test(e.message || '') ? 'Já existe outro cadastro com este CNPJ (talvez incluído agora em outro computador)'
      : /_codigo/.test(e.message || '') ? 'Já existe outro cadastro com este código nesta unidade (talvez incluído agora em outro computador)'
      : 'Outro computador gravou o mesmo registro antes de você'); return false; }
    if (semRede) return true;
    forcar.add(chave(t, id));
    popup('Não foi gravado', `Não foi possível gravar ${NOME[t]} no banco: ${e.message}. A tela volta a mostrar o que está gravado.`);
    await dadosBanco.recarregar(t, true); mesclar(t); await dadosBanco.gravou(t);
    return false;
  }

  async function conflito(t, id, motivo) {
    forcar.add(chave(t, id));
    popup('Alterado em outra tela', `${motivo || `Alguém mudou ${NOME[t]} em outro computador antes de você`}. ` +
      'O que você fez agora NÃO foi gravado: a tela já mostra o valor atual. Confira e faça de novo, se ainda for preciso.');
    await dadosBanco.recarregar(t, true);
    mesclar(t);
    await dadosBanco.gravou(t);   // relê e avisa todas as abas
  }

  /* ---------- Avisos na casca ---------- */
  function popup(titulo, texto) {
    const v = document.createElement('div'); v.className = 'veu';
    v.innerHTML = `<div class="janela" role="alertdialog" aria-modal="true"><div class="janela-cab"><h2>${esc(titulo)}</h2></div>
      <div class="janela-form"><p>${esc(texto)}</p></div><div class="janela-rodape"><button type="button" class="btn btn-pri">Entendi</button></div></div>`;
    v.querySelector('button').onclick = () => v.remove();
    document.body.appendChild(v); v.querySelector('button').focus();
  }
  function aviso(texto) {
    let el = document.getElementById('avisoEspelho');
    if (!el) { el = document.createElement('div'); el.id = 'avisoEspelho'; el.className = 'selo-atualizado'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = texto; el.classList.remove('oculto'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('oculto'), 12000);
  }

  /* ---------- Ligar ---------- */
  async function carregar() {
    try { await dadosBanco.garantir(...Object.keys(TAB)); }
    catch (e) { console.warn(rotulo + ' ainda não está no banco:', e.message); return; }
    if (antes.length) try { await dadosBanco.garantir(...antes); } catch (e) { console.warn(rotulo + ':', e.message); }
    // antes de abrir as abas: nada de exemplo (lista vazia; "mapa" começa com o padrão, ex.: regra do consumo)
    const g = raiz(); Object.entries(TAB).forEach(([t, k]) => { g[k] = mapa(t) ? { ...(CFG[t].padrao || {}) } : []; });
    if (marca) g[marca] = true;
    Object.keys(TAB).forEach(mesclar);
    ligado = true;
    dadosBanco.aoMudar(t => { if (TAB[t]) mesclar(t); });
    window.addEventListener('message', e => { const d = e.data;
      if (e.origin === location.origin && d?.tipo === 'dados' && d.de !== 'banco' && d.tabelas?.some(t => TAB[t])) agendar(); });
    setInterval(() => { if (pendentesAvisados) agendar(); }, 15000);
    window.addEventListener('online', agendar);
  }

  return { carregar, ligado: () => ligado };
}

/* ---------- Folha: lançamentos, adiantamentos, fechamento e autorizações de consumo ---------- */
const FOLHA_BANCO = criarEspelho({
  rotulo: 'lançamentos da folha', marca: 'FOLHA_BANCO',
  TAB: { lancamentos: 'LANCAMENTOS', adiantamentos: 'ADIANTAMENTOS', fechamentos_folha: 'FECHAMENTOS_FOLHA', autorizacoes_consumo: 'AUTORIZACOES_CONSUMO' },
  NOME: { lancamentos: 'o lançamento', adiantamentos: 'o adiantamento', fechamentos_folha: 'o fechamento da folha', autorizacoes_consumo: 'a autorização de consumo' },
  // A folha usa também o cadastro de eventos e as contas a pagar (adiantamento pago, contas do fechamento)
  antes: ['eventos_folha', 'contas_pagar', 'categorias_financeiras']
});

/* ---------- Tudo o que antes ficava só na memória da tela (revisão 1.2) ---------- */
const TELAS_BANCO = criarEspelho({
  rotulo: 'cadastros e lançamentos', marca: 'TELAS_BANCO',
  TAB: { fornecedores: 'FORNECEDORES', clientes_pj: 'CLIENTES_PJ', centros: 'CENTROS', consumos_pj: 'CONSUMOS_PJ', fechamentos_pj: 'FECHAMENTOS_PJ',
    receber_outros: 'RECEBER_OUTROS', notas_entrada: 'NOTAS_ENTRADA', compra_itens: 'COMPRA_ITENS', transferencias: 'TRANSFERENCIAS', estoque: 'ESTOQUE',
    fichas: 'FICHAS', pagamentos_13: 'PAGAMENTOS_13', taxas_contrato: 'TAXAS_CONTRATO', extrato_cartoes: 'EXTRATO_CARTOES', comandas: 'COMANDAS', regra_consumo: 'REGRA_CONSUMO',
    produto_composicao: 'PRODUTO_COMPOSICAO', vt_mes: 'VT_MES' },
  NOME: { fornecedores: 'o fornecedor', clientes_pj: 'o cliente PJ', centros: 'o centro de custo', consumos_pj: 'o consumo do convênio', fechamentos_pj: 'o fechamento PJ',
    receber_outros: 'o recebível', notas_entrada: 'a nota de entrada', compra_itens: 'os itens da compra', transferencias: 'a transferência', estoque: 'o saldo de estoque',
    fichas: 'a ficha técnica', pagamentos_13: 'o pagamento do 13º', taxas_contrato: 'a taxa da maquininha', extrato_cartoes: 'o extrato do cartão', comandas: 'a comanda',
    regra_consumo: 'a regra do consumo interno', produto_composicao: 'a composição do produto', vt_mes: 'o vale-transporte do mês' },
  CFG: {
    estoque: { id: o => (o.insumo + '@' + o.local).slice(0, 120) },   // um saldo por insumo e local: dois computadores não criam dois
    compra_itens: { mapa: true },                                     // nota → itens
    regra_consumo: { mapa: true, padrao: { pctSalario: 20, teto: 400 } },
    produto_composicao: { mapa: true },                               // produto → { perda, comp }
    vt_mes: { id: o => ('vt:' + o.comp + ':' + o.colab).slice(0, 120) } // um vale por pessoa e mês: dois computadores não criam dois
  }
});
