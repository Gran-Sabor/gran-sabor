/* =====================================================================
   Gran Sabor · aprovacao.js — peças comuns das telas do RH (modelo da Drogarema)
   - Quem aprova: a pessoa com a marca usuarios.aprova_rh (Fernanda). O banco
     barra a decisão de quem não tem a marca (gatilho aprovacao_rh_proteger).
   - Justificativa: mínimo de letras + aviso de "justificativa fraca" com exemplo.
   - Rascunho: o que se digita fica guardado neste computador até confirmar
     (localStorage; sem ele, só enquanto a tela estiver aberta).
   - Fontes de aprovação: cada tela que manda algo para a Fernanda aprovar se
     registra em APR.FONTES; a tela "Aprovações do RH", o sino e as Pendências
     leem a mesma lista.
   Precisa de: tela.js, exemplo.js.
   ===================================================================== */
const APR = (() => {
  // Aprovador: no modo demonstração, quem está usando; com o banco, só quem tem a marca
  function souAprovador() {
    try {
      if (typeof MODO_DEMO !== 'undefined' && MODO_DEMO) return casca().APROVA_RH !== false;   // demonstração: aprova (APROVA_RH = false simula a Michele)
      return casca().APROVA_RH === true;
    } catch { return false; }
  }
  const QUEM = 'a Fernanda';

  /* ---------- Justificativa ---------- */
  const GENERICAS = ['valor diario', 'valor dia', 'ajuste', 'correcao', 'corrigido', 'alteracao', 'mudanca', 'conforme', 'ok', 'teste',
    'novo valor', 'atualizacao', 'admissao', 'acordo', 'desconto', 'combinado', 'pedido', 'solicitado'];
  const limpa = t => String(t || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  // Curta, poucas palavras ou genérica: aviso (não bloqueia)
  const fraca = t => { const s = limpa(t); return !!s && (s.length < 20 || s.split(' ').length < 3 || GENERICAS.includes(s)); };
  const curta = (t, min = 10) => String(t || '').trim().length < min;
  // Texto de dica embaixo do campo: vazio = exemplo; fraca = aviso + exemplo
  const dica = (t, exemplo) => !String(t || '').trim() ? exemplo : fraca(t) ? `Justificativa fraca: diga o porquê. ${exemplo}` : '';

  /* ---------- Rascunho ---------- */
  const memoria = {};
  function rascunho(chave) {
    const k = 'gs_rasc_' + chave;
    const ler = () => { try { const x = localStorage.getItem(k); if (x !== null) return JSON.parse(x); } catch {} return memoria[k] || null; };
    const por = r => { memoria[k] = r; try { if (r) localStorage.setItem(k, JSON.stringify(r)); else localStorage.removeItem(k); } catch {} };
    return {
      ler, por,
      itens: () => ler()?.itens || {},
      em: () => ler()?.em || null,
      // grava os itens (id → campos); vazio apaga
      gravar(itens) { por(Object.keys(itens).length ? { em: ler()?.em || new Date().toISOString(), itens } : null); },
      tirar(ids) { const r = ler(); if (!r) return; ids.forEach(id => delete r.itens[id]); por(Object.keys(r.itens).length ? r : null); },
      limpar: () => por(null)
    };
  }
  const hora = iso => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  // Faixa "N preenchimentos guardados neste computador" com o botão de descartar
  function avisoRascunho(r, aoDescartar) {
    const n = Object.keys(r.itens()).length; if (!n) return '';
    setTimeout(() => { const b = document.getElementById('btnDescartarRasc'); if (b) b.onclick = () => { r.limpar(); aoDescartar(); }; });
    return `<div class="aviso"><b>${n} preenchimento(s) guardado(s) neste computador</b> (ainda não confirmados), desde ${hora(r.em())}. Nada se perde até confirmar.
      <button type="button" class="btn" id="btnDescartarRasc">Descartar o que foi digitado</button></div>`;
  }

  /* ---------- Fontes de aprovação (uma por tela) ----------
     pendentes() → [{ id, colab, comp, titulo, de, para, motivo, detalhe, desde }] */
  const nomeColab = id => (typeof colab === 'function' ? colab(id).nome : id);
  const FONTES = [
    { id: 'vt', nome: 'Vale-transporte', tela: 'vale_transporte',
      pendentes: () => (typeof VT_MES === 'undefined' ? [] : VT_MES.filter(x => x.status === 'aguardando')).map(x => {
        const ant = (VT_MES.find(y => y.colab === x.colab && y.comp === compAnterior(x.comp) && ['lancado', 'aguardando'].includes(y.status)) || {}).valor || 0;
        return { id: x.id, colab: x.colab, comp: x.comp, titulo: nomeColab(x.colab), de: Number(ant), para: Number(x.valor), motivo: x.motivo || '',
          detalhe: `${x.dias} dias × ${reais(x.valorDia)}${x.justValorDia ? ' · valor/dia: ' + x.justValorDia : ''}`, desde: x.enviadoEm };
      }) }
  ];
  const pendentes = () => FONTES.flatMap(f => f.pendentes().map(p => ({ ...p, fonte: f })));
  const VIGIAR = ['vt_mes'];

  /* ---------- "Abrir" na tela de origem já no mês e na aba de aprovação ----------
     A tela Aprovações do RH deixa o pedido no localStorage; a tela de origem lê ao abrir
     (até 1 min depois) ou na hora, se já estiver aberta noutra aba (evento storage). */
  function irPara(fonte, comp) {
    try { localStorage.setItem('gs_ir_' + fonte.tela, JSON.stringify({ comp, em: Date.now() })); } catch {}
    if (typeof abrirTela === 'function') abrirTela(fonte.tela);
  }
  function aoIrPara(tela, cb) {
    const k = 'gs_ir_' + tela;
    const ler = () => { try { const x = JSON.parse(localStorage.getItem(k) || 'null'); if (x && Date.now() - x.em < 60000) { localStorage.removeItem(k); cb(x); } } catch {} };
    ler(); window.addEventListener('storage', e => { if (e.key === k && e.newValue) ler(); });
  }

  return { souAprovador, QUEM, fraca, curta, dica, rascunho, avisoRascunho, hora, FONTES, pendentes, VIGIAR, irPara, aoIrPara };
})();
