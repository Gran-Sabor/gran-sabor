/* =====================================================================
   Gran Sabor · folha-banco.js — lançamentos da folha no banco, ao vivo
   Roda na casca (sistema.html). As telas (Lançamentos do mês, Consumo
   interno, PDV, Adiantamento, Folha e holerites, Custos...) continuam
   usando LANCAMENTOS, ADIANTAMENTOS, FECHAMENTOS_FOLHA e
   AUTORIZACOES_CONSUMO; com o banco ligado, essas listas passam a ser o
   espelho das tabelas (mesmo jeito do caixa/vendas, caixas-banco.js):
   - ao entrar, a casca lê as tabelas ANTES de abrir as abas;
   - quando uma tela grava (avisarMudanca('lancamentos' | ...)), descobre o
     que entrou, mudou ou saiu e grava no banco com conferência
     (atualizado_em): se outro computador mudou antes, nada é gravado e a
     tela mostra o valor novo;
   - quando o banco muda (Realtime), troca o conteúdo do MESMO objeto e
     todas as abas abertas se redesenham sozinhas.
   Sem as tabelas (migração ainda não aplicada) ou no modo demonstração,
   tudo segue como antes, em memória.
   ===================================================================== */
const FOLHA_BANCO = (() => {
  const TAB = { lancamentos: 'LANCAMENTOS', adiantamentos: 'ADIANTAMENTOS', fechamentos_folha: 'FECHAMENTOS_FOLHA', autorizacoes_consumo: 'AUTORIZACOES_CONSUMO' };
  const NOME = { lancamentos: 'o lançamento', adiantamentos: 'o adiantamento', fechamentos_folha: 'o fechamento da folha', autorizacoes_consumo: 'a autorização de consumo' };
  const salvo = {}; Object.keys(TAB).forEach(t => salvo[t] = new Map());   // id → { json, em }: o que o banco tem
  const forcar = new Set();   // ids que devem receber o valor do banco mesmo com mudança local (conflito)
  let ligado = false, fila = Promise.resolve(), relogio = null, pendentesAvisados = 0;
  Object.keys(TAB).forEach(t => { TABELAS_BANCO[t] = { ordem: 'criado_em' }; });

  const raiz = () => {
    let w = window;
    try { while (w.parent !== w && w.parent.location.origin === location.origin) w = w.parent; } catch {}
    return w.__gsDados || (w.__gsDados = {});
  };
  const lista = t => raiz()[TAB[t]];

  /* ---------- Banco → telas ---------- */
  function mesclar(t) {
    const arr = lista(t); if (!arr) return;
    const doBanco = dadosBanco.lista(t), noBanco = new Set(doBanco.map(r => r.id));
    // Apagado em outro computador: sai daqui também (se aqui não há mudança ainda não gravada)
    for (let i = arr.length - 1; i >= 0; i--) {
      const o = arr[i], s = salvo[t].get(o.id);
      if (s && !noBanco.has(o.id) && (JSON.stringify(o) === s.json || forcar.has(o.id))) { arr.splice(i, 1); salvo[t].delete(o.id); forcar.delete(o.id); }
    }
    const porId = new Map(arr.map(o => [o.id, o]));
    for (const r of doBanco) {
      const s = salvo[t].get(r.id), o = porId.get(r.id), f = forcar.has(r.id);
      if (s && s.em === r.atualizado_em && !f) continue;              // nada novo
      if (s && !f && (!o || JSON.stringify(o) !== s.json)) continue;    // mudado/apagado aqui e ainda não gravado: a gravação decide
      const json = JSON.stringify(r.dados);
      salvo[t].set(r.id, { json, em: r.atualizado_em }); forcar.delete(r.id);
      if (o) { Object.keys(o).forEach(k => delete o[k]); Object.assign(o, JSON.parse(json)); }   // o MESMO objeto
      else arr.push(JSON.parse(json));
    }
  }

  /* ---------- Telas → banco ---------- */
  const agendar = () => { clearTimeout(relogio); relogio = setTimeout(() => { fila = fila.then(gravarTudo).catch(e => console.warn('Folha:', e)); }, 60); };

  async function gravarTudo() {
    let aguardando = 0;
    for (const t of Object.keys(TAB)) {
      const arr = lista(t) || [], aqui = new Set();
      for (const o of [...arr]) {
        if (!o.id) o.id = t.slice(0, 2) + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        aqui.add(o.id);
        const json = JSON.stringify(o), s = salvo[t].get(o.id);
        if (s && s.json === json) continue;
        const dados = JSON.parse(json);
        const res = s ? await db.from(t).update({ dados }).eq('id', o.id).eq('atualizado_em', s.em).select('id, atualizado_em')
                      : await db.from(t).insert({ id: o.id, dados }).select('id, atualizado_em');
        if (res.error) { if (await erro(t, o, res.error)) aguardando++; continue; }
        if (!res.data?.length) { await conflito(t, o); continue; }
        salvo[t].set(o.id, { json, em: res.data[0].atualizado_em });
      }
      // Saiu da lista (excluído na tela): CANCELA no banco (nada se exclui: fica no histórico, tela Cancelados),
      // conferindo que ninguém mudou antes
      for (const [id, s] of [...salvo[t]]) {
        if (aqui.has(id)) continue;
        const res = await db.from(t).update({ cancelado_em: new Date().toISOString() }).eq('id', id).eq('atualizado_em', s.em).select('id');
        if (res.error) { if (await erro(t, { id }, res.error)) aguardando++; continue; }
        if (!res.data?.length) { await conflito(t, { id }); continue; }
        salvo[t].delete(id);
      }
    }
    if (aguardando && aguardando !== pendentesAvisados)
      aviso(`${aguardando} lançamento(s) da folha ainda não chegaram ao banco (sem internet?). Ficam guardados nesta janela e sobem sozinhos quando a conexão voltar: não feche o sistema.`);
    if (!aguardando && pendentesAvisados) aviso('Conexão de volta: os lançamentos da folha chegaram ao banco.');
    pendentesAvisados = aguardando;
  }

  // Devolve true quando vale tentar de novo depois (sem conexão)
  async function erro(t, o, e) {
    const semRede = !e.code || /fetch|network|failed/i.test(e.message || '');
    if (e.code === '23505') { await conflito(t, o, 'Outro computador gravou o mesmo registro antes de você'); return false; }
    if (semRede) return true;
    forcar.add(o.id);
    popup('Não foi gravado', `Não foi possível gravar ${NOME[t]} no banco: ${e.message}. A tela volta a mostrar o que está gravado.`);
    await dadosBanco.recarregar(t, true); mesclar(t); await dadosBanco.gravou(t);
    return false;
  }

  async function conflito(t, o, motivo) {
    forcar.add(o.id);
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
    let el = document.getElementById('avisoFolhaBanco');
    if (!el) { el = document.createElement('div'); el.id = 'avisoFolhaBanco'; el.className = 'selo-atualizado'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = texto; el.classList.remove('oculto'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('oculto'), 12000);
  }

  /* ---------- Ligar ---------- */
  async function carregar() {
    try { await dadosBanco.garantir(...Object.keys(TAB)); }
    catch (e) { console.warn('Lançamentos da folha ainda não estão no banco:', e.message); return; }
    // A folha usa também o cadastro de eventos e as contas a pagar (adiantamento pago, contas do fechamento)
    try { await dadosBanco.garantir('eventos_folha', 'contas_pagar', 'categorias_financeiras'); } catch (e) { console.warn('Folha:', e.message); }
    const g = raiz(); Object.values(TAB).forEach(k => { g[k] = []; });   // antes de abrir as abas: nada de exemplo
    g.FOLHA_BANCO = true;
    Object.keys(TAB).forEach(mesclar);
    ligado = true;
    dadosBanco.aoMudar(t => { if (TAB[t]) mesclar(t); });
    window.addEventListener('message', e => { const d = e.data;
      if (e.origin === location.origin && d?.tipo === 'dados' && d.de !== 'banco' && d.tabelas?.some(t => TAB[t])) agendar(); });
    setInterval(() => { if (pendentesAvisados) agendar(); }, 15000);
    window.addEventListener('online', agendar);
  }

  return { carregar, ligado: () => ligado };
})();
