/* =====================================================================
   Gran Sabor · sessao.js — segurança da sessão e versão do sistema (casca)
   Mesma dinâmica do "novo projeto folha" (Drogarema), com as regras da Gran Sabor:
   1. 15 minutos sem mexer no sistema = sai e pede e-mail e senha de novo.
      Exceção: o computador do caixa (aba Frente de caixa aberta) fica ligado o período todo.
   2. Todo dia às 23:59 (Brasília) TODOS saem, inclusive o caixa: as abas são fechadas
      e, no próximo login, o sistema abre com a versão mais nova das telas.
   3. Saiu versão nova (pacote juntado): faixa azul "Atualizar agora" (versao.txt).
   4. Ao vivo caiu (internet, Realtime): faixa vermelha no topo até voltar.
   ===================================================================== */
window.SESSAO = (() => {
  const MIN_INATIVO = 15, AVISO_SEG = 60;          // aviso 1 minuto antes de sair
  const TELA_CAIXA = 'caixa';                       // id da Frente de caixa (PDV) em menu.js
  const SP = (ms, o) => new Date(ms).toLocaleString('en-CA', Object.assign({ timeZone: 'America/Sao_Paulo', hour12: false }, o));
  // último 23:59 de Brasília até o instante ms
  const corte = ms => {
    const d = SP(ms, { year: 'numeric', month: '2-digit', day: '2-digit' }), hm = SP(ms, { hour: '2-digit', minute: '2-digit' }).replace(/^24/, '00');
    let c = Date.parse(d + 'T23:59:00-03:00'); if (hm < '23:59') c -= 864e5; return c;
  };
  let ultimoMovimento = Date.now(), entrou = 0, saindo = false;

  function faixa(id, cor, html) {
    let el = document.getElementById(id);
    if (!html) { el?.remove(); return null; }
    if (!el) { el = document.createElement('div'); el.id = id; el.className = 'faixa-sessao'; el.setAttribute('role', 'alert'); document.body.appendChild(el); }
    el.style.background = cor; el.innerHTML = html;
    return el;
  }

  // Renova no cache do navegador a casca, as abas e os scripts: depois do login tudo vem na versão nova
  async function renovarCache() {
    const us = [location.href, 'index.html', 'versao.txt'];
    document.querySelectorAll('iframe').forEach(f => { if (f.src) us.push(f.src); });
    document.querySelectorAll('script[src], link[rel="stylesheet"]').forEach(x => { const u = x.src || x.href; if (u && u.startsWith(location.origin)) us.push(u); });
    await Promise.race([Promise.all(us.map(u => fetch(u, { cache: 'reload' }).catch(() => {}))), new Promise(r => setTimeout(r, 4000))]);
  }

  // Sai de verdade: fecha todas as abas (não reabrem no próximo login), renova o cache e volta ao login
  async function encerrar(motivo) {
    if (saindo) return; saindo = true;
    try { localStorage.removeItem('gs_abas'); localStorage.removeItem('gs_ativa'); } catch {}
    document.querySelectorAll('#area iframe').forEach(f => f.remove());
    await renovarCache();
    try { if (window.db) await db.auth.signOut({ scope: 'local' }); } catch {}
    location.replace('index.html?motivo=' + motivo);
  }

  /* ---------- 1. Inatividade (15 min), menos no caixa ---------- */
  const caixaAberto = () => typeof abas !== 'undefined' && abas.some(a => a.id === TELA_CAIXA);
  const mexeu = () => { ultimoMovimento = Date.now(); if (document.getElementById('faixaInativo')) faixa('faixaInativo'); };
  const EVENTOS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'];
  function ouvirMovimento(doc) { EVENTOS.forEach(ev => doc.addEventListener(ev, mexeu, { passive: true, capture: true })); }
  // cada aba é um iframe da mesma casca: o movimento dentro da tela também conta
  function vigiarAba(iframe) {
    const ligar = () => { try { ouvirMovimento(iframe.contentDocument); } catch {} };
    iframe.addEventListener('load', ligar); ligar();
  }
  function conferirInatividade() {
    if (saindo) return;
    if (caixaAberto()) { ultimoMovimento = Date.now(); faixa('faixaInativo'); return; }
    const parado = (Date.now() - ultimoMovimento) / 1000, limite = MIN_INATIVO * 60;
    if (parado >= limite) return encerrar('inatividade');
    if (parado >= limite - AVISO_SEG) {
      const resta = Math.ceil(limite - parado);
      faixa('faixaInativo', '#7c2d12', `Sem uso há ${MIN_INATIVO - 1} minutos: o sistema sai em <b>${resta} s</b> e pede o login de novo. Mexa o mouse ou toque na tela para continuar.`);
    }
  }

  /* ---------- 2. Encerramento diário às 23:59 (todos, inclusive o caixa) ---------- */
  let avisadoFim = false;
  function conferirFimDoDia() {
    if (saindo || !entrou) return;
    if (entrou < corte(Date.now())) return encerrar('fim-do-dia');
    const hm = SP(Date.now(), { hour: '2-digit', minute: '2-digit' });
    if (!avisadoFim && hm >= '23:54' && hm < '23:59') {
      avisadoFim = true;
      faixa('faixaFimDia', '#7c2d12', 'Às 23:59 o sistema fecha todas as telas e pede o login de novo (e-mail e senha). Salve o que está fazendo.');
    }
  }

  /* ---------- 3. Versão nova do sistema ---------- */
  let versao = null;
  const lerVersao = () => fetch('versao.txt?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.text() : null).then(t => t && t.trim()).catch(() => null);
  async function conferirVersao() {
    const v = await lerVersao(); if (!v) return;
    let ant = null; try { ant = localStorage.getItem('gs_versao'); } catch {}
    if (versao === null) {
      versao = v; try { localStorage.setItem('gs_versao', v); } catch {}
      // abriu depois de uma atualização: renova o cache uma vez (o GitHub pode ter entregue arquivo antigo)
      if (ant && ant !== v) renovarCache();
      return;
    }
    if (v === versao) return;
    const el = faixa('faixaVersao', '#1d4ed8', 'O sistema foi atualizado. Salve o que estiver digitando e clique em <button type="button" class="btn">Atualizar agora</button>');
    el.querySelector('button').onclick = async () => {
      el.querySelector('button').textContent = 'Atualizando…';
      try { localStorage.setItem('gs_versao', v); } catch {}
      await renovarCache(); location.reload();
    };
  }

  /* ---------- 4. Ao vivo caiu ---------- */
  let relogioQueda = null;
  function aoVivo(ok) {
    clearTimeout(relogioQueda);
    if (ok) { faixa('faixaAoVivo'); return; }
    // espera 5 s: uma piscada da internet não precisa de alarme
    relogioQueda = setTimeout(() => faixa('faixaAoVivo', '#b42318',
      'Sem atualização ao vivo agora (internet ou servidor). O sistema confere sozinho a cada 10 segundos; confira a internet. Antes de pagar ou fechar algo, espere esta faixa sumir.'), 5000);
  }

  function iniciar(usuario) {
    ouvirMovimento(document);
    entrou = Date.parse(usuario?.last_sign_in_at || '') || Date.now();
    conferirFimDoDia();
    setInterval(() => { conferirInatividade(); conferirFimDoDia(); }, 1000);
    conferirVersao(); setInterval(conferirVersao, 120000); window.addEventListener('focus', conferirVersao);
    if (window.dadosBanco) dadosBanco.aoMudarConexao(aoVivo);
    window.addEventListener('offline', () => aoVivo(false));
    window.addEventListener('online', () => { if (window.dadosBanco?.aoVivo()) aoVivo(true); });
  }
  return { iniciar, vigiarAba, encerrar, caixaAberto };
})();
