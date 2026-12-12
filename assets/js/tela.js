/* =====================================================================
   Gran Sabor · tela.js — ajudas comuns a todas as telas (dentro das abas)
   ===================================================================== */
const $ = id => document.getElementById(id);
const reais = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const numero = (v, casas = 0) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const pct = v => numero(v, 1) + '%';
const dataBR = d => new Date(d).toLocaleDateString('pt-BR');

// Unidade escolhida no topo da casca (vale para todas as abas)
function unidadeAtual() { try { return JSON.parse(localStorage.getItem('gs_unidade')) || 'todas'; } catch { return 'todas'; } }
function aoTrocarUnidade(fn) { window.addEventListener('message', e => { if (e.data?.tipo === 'unidade') fn(e.data.valor); }); }

// Abre outra tela numa aba da casca
function abrirTela(id) {
  if (window.parent !== window) window.parent.postMessage({ tipo: 'abrir', id }, location.origin);
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-abrir]');
  if (a) { e.preventDefault(); abrirTela(a.dataset.abrir); }
});

/* ---------- Busca inteligente ----------
   Ignora acentos e maiúsculas; várias palavras = todas precisam aparecer
   (em qualquer ordem); números também acham CNPJ/CPF/código sem pontuação. */
const normalizar = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function casaBusca(texto, q) {
  const termos = normalizar(q).split(/\s+/).filter(Boolean);
  if (!termos.length) return true;
  const h = normalizar(texto), hd = h.replace(/[^0-9a-z]/g, '');
  return termos.every(t => h.includes(t) || (/[0-9]/.test(t) && hd.includes(t.replace(/[^0-9a-z]/g, ''))));
}

/* ---------- Campo de pesquisa com sugestão ao digitar (combobox) ----------
   campoBusca(input, op): ao focar ou digitar abre a lista; setas + Enter escolhem, Esc fecha.
   op.itens()  → [{ id, nome, sub, etq, busca, bloqueio }] na ordem de preferência (bloqueio = texto: aparece, mas não escolhe)
   op.aoEscolher(item | null) → chamado ao escolher e ao apagar o texto
   op.novo(texto) → rótulo da linha "cadastrar novo" (ou '' para não oferecer); escolher deixa input.dataset.novo = '1'
   op.livre: o texto digitado vale como está (ex.: função); escolher só completa
   O id escolhido fica em input.dataset.id. Devolve { id(), definir(id), abrir(), fechar() }. */
function campoBusca(input, op) {
  const lista = document.createElement('div'); lista.className = 'sugestoes'; lista.hidden = true; lista.setAttribute('role', 'listbox');
  lista.id = 'sug' + Math.random().toString(36).slice(2, 8);
  Object.assign(input, { autocomplete: 'off', spellcheck: false });
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-controls', lista.id); input.setAttribute('aria-expanded', 'false');
  document.body.appendChild(lista);
  const max = op.max || 8;
  let vistos = [], ativo = -1;
  const escolhido = () => (op.itens() || []).find(i => i.id === input.dataset.id) || null;
  function posicionar() {
    const r = input.getBoundingClientRect(), baixo = innerHeight - r.bottom;
    Object.assign(lista.style, { left: r.left + 'px', width: Math.max(r.width, 260) + 'px' });
    if (baixo < 220 && r.top > baixo) Object.assign(lista.style, { top: '', bottom: (innerHeight - r.top + 2) + 'px', maxHeight: Math.min(320, r.top - 8) + 'px' });
    else Object.assign(lista.style, { bottom: '', top: (r.bottom + 2) + 'px', maxHeight: Math.min(320, baixo - 8) + 'px' });
  }
  function abrir() {
    if (input.disabled || input.readOnly) return;
    const q = input.value.trim(), qn = normalizar(q), todos = op.itens() || [];
    // com o nome escolhido no campo, mostra todos (para trocar); digitando, filtra: primeiro quem começa com o texto, depois quem tem o texto inteiro no nome
    const filtra = q && !(input.dataset.id && escolhido()?.nome === q);
    const achados = filtra ? todos.filter(i => casaBusca([i.nome, i.sub, i.busca].join(' '), q))
      .map((i, n) => { const nn = normalizar(i.nome); return [i, nn.startsWith(qn) ? 0 : nn.includes(qn) ? 1 : 2, n]; }).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]) : todos;
    vistos = achados.slice(0, max);
    const novo = q && op.novo && !todos.some(i => normalizar(i.nome) === qn) ? op.novo(q) : '';
    if (novo) vistos.push({ id: '', novo: true, nome: q, rot: novo });
    ativo = vistos.findIndex(i => !i.bloqueio && (!i.novo || vistos.length === 1));
    lista.innerHTML = vistos.map((i, n) => i.novo ? `<div class="sug novo" role="option" data-n="${n}">${esc(i.rot)}</div>`
      : `<div class="sug${i.bloqueio ? ' bloq' : ''}" role="option" data-n="${n}"${i.bloqueio ? ` aria-disabled="true" title="${esc(i.bloqueio)}"` : ''}>
        <div class="sug-l1"><b>${esc(i.nome)}</b>${i.etq || ''}</div>${i.sub || i.bloqueio ? `<div class="sug-l2">${esc(i.bloqueio || i.sub)}</div>` : ''}</div>`).join('')
      + (achados.length > max ? `<div class="sug-mais">mais ${achados.length - max}: continue digitando</div>` : '')
      + (!vistos.length ? `<div class="sug-mais">${esc(op.vazio || 'Nada encontrado.')}</div>` : '');
    marcar(); posicionar(); lista.hidden = false; input.setAttribute('aria-expanded', 'true');
  }
  function fechar() { lista.hidden = true; input.setAttribute('aria-expanded', 'false'); }
  function marcar() { lista.querySelectorAll('.sug').forEach((el, n) => el.classList.toggle('ativo', n === ativo)); lista.querySelector('.sug.ativo')?.scrollIntoView({ block: 'nearest' }); }
  function escolher(i) {
    if (!i || i.bloqueio) return;
    input.dataset.id = i.id || ''; input.dataset.novo = i.novo ? '1' : '';
    input.value = i.nome; fechar(); op.aoEscolher?.(i.novo ? null : i, i);
  }
  input.addEventListener('focus', abrir);
  input.addEventListener('click', abrir);
  input.addEventListener('input', () => {
    if (!op.livre || input.dataset.id) { const tinha = input.dataset.id; input.dataset.id = ''; input.dataset.novo = ''; if (tinha || !input.value.trim()) op.aoEscolher?.(null, null); }
    abrir();
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !lista.hidden) { e.stopPropagation(); fechar(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (lista.hidden) return abrir();
      const passo = e.key === 'ArrowDown' ? 1 : -1; let n = ativo;
      for (let k = 0; k < vistos.length; k++) { n = (n + passo + vistos.length) % vistos.length; if (!vistos[n].bloqueio) break; }
      ativo = n; marcar();
    }
    if (e.key === 'Enter' && !lista.hidden && vistos[ativo]) { e.preventDefault(); escolher(vistos[ativo]); }
    if (e.key === 'Tab' && !lista.hidden && input.value.trim() && !input.dataset.id && !op.livre && vistos[ativo] && !vistos[ativo].novo) escolher(vistos[ativo]);
  });
  input.addEventListener('blur', () => setTimeout(fechar, 120));
  lista.addEventListener('mousedown', e => { e.preventDefault(); const el = e.target.closest('[data-n]'); if (el) escolher(vistos[+el.dataset.n]); });
  addEventListener('resize', () => { if (!lista.hidden) posicionar(); });
  document.addEventListener('scroll', () => { if (!lista.hidden) posicionar(); }, true);
  // a lista some junto com a janela que tem o campo
  new MutationObserver((_, ob) => { if (!input.isConnected) { lista.remove(); ob.disconnect(); } }).observe(document.body, { childList: true, subtree: true });
  return {
    id: () => input.dataset.id || '',
    novo: () => input.dataset.novo === '1',
    definir(id) { const i = (op.itens() || []).find(x => x.id === id); input.dataset.id = i ? id : ''; input.dataset.novo = ''; input.value = i ? i.nome : ''; },
    abrir, fechar
  };
}

/* ---------- Barra de filtros padrão: Empresa · Unidade · (período) · Busca ----------
   As 3 empresas sempre separadas. Começa pela unidade escolhida no topo. */
// empresa: false esconde o seletor de empresa (tela cujo cadastro não é de uma empresa: insumos, categorias...)
function barraFiltros(el, { aoMudar, periodo = false, unidade = true, empresa = true, placeholder = 'Buscar…' }) {
  const f = { empresa: '', unidade: '', busca: '', de: '', ate: '' };
  const un = unidadeAtual();
  if (un && un !== 'todas' && typeof UNIDADE_EMPRESA !== 'undefined') { f.unidade = un; f.empresa = UNIDADE_EMPRESA[un] || ''; }
  if (periodo) { const h = new Date(); f.de = new Date(h.getFullYear(), h.getMonth(), 1).toISOString().slice(0, 10); f.ate = new Date(h.getFullYear(), h.getMonth() + 1, 0).toISOString().slice(0, 10); }
  el.className = 'filtros';
  const opcoesEmpresa = () => `<option value="">Todas as empresas</option>${EMPRESAS.map(e => `<option value="${e.id}">${esc(e.nome)}</option>`).join('')}`;
  el.innerHTML = `
    <select class="campo${empresa ? '' : ' oculto'}" data-f="empresa" aria-label="Empresa"${empresa ? '' : ' hidden'}>${opcoesEmpresa()}</select>
    ${unidade ? '<select class="campo" data-f="unidade" aria-label="Unidade"></select>' : ''}
    ${periodo ? `<input class="campo" type="date" data-f="de" aria-label="De"><input class="campo" type="date" data-f="ate" aria-label="Até">` : ''}
    <input class="campo busca" type="search" data-f="busca" placeholder="${esc(placeholder)}" aria-label="Buscar">`;
  const sel = n => el.querySelector(`[data-f="${n}"]`);
  const unidadesDe = emp => UNIDADES.filter(u => u.id !== 'todas' && (!emp || UNIDADE_EMPRESA[u.id] === emp));
  const montarUn = () => { if (!unidade) return; const s = sel('unidade');
    s.innerHTML = `<option value="">Todas as unidades</option>` + unidadesDe(f.empresa).map(u => `<option value="${u.id}">${esc(u.nome)}</option>`).join('');
    if (!unidadesDe(f.empresa).some(u => u.id === f.unidade)) f.unidade = ''; s.value = f.unidade; };
  montarUn(); sel('empresa').value = f.empresa;
  if (periodo) { sel('de').value = f.de; sel('ate').value = f.ate; }
  el.addEventListener('input', e => { const n = e.target.dataset.f; if (!n) return; f[n] = e.target.value; if (n === 'empresa') montarUn(); aoMudar(f); });
  // Topo da casca: escolher uma unidade filtra a empresa dela; voltar para "Consolidado (todas)" limpa empresa E unidade
  aoTrocarUnidade(v => { f.unidade = v === 'todas' ? '' : v; f.empresa = f.unidade ? (UNIDADE_EMPRESA[f.unidade] || '') : ''; sel('empresa').value = f.empresa; montarUn(); aoMudar(f); });
  // Unidade nova, CNPJ trocado (empresa nova) ou nome mudado em outra tela/computador: refaz as listas do filtro na hora
  window.addEventListener('message', e => {
    if (e.origin !== location.origin || e.data?.tipo !== 'dados' || !e.data.tabelas?.includes('unidades')) return;
    sel('empresa').innerHTML = opcoesEmpresa();
    if (f.empresa && !EMPRESAS.some(x => x.id === f.empresa)) f.empresa = '';
    sel('empresa').value = f.empresa; montarUn();
  });
  document.addEventListener('keydown', e => {
    const a = document.activeElement;
    if (e.key === '/' && !(a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable))) { e.preventDefault(); sel('busca').focus(); }
  });
  return f;
}
// Linha pertence ao filtro? (empresa: id ou lista de ids; vazio = todas)
function noFiltro(f, { empresa, unidade } = {}) {
  // empresa = raiz do CNPJ da unidade, lida AGORA (cadastro antigo pode ter guardado uma cópia velha da empresa)
  if (unidade && typeof UNIDADE_EMPRESA !== 'undefined' && UNIDADE_EMPRESA[unidade]) empresa = UNIDADE_EMPRESA[unidade];
  if (f.empresa && empresa && !(Array.isArray(empresa) ? empresa.includes(f.empresa) : empresa === f.empresa)) return false;
  if (f.unidade && unidade && unidade !== f.unidade) return false;
  return true;
}

/* ---------- Exportar para planilha (CSV com ; e acentos certos no Excel) ---------- */
function exportarCSV(nome, cabecalho, linhas) {
  const cel = v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const txt = '﻿' + [cabecalho, ...linhas].map(l => l.map(cel).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
  a.download = nome + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const fmtDoc = c => { c = String(c || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  return c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`
    : c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : c; };
// Dígitos verificadores (CNPJ também no formato novo, com letras; CPF só números). Recusa 11111111111111 e afins.
function cnpjValido(c) {
  c = String(c || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(c) || /^(\w)\1{13}$/.test(c)) return false;
  const dv = n => { let soma = 0, peso = n - 7;
    for (let i = 0; i < n; i++) { soma += (c.charCodeAt(i) - 48) * peso; peso = peso === 2 ? 9 : peso - 1; }
    const r = soma % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === +c[12] && dv(13) === +c[13];
}
function cpfValido(c) {
  c = String(c || '').replace(/\D/g, '');
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  const dv = n => { let soma = 0; for (let i = 0; i < n; i++) soma += +c[i] * (n + 1 - i); const r = soma * 10 % 11; return r === 10 ? 0 : r; };
  return dv(9) === +c[9] && dv(10) === +c[10];
}
// Texto do erro (ou '') para CNPJ/CPF digitado; vazio passa (quem exige usa obrig)
function erroDoc(c, { cpf = true } = {}) {
  c = String(c || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (!c) return '';
  if (c.length === 14) return cnpjValido(c) ? '' : 'CNPJ inválido: confira os números (o dígito verificador não bate).';
  if (c.length === 11 && cpf) return cpfValido(c) ? '' : 'CPF inválido: confira os números (o dígito verificador não bate).';
  return cpf ? 'CNPJ (14) ou CPF (11) incompleto.' : 'CNPJ incompleto (são 14 caracteres).';
}

/* =====================================================================
   DADOS SEMPRE ATUALIZADOS EM TODA A CADEIA (regra aprendida na Drogarema)
   Na Drogarema uma tela aberta há horas mostrava o valor antigo e um
   pagamento saiu errado. Por isso, aqui:
   1. Cada dado mora num lugar só (dadoComum / banco) e cada conta é feita
      numa função só (calculos em exemplo.js → depois no banco). Nenhuma tela
      guarda cópia própria nem número calculado "congelado".
   2. Quem grava avisa (avisarMudanca) e toda tela aberta que usa aquele dado
      se redesenha sozinha (vigiarDados), sem atrapalhar quem está digitando.
   3. Antes de pagar, enviar, fechar ou gerar algo, a tela relê o dado e, se
      ele mudou desde que a janela abriu, NÃO confirma: mostra o valor novo.
   ===================================================================== */
// Um único conjunto de dados para todas as abas do sistema (as abas são iframes da mesma casca)
// A casca = a janela mais de cima que ainda é do próprio sistema (na prévia, o sistema roda dentro de outra página)
function casca() {
  let w = window;
  try { while (w.parent !== w && w.parent.location.origin === location.origin) w = w.parent; } catch {}
  return w;
}
function dadoComum(nome, criar) {
  const raiz = casca();
  const loja = raiz.__gsDados || (raiz.__gsDados = {});
  if (!(nome in loja)) loja[nome] = criar();
  return loja[nome];
}
// Avisa todas as abas abertas (e outras janelas do navegador) que estes dados mudaram
const _idTela = Math.random().toString(36).slice(2);   // para a tela não reagir ao próprio aviso
const _canalDados = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('gs-dados') : null;
function avisarMudanca(...tabelas) {
  const msg = { tipo: 'dados', tabelas, quando: Date.now(), de: _idTela };
  const raiz = casca();
  const frames = [raiz, ...Array.from({ length: raiz.frames.length }, (_, i) => raiz.frames[i])];
  frames.forEach(f => { try { f.postMessage(msg, location.origin); } catch {} });
  try { _canalDados?.postMessage(msg); } catch {}
}
// Redesenha a tela quando algum dado que ela usa mudar. Espera terminar a digitação e fechar a janela aberta.
function vigiarDados(tabelas, redesenhar) {
  // Unidades e empresas aparecem em quase toda tela (nomes, filtros): toda tela vigia também 'unidades'
  tabelas = [...new Set([...tabelas, 'unidades'])];
  let pendente = false;
  const ocupado = () => !!document.querySelector('.veu') ||
    (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'search' && !document.activeElement.closest('.filtros'));
  const aplicar = () => { if (!pendente || ocupado()) return; pendente = false; redesenhar(); seloAtualizado(); };
  const ouvir = d => { if (d?.tipo === 'dados' && d.de !== _idTela && d.tabelas.some(t => tabelas.includes(t))) { pendente = true; aplicar(); } };
  window.addEventListener('message', e => { if (e.origin === location.origin) ouvir(e.data); });
  _canalDados?.addEventListener('message', e => ouvir(e.data));
  // Mesma dinâmica da Drogarema: se a pessoa estava digitando ou com uma janela aberta, atualiza assim que ela
  // sai do campo ou fecha a janela (sem esperar), e confere de novo a cada 300 ms como reserva.
  document.addEventListener('focusout', () => { if (pendente) setTimeout(aplicar, 50); });
  document.addEventListener('click', () => { if (pendente) setTimeout(aplicar, 80); }, true);
  document.addEventListener('keyup', e => { if (pendente && e.key === 'Escape') setTimeout(aplicar, 80); });
  setInterval(aplicar, 300);
  document.addEventListener('visibilitychange', aplicar);
}
function seloAtualizado() {
  let el = document.getElementById('seloAtualizado');
  if (!el) { el = document.createElement('div'); el.id = 'seloAtualizado'; el.className = 'selo-atualizado'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = '↻ atualizado automaticamente às ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  el.classList.remove('oculto'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('oculto'), 6000);
}
// Confere, na hora de confirmar, se o dado ainda é o mesmo que a pessoa viu. Retorna a mensagem de bloqueio ou ''.
function mudouDesde(foto, agora, campos, rotulo = 'Os dados') {
  const dif = campos.filter(c => JSON.stringify(foto[c]) !== JSON.stringify(agora?.[c]));
  return !agora ? `${rotulo} não existe mais (foi apagado em outra tela). Nada foi feito.`
    : dif.length ? `${rotulo} mudou enquanto esta janela estava aberta. Nada foi feito: feche, confira o valor novo e confirme de novo.` : '';
}
