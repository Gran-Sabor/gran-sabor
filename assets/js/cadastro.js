/* =====================================================================
   Gran Sabor · cadastro.js — motor das telas de cadastro
   Cada tela só descreve colunas, campos e regras; a lista, os filtros
   (empresa · unidade · busca), os indicadores, a exportação e o
   formulário em popup saem daqui. Sem cfg.salvar trabalha com DADOS DE
   EXEMPLO em memória (nada é gravado); com cfg.salvar (telas ligadas ao
   banco) grava pelo salvar e a lista vem da casca, ao vivo. Com
   cfg.espelhado (fornecedores, clientes, centros) a lista é espelho de
   uma tabela (espelho-banco.js na casca): a tela mexe na lista, avisa, e a
   casca grava no banco com conferência.
   ===================================================================== */
function montarCadastro(cfg) {
  const noBanco = !!cfg.salvar || (!!cfg.espelhado && typeof TELAS_NO_BANCO !== 'undefined' && TELAS_NO_BANCO);
  // A lista é a mesma de todas as abas (dadoComum): nada de cópia própria que fica velha
  let lista = cfg.dados;
  let filtro;
  document.body.innerHTML = `<div class="tela">
    <div class="tela-cab"><h1>${esc(cfg.titulo)}</h1>${cfg.sub ? `<span class="sub">${esc(cfg.sub)}</span>` : ''}
      <div class="dir">${noBanco ? '' : '<span class="etiqueta exemplo" title="Dados fictícios: nada é gravado">exemplo</span>'}
        <button type="button" class="btn" id="btnExportar" title="Baixar a lista filtrada em planilha">Exportar</button>
        <button type="button" class="btn btn-pri" id="btnNovo">+ ${esc(cfg.novoRotulo || 'Novo')}</button></div></div>
    <div id="filtros"></div><div id="avisoCadastro">${cfg.aviso || ''}</div>
    ${cfg.abas ? `<div class="abas-tela" id="abas">${cfg.abas.map((a, i) => `<button type="button" data-aba="${i}"${i ? '' : ' class="ativa"'}>${esc(a.nome)}</button>`).join('')}</div>` : ''}
    <section class="kpis" id="kpis"></section>
    <section class="cartao"><div class="cartao-cab"><h2 id="tituloLista">${esc(cfg.tituloLista || 'Lista')}</h2><span class="dir sub" id="contagem"></span></div>
      <div class="rolagem"><table class="tabela clicavel" id="tab"></table></div></section></div>`;
  let aba = 0;
  filtro = barraFiltros($('filtros'), { aoMudar: desenhar, unidade: cfg.porUnidade !== false, empresa: !!cfg.escopo, placeholder: cfg.buscaDica || 'Buscar… (atalho: /)' });

  const visiveis = () => lista.filter(l =>
    (!cfg.abas || cfg.abas[aba].filtro(l)) &&
    noFiltro(filtro, cfg.escopo ? cfg.escopo(l) : {}) &&
    casaBusca(cfg.colunas.map(c => c.busca ? c.busca(l) : c.fmt ? strip(c.fmt(l[c.campo], l)) : l[c.campo]).join(' ') + ' ' + (cfg.buscaExtra ? cfg.buscaExtra(l) : ''), filtro.busca));
  const strip = h => String(h ?? '').replace(/<[^>]*>/g, ' ');

  function desenhar() {
    const v = visiveis();
    if (cfg.ordenar) v.sort(cfg.ordenar);
    $('kpis').innerHTML = (cfg.kpis ? cfg.kpis(v, lista, filtro) : []).map(([t, val, c]) =>
      `<div class="kpi"><div class="kpi-tit">${t}</div><div class="kpi-valor">${val}</div><div class="kpi-ctx">${c || ''}</div></div>`).join('');
    $('kpis').classList.toggle('oculto', !cfg.kpis);
    $('contagem').textContent = `${v.length} de ${lista.length}`;
    const cab = `<thead><tr>${cfg.colunas.map(c => `<th${c.num ? ' class="num"' : ''}>${esc(c.titulo)}</th>`).join('')}</tr></thead>`;
    const linha = l => `<tr data-id="${esc(l.id)}" tabindex="0"${l.ativo === false ? ' class="inativa"' : ''}>${cfg.colunas.map(c =>
      `<td${c.num ? ' class="num"' : ''}>${c.fmt ? c.fmt(l[c.campo], l) : (esc(l[c.campo]) || '<span class="sub">—</span>')}</td>`).join('')}</tr>`;
    let corpo = '';
    if (cfg.agrupar) {
      const grupos = {};
      v.forEach(l => (grupos[cfg.agrupar(l)] ||= []).push(l));
      corpo = Object.entries(grupos).map(([g, ls]) => `<tr class="grupo"><td colspan="${cfg.colunas.length}">${esc(g)} <span class="sub">${ls.length}</span></td></tr>${ls.map(linha).join('')}`).join('');
    } else corpo = v.map(linha).join('');
    $('tab').innerHTML = cab + `<tbody>${corpo || `<tr><td colspan="${cfg.colunas.length}" class="vazio">Nada encontrado com esses filtros.</td></tr>`}</tbody>`;
  }

  /* ---------- Formulário ---------- */
  function abrirForm(item) {
    const novo = !item;
    item = item || (cfg.novo ? cfg.novo(filtro) : { ativo: true });
    const foto = JSON.parse(JSON.stringify(item));
    const secoes = [...new Set(cfg.campos.map(c => c.secao || ''))];
    // Valores que moram em outra tabela mas se editam aqui (ex.: jornada do colaborador): só para mostrar no formulário
    const vals = cfg.extraItem ? { ...item, ...cfg.extraItem(item) } : item;
    const campo = c => {
      const v = vals[c.campo];
      const attrs = `name="${c.campo}" class="campo"${c.max ? ` maxlength="${c.max}"` : ''}${c.dica ? ` placeholder="${esc(c.dica)}"` : ''}${c.somenteLeitura && (!novo || c.somenteLeitura === 'sempre') ? ' readonly' : ''}`;
      let el;
      if (c.tipo === 'check') return `<label class="${c.larg || 'c3'} marcar"><input type="checkbox" name="${c.campo}"${v ? ' checked' : ''}> ${esc(c.titulo)}</label>`;
      if (c.tipo === 'select') { const ops = typeof c.opcoes === 'function' ? c.opcoes(item) : c.opcoes;
        el = `<select ${attrs}>${c.vazio ? `<option value="">${esc(c.vazio)}</option>` : ''}${ops.map(([k, n]) => `<option value="${esc(k)}"${String(v ?? '') === String(k) ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`; }
      else if (c.tipo === 'multi') { const ops = typeof c.opcoes === 'function' ? c.opcoes(item) : c.opcoes;
        el = `<span class="multi" data-multi="${c.campo}">${ops.map(([k, n]) => `<label><input type="checkbox" value="${esc(k)}"${(v || []).includes(k) ? ' checked' : ''}> ${esc(n)}</label>`).join('')}</span>`; }
      else if (c.tipo === 'texto-longo') el = `<textarea ${attrs} rows="2">${esc(v)}</textarea>`;
      else if (c.tipo === 'data') el = `<input ${attrs} type="date" value="${esc(v ?? '')}">`;
      else if (c.tipo === 'hora') el = `<input ${attrs} type="time" value="${esc(v ? String(v).slice(0, 5) : '')}">`;
      else el = `<input ${attrs} ${c.tipo === 'numero' || c.tipo === 'dinheiro' ? 'inputmode="decimal"' : ''} value="${esc(c.tipo === 'dinheiro' && v != null ? numero(v, 2) : c.tipo === 'doc' ? fmtDoc(v) : v ?? '')}">`;
      return `<label class="${c.larg || 'c4'}">${esc(c.titulo)}${c.obrig ? ' *' : ''}${el}</label>`;
    };
    const v = document.createElement('div');
    v.className = 'veu';
    v.innerHTML = `<form class="janela larga" role="dialog" aria-modal="true" novalidate>
      <div class="janela-cab"><h2>${novo ? esc(cfg.novoRotulo || 'Novo') : esc(cfg.tituloItem ? cfg.tituloItem(item) : item.nome)}</h2>
        <button type="button" class="btn btn-ico" data-fechar aria-label="Fechar">${icone('fechar')}</button></div>
      <div class="form">${secoes.map(s => `<fieldset>${s ? `<legend>${esc(s)}</legend>` : ''}<div class="form-grade">${cfg.campos.filter(c => (c.secao || '') === s).map(campo).join('')}</div></fieldset>`).join('')}
        ${cfg.rodapeForm ? `<div class="form-nota">${cfg.rodapeForm(item)}</div>` : ''}${cfg.extraForm ? `<div id="extraForm">${cfg.extraForm(item)}</div>` : ''}
        <div class="login-msg" id="fMsg" role="alert"></div></div>
      <div class="janela-rodape"><span class="sub">${noBanco ? 'Grava no banco' : 'Exemplo: as alterações somem ao recarregar'}</span>
        ${!novo && cfg.tabela && item.id && podeVerAuditoria() ? '<button type="button" class="btn" data-historico>Histórico</button>' : ''}
        <button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn btn-pri">Salvar</button></div></form>`;
    const f = v.querySelector('form');
    f.querySelector('[data-historico]')?.addEventListener('click', () => verHistorico(cfg.tabela, item.id, cfg.tituloItem ? cfg.tituloItem(item) : item.nome));
    const fim = () => { v.remove(); document.removeEventListener('keydown', tecla); };
    const tecla = e => { if (e.key === 'Escape') fim(); };
    v.onclick = e => { if (e.target === v || e.target.closest('[data-fechar]')) fim(); };
    f.onsubmit = async e => {
      e.preventDefault();
      const btn = f.querySelector('.btn-pri'); if (btn.disabled) return;
      const d = {};
      cfg.campos.forEach(c => {
        if (c.tipo === 'multi') { d[c.campo] = [...f.querySelectorAll(`[data-multi="${c.campo}"] input:checked`)].map(i => i.value); return; }
        const el = f.elements[c.campo]; if (!el) return;
        if (c.tipo === 'check') d[c.campo] = el.checked;
        else if (c.tipo === 'numero' || c.tipo === 'dinheiro') d[c.campo] = el.value.trim() === '' ? null : Number(el.value.replace(/\./g, '').replace(',', '.'));
        else if (c.tipo === 'data') d[c.campo] = el.value || null;
        else if (c.tipo === 'hora') d[c.campo] = el.value || null;
        else if (c.tipo === 'doc') d[c.campo] = el.value.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
        else d[c.campo] = el.value.trim();
      });
      const faltou = cfg.campos.find(c => c.obrig && (d[c.campo] == null || d[c.campo] === '' || (Array.isArray(d[c.campo]) && !d[c.campo].length)));
      const erro = faltou ? `Preencha: ${faltou.titulo}.` : cfg.validar ? cfg.validar(d, item, lista) : '';
      // Alguém mudou este cadastro em outra aba enquanto o formulário estava aberto? Não sobrescreve.
      const mudou = !novo && mudouDesde(foto, lista.find(x => x.id === item.id), Object.keys(foto), 'Este cadastro');
      if (erro || mudou) { f.querySelector('#fMsg').textContent = erro || mudou; return; }
      if (cfg.salvar) {
        // Banco: o salvar grava (conferindo se ninguém mudou o cadastro) e a casca relê a lista para todas as abas
        btn.disabled = true;
        let falha; try { falha = await cfg.salvar(d, novo ? null : item); } catch (x) { falha = 'Não foi possível gravar: ' + (x?.message || x); }
        btn.disabled = false;
        if (falha) { f.querySelector('#fMsg').textContent = falha; desenhar(); return; }
        fim(); desenhar(); return;
      }
      const novoId = novo ? (cfg.gerarId ? cfg.gerarId(d) : 'n' + Date.now()) : item.id;
      if (novo) lista.unshift({ ...d, id: novoId });
      else Object.assign(lista.find(x => x.id === item.id), d);
      if (cfg.depoisSalvar) { const e = await cfg.depoisSalvar(d, novoId, novo ? null : item); if (e) { f.querySelector('#fMsg').textContent = e; desenhar(); return; } }
      fim(); desenhar(); if (cfg.tabela) avisarMudanca(cfg.tabela);
    };
    document.addEventListener('keydown', tecla);
    document.body.appendChild(v);
    if (cfg.depoisForm) cfg.depoisForm(v, item);
    f.querySelector('input:not([readonly]),select')?.focus();
  }

  // Outra aba mudou estes dados (ou algo de que eles dependem): redesenha sozinho
  if (cfg.tabela) vigiarDados([cfg.tabela, ...(cfg.depende || [])], desenhar);
  $('btnNovo').onclick = () => abrirForm();
  $('btnExportar').onclick = () => exportarCSV(cfg.arquivoCSV || cfg.titulo, cfg.colunas.map(c => c.titulo),
    visiveis().map(l => cfg.colunas.map(c => c.csv ? c.csv(l) : strip(c.fmt ? c.fmt(l[c.campo], l) : l[c.campo]).replace(/\s+/g, ' ').trim())));
  $('tab').addEventListener('click', e => { const tr = e.target.closest('tr[data-id]'); if (tr) abrirForm(lista.find(l => String(l.id) === tr.dataset.id)); });
  $('tab').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.closest('tr[data-id]')?.click(); });
  $('abas')?.addEventListener('click', e => { const b = e.target.closest('[data-aba]'); if (!b) return;
    aba = +b.dataset.aba; $('abas').querySelectorAll('button').forEach(x => x.classList.toggle('ativa', x === b)); desenhar(); });
  desenhar();
}

// Etiquetas e formatos usados por várias telas
const sim = v => v ? '<span class="etiqueta completa">sim</span>' : '<span class="sub">—</span>';
const etqEmpresas = ids => !ids || !ids.length || ids.length === EMPRESAS.length ? '<span class="etiqueta">todas</span>'
  : ids.map(id => `<span class="etiqueta emp" style="--c:${(EMPRESAS.find(e => e.id === id) || {}).cor}">${esc(nomeEmpresa(id))}</span>`).join(' ');
const etqEmpresa = id => id ? `<span class="etiqueta emp" style="--c:${(EMPRESAS.find(e => e.id === id) || {}).cor}">${esc(nomeEmpresa(id))}</span>` : '<span class="etiqueta">todas</span>';

/* ---------- Popup genérico para telas próprias (pagar, receber, XML…) ---------- */
// aoSalvar(form) devolve texto de erro ou nada; depois(veu) roda após abrir
function janela(titulo, corpo, botao, aoSalvar, depois) {
  const v = document.createElement('div'); v.className = 'veu';
  v.innerHTML = `<form class="janela larga" role="dialog" aria-modal="true" novalidate><div class="janela-cab"><h2>${esc(titulo)}</h2>
    <button type="button" class="btn btn-ico" data-fechar aria-label="Fechar">${icone('fechar')}</button></div>
    <div class="form">${corpo}<div class="login-msg" id="fMsg" role="alert"></div></div>
    <div class="janela-rodape"><span class="sub">${esc(janela.nota)}</span><button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn btn-pri">${esc(botao)}</button></div></form>`;
  const fim = () => { v.remove(); document.removeEventListener('keydown', tecla); };
  const tecla = e => { if (e.key === 'Escape') fim(); };
  v.onclick = e => { if (e.target === v || e.target.closest('[data-fechar]')) fim(); };
  // aoSalvar devolve o texto do erro (ou nada); pode ser assíncrona (gravar no banco)
  v.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const b = v.querySelector('.btn-pri'); if (b.disabled) return; b.disabled = true;
    let erro; try { erro = await aoSalvar(e.target); } catch (x) { erro = 'Não foi possível gravar: ' + (x?.message || x) + '. Nada foi alterado; tente de novo.'; }
    b.disabled = false; if (erro) v.querySelector('#fMsg').textContent = erro; else fim(); };
  document.addEventListener('keydown', tecla); document.body.appendChild(v);
  if (depois) depois(v);
  v.querySelector('input:not([readonly]),select')?.focus();
  return v;
}

janela.nota = 'Exemplo: nada é gravado';

/* ---------- Auditoria (grupo 8): quem alterou o quê ----------
   O banco grava tudo (tabela auditoria, gatilho em todas as tabelas). Só quem tem a marca acesso_rescisao
   (Alexandre e Fernanda) enxerga. A tela Configurações › Auditoria e o botão "Histórico" usam estas funções. */
const podeVerAuditoria = () => { try { return typeof db !== 'undefined' && !!db && window.parent.ACESSO_RESCISAO === true; } catch { return false; } };
const AUD_ACOES = { incluiu: 'incluiu', alterou: 'alterou', cancelou: 'cancelou', pagou: 'pagou', recebeu: 'recebeu', estornou: 'estornou', inativou: 'inativou', reativou: 'reativou' };
const AUD_TABELAS = { contas_pagar: 'Contas a pagar', contas_receber: 'Contas a receber', extrato_lancamentos: 'Extrato bancário', estornos_baixa: 'Estornos',
  categorias_financeiras: 'Categorias financeiras', grupos_financeiros: 'Grupos financeiros', contas_bancarias: 'Contas bancárias', unidades: 'Empresas e unidades',
  produtos: 'Produtos (cardápio)', produto_precos: 'Preços por loja', categorias_produto: 'Categorias de produto', insumos: 'Insumos', insumo_codigos: 'Códigos de fornecedor',
  colaboradores: 'Colaboradores', escala_dias: 'Escala (dias)', escala_padrao: 'Escala (folga padrão)', escala_turnos: 'Turnos', escala_funcionamento: 'Funcionamento',
  feriados: 'Feriados', freelancers: 'Freelancers', freela_diarias: 'Diárias de freelancer', ferias: 'Férias', contratos_experiencia: 'Contratos de experiência',
  rescisoes: 'Rescisões', eventos_folha: 'Eventos da folha', holerites_contador: 'Holerites do contador', lancamentos: 'Lançamentos da folha', adiantamentos: 'Adiantamentos',
  fechamentos_folha: 'Fechamentos da folha', autorizacoes_consumo: 'Autorizações de consumo', caixas: 'Caixas (PDV)', vendas: 'Vendas (PDV)', comandas: 'Comandas',
  fornecedores: 'Fornecedores', clientes_pj: 'Clientes PJ', centros: 'Centros de custo', consumos_pj: 'Consumo dos convênios', fechamentos_pj: 'Fechamentos PJ',
  receber_outros: 'Cartões e repasses', notas_entrada: 'Notas de entrada', nota_itens: 'Itens das notas', notas_entrada_xml: 'XML das notas', notas_entrada_foto: 'Fotos dos recibos', compra_itens: 'Itens de compra',
  transferencias: 'Transferências', estoque: 'Estoque', estoque_movimentos: 'Movimentos de estoque', inventarios: 'Inventários', fichas: 'Fichas técnicas', pagamentos_13: '13º salário', vt_mes: 'Vale-transporte',
  taxas_contrato: 'Taxas de cartão', extrato_cartoes: 'Extrato de cartões', regra_consumo: 'Regra do consumo', produto_composicao: 'Composição do produto',
  usuarios: 'Usuários', perfis: 'Perfis de acesso', parametros: 'Parâmetros', fechamentos_mes: 'Fechamento do mês' };
const audTabela = t => AUD_TABELAS[t] || t;
// Valor de/para legível: data dd/mm/aaaa, número 1.234,56, sim/não, vazio = —
const AUD_DINHEIRO = /^(valor|salario|preco|desconto|juros|liquido|total|custo|custo_medio|vt|quebra_caixa|saldo_inicial|valor_pago|teto)$/;
function audValor(v, k = '') {
  if (v == null || v === '') return '—';
  if (AUD_DINHEIRO.test(k) && !isNaN(Number(v))) return numero(Number(v), 2);
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  if (typeof v === 'number') return numero(v, Number.isInteger(v) ? 0 : 2);
  if (typeof v === 'object') return JSON.stringify(v).slice(0, 80);
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.split('-').reverse().join('/');
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  if (/^-?\d+(\.\d+)?$/.test(s) && s.length < 13) return numero(Number(s), s.includes('.') ? 2 : 0);
  return s.length > 80 ? s.slice(0, 80) + '…' : s;
}
const audCampo = k => ({ valor: 'Valor', vencimento: 'Vencimento', pago_em: 'Pago em', recebido_em: 'Recebido em', salario: 'Salário', situacao: 'Situação', nome: 'Nome',
  categoria_id: 'Categoria', unidade_id: 'Unidade', cancelado_em: 'Cancelado em', motivo_cancelamento: 'Motivo', obs: 'Observação', ativo: 'Ativo', preco: 'Preço',
  documento: 'Documento', favorecido: 'Favorecido', conta_bancaria_id: 'Conta bancária', desconto: 'Desconto', comp: 'Competência', colab: 'Colaborador', evento: 'Evento', qtd: 'Quantidade' }[k] || k.replace(/_/g, ' '));
const audMudancas = r => r.mudancas ? Object.entries(r.mudancas).map(([k, [de, para]]) => r.acao === 'incluiu' ? `${audCampo(k)}: ${audValor(para, k)}` : `${audCampo(k)}: ${audValor(de, k)} → ${audValor(para, k)}`).join(' · ') : '';
const audHora = s => new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
// Histórico de UM registro (botão "Histórico" dentro do cadastro, da conta, do colaborador...)
async function verHistorico(tabela, registro, titulo) {
  if (!podeVerAuditoria()) return;
  const { data, error } = await db.from('auditoria').select('*').eq('tabela', tabela).eq('registro', String(registro)).order('em', { ascending: false }).limit(300);
  janela(`Histórico · ${titulo || audTabela(tabela)}`, error ? `<div class="aviso perigo">Não foi possível ler o histórico: ${esc(error.message)}</div>`
    : `<div class="rolagem" style="max-height:60vh"><table class="tabela"><thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>O que mudou</th></tr></thead><tbody>
      ${data.map(r => `<tr><td>${audHora(r.em)}</td><td>${esc(r.usuario_nome || '—')}</td><td><span class="etiqueta">${esc(AUD_ACOES[r.acao] || r.acao)}</span></td><td>${esc(audMudancas(r))}</td></tr>`).join('')
        || '<tr><td colspan="4" class="vazio">Nenhuma alteração registrada (a auditoria vale a partir de 01/12/2026).</td></tr>'}</tbody></table></div>`, 'Fechar', () => '');
}   // telas ligadas ao banco trocam o aviso do rodapé

/* ---------- Categorias de produto em dois níveis (grupo principal › subgrupo) ----------
   Um lugar só para o nome completo e para a lista de escolha (cardápio e insumos).
   Grupo principal que tem subgrupos não é escolhido direto: escolhe-se o subgrupo. */
const catProdPai = (c, cats) => c && c.pai_id ? cats.find(x => x.id === c.pai_id) : null;
const nomeCategoriaProduto = (c, cats) => { const p = catProdPai(c, cats); return c ? (p ? `${p.nome} › ${c.nome}` : c.nome) : ''; };
const grupoPrincipalProduto = (c, cats) => catProdPai(c, cats) || c;
function opcoesCategoriaProduto(cats, usoFora, atualId) {
  // só conta subgrupo que serve para este lado (venda ou compra)
  const temFilhos = new Set(cats.filter(c => c.pai_id && c.ativo && c.uso !== usoFora).map(c => c.pai_id));
  return cats.filter(c => c.id === atualId || (c.ativo && c.uso !== usoFora && !temFilhos.has(c.id)))
    .map(c => [c.id, nomeCategoriaProduto(c, cats)]).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
}
