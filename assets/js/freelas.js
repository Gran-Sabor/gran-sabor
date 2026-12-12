/* =====================================================================
   Gran Sabor · freelas.js — FREELANCERS NUM LUGAR SÓ
   Contratação (ficha e documentos), controle de habitualidade (risco de
   vínculo de emprego), avaliação, custo por empresa/unidade/motivo e
   pagamento (diárias → contas a pagar). A tela Freelancers, a Escala e
   quem calcula custo de pessoal usam estas mesmas funções.
   Dados: tabelas freelancers e freela_diarias pela escala.js (ESC), ao vivo.
   Regras de EXEMPLO (confirmar com o contador): ver FL.REGRA.
   ===================================================================== */
const FL = (() => {
  /* Habitualidade: diarista chamado com frequência pode virar vínculo de emprego (CLT art. 3º).
     Regra de exemplo: atenção a partir de 3 diárias numa mesma semana (seg a dom)
     ou de 9 diárias em 30 dias; risco alto a partir de 4 na semana ou 13 em 30 dias. */
  const REGRA = { semanaAtencao: 3, semanaAlto: 4, trintaAtencao: 9, trintaAlto: 13 };

  const vale = x => ESC.valeDiaria(x);
  const unidade = x => ESC.unCod(x.unidade_id);
  const empresa = x => UNIDADE_EMPRESA[unidade(x)];
  const doFreela = id => ESC.diarias().filter(x => x.freelancer_id === id && vale(x));
  const segunda = iso => ESC.somaDias(iso, -((ESC.dow(iso) + 6) % 7));

  /* ---------- Habitualidade ---------- */
  // Situação do freelancer em torno de uma data (padrão: hoje), contando uma diária a mais se "extra" vier.
  function habitualidade(id, ref = hojeISO(), extra = null) {
    const ds = doFreela(id).map(x => x.data);
    if (extra && !ds.includes(extra)) ds.push(extra);
    const ini = ESC.somaDias(ref, -29), fim = ESC.somaDias(ref, 29);
    const trinta = ds.filter(d => d >= ini && d <= ref).length;
    // maior semana em volta da data (4 semanas antes e depois): a diária marcada para a frente também conta
    const porSemana = {}; ds.filter(d => d >= ini && d <= fim).forEach(d => { const s = segunda(d); porSemana[s] = (porSemana[s] || 0) + 1; });
    const sem = Object.entries(porSemana).sort((a, b) => b[1] - a[1])[0] || ['', 0];
    const nivel = sem[1] >= REGRA.semanaAlto || trinta >= REGRA.trintaAlto ? 'alto'
      : sem[1] >= REGRA.semanaAtencao || trinta >= REGRA.trintaAtencao ? 'atencao' : '';
    const partes = [];
    if (sem[1] >= REGRA.semanaAtencao) partes.push(`${sem[1]} diárias na semana de ${ESC.dm(sem[0])}`);
    if (trinta >= REGRA.trintaAtencao) partes.push(`${trinta} diárias em 30 dias`);
    return { nivel, semana: sem[1], semanaDe: sem[0], trinta, texto: partes.join(' e ') };
  }
  const etqHabitual = h => h.nivel === 'alto' ? `<span class="etiqueta perigo" title="${esc(h.texto)}">risco de vínculo</span>`
    : h.nivel === 'atencao' ? `<span class="etiqueta pendente" title="${esc(h.texto)}">atenção: frequência</span>` : '';
  // Texto do aviso ao marcar mais uma diária (vazio = tudo bem)
  function avisoHabitual(id, data) {
    if (!id || !data) return '';
    const antes = habitualidade(id, data), depois = habitualidade(id, data, data);
    if (!depois.nivel || depois.nivel === antes.nivel && depois.semana === antes.semana && depois.trinta === antes.trinta) return '';
    return `${ESC.freelancer(id).nome}: ${depois.texto}. ${depois.nivel === 'alto' ? 'Risco alto de vínculo de emprego' : 'Frequência alta'}: chamar com frequência pode caracterizar vínculo (regra de exemplo, confirmar com o contador). Considere outro freelancer ou contratar.`;
  }

  /* ---------- Ficha de contratação ---------- */
  function pendencias(f) {
    const p = [];
    if (!f.cpf) p.push('CPF');
    if (!f.doc_identidade) p.push('documento com foto');
    if (!f.doc_endereco) p.push('comprovante de endereço');
    if (!f.termo_assinado_em) p.push('termo assinado');
    if (!f.pix) p.push('Pix');
    if (!f.telefone) p.push('telefone');
    return p;
  }
  const situacao = f => f.bloqueado ? 'bloqueado' : f.ativo ? 'ativo' : 'inativo';
  const podeChamar = f => !!f && f.ativo && !f.bloqueado;
  function avaliacao(id) {
    const ns = doFreela(id).map(x => Number(x.avaliacao)).filter(n => n >= 1);
    return ns.length ? { media: ns.reduce((a, n) => a + n, 0) / ns.length, n: ns.length } : null;
  }
  const estrelas = n => n ? '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n)) : '';

  /* ---------- Custo (diárias que valem; pago ou não) ---------- */
  // filtro: { de, ate, empresa, unidade } (mesmos campos da barra de filtros)
  function custo(f = {}) {
    const de = f.de || '0000', ate = f.ate || '9999';
    return ESC.diarias().filter(x => vale(x) && x.data >= de && x.data <= ate)
      .map(x => ({ x, un: unidade(x), empresa: empresa(x), valor: Number(x.valor || 0), conta: contaDe(x) }))
      .filter(i => noFiltro(f, { empresa: i.empresa, unidade: i.un }));
  }
  const soma = l => l.reduce((a, i) => a + (i.valor ?? Number(i.x?.valor || 0)), 0);

  /* ---------- Pagamento ---------- */
  // Conta a pagar ligada à diária; "diarias" = quantas diárias e quanto somam nessa mesma conta
  function contaDe(x) {
    const c = ESC.contaDe(x); if (!c) return null;
    const juntas = ESC.diarias().filter(y => y.conta_pagar_id === x.conta_pagar_id);
    return { ...c, diarias: juntas.length, somaDiarias: juntas.reduce((a, y) => a + Number(y.valor || 0), 0) };
  }
  // Categoria financeira OBRIGATÓRIA: 4.09 Freelancers (ou a que tiver "freela"/"diarista" no nome)
  const categoria = () => {
    if (!ESC.REAL) return { id: '4.09', codigo: '4.09' };
    const cats = casca().dadosBanco.lista('categorias_financeiras').filter(c => c.tipo === 'despesa' && c.ativo);
    return cats.find(c => c.codigo === '4.09' && /freela/i.test(c.nome)) || cats.find(c => /freela|diarist/i.test(c.nome)) || null;
  };
  // fotos: diárias como a tela mostrou. juntar = uma conta por freelancer, unidade, forma e previsão. Devolve '' ou os erros.
  // Vencimento = previsão de pagamento dada na confirmação (Alexandre, 12/12/2026); 'vencimento' só vale para diária antiga sem previsão.
  async function gerarPagamentos(fotos, vencimento, juntar) {
    const grupos = {};
    fotos.forEach(x => { const k = juntar ? [x.freelancer_id, x.unidade_id, x.forma_pagamento || '', x.previsao_pagamento || ''].join('|') : x.id; (grupos[k] = grupos[k] || []).push(x); });
    const erros = [];
    for (const l of Object.values(grupos)) {
      const venc = l[0].previsao_pagamento || vencimento;
      const nome = ESC.freelancer(l[0].freelancer_id).nome, e = venc ? await gerarUma(l, venc) : 'sem previsão de pagamento: informe o vencimento.';
      if (e) erros.push(`${nome} (${l.map(x => ESC.dm(x.data)).join(', ')}): ${e}`);
    }
    ESC.aoGravar?.();
    return erros.join(' · ');
  }
  async function gerarUma(l, vencimento) {
    // confere na hora de confirmar: a diária ainda é a mesma que a pessoa viu?
    for (const foto of l) {
      const atual = ESC.diarias().find(y => y.id === foto.id);
      const m = mudouDesde(foto, atual, ['valor', 'situacao', 'conta_pagar_id', 'data', 'freelancer_id', 'unidade_id', 'atualizado_em'], 'A diária');
      if (m) return m;
      if (atual.situacao !== 'trabalhou') return 'só gera pagamento de diária marcada como "Trabalhou".';
      if (!(Number(atual.valor) > 0)) return 'informe o valor da diária antes de gerar o pagamento.';
      if (!FORMAS[atual.forma_pagamento]) return 'a solicitação não tem forma de pagamento (banco ou dinheiro): edite a diária e escolha.';
    }
    // cadastro feito na loja (só nome e Pix) precisa ser completado pelo financeiro antes de pagar
    const fl0 = ESC.freelancers().find(y => y.id === l[0].freelancer_id) || {};
    if (fl0.cadastro_pendente) return 'cadastro pendente: complete o cadastro do freelancer (CPF e Pix) na aba Cadastro antes de pagar.';
    if (l[0].forma_pagamento === 'banco' && !String(fl0.pix || '').trim()) return 'pagamento pelo banco sem chave Pix no cadastro do freelancer.';
    const cat = categoria();
    if (!cat) return 'cadastre antes a categoria financeira 4.09 Freelancers (Cadastros › Categoria financeira): todo pagamento precisa de categoria.';
    if (ESC.REAL) {
      const { error } = await db.rpc('gerar_pagamento_freela', { p_diarias: l.map(x => x.id), p_fotos: l.map(x => x.atualizado_em), p_vencimento: vencimento, p_categoria: cat.id });
      await ESC.avisar('freela_diarias', 'contas_pagar');
      if (error) return /DIARIA_MUDOU/.test(error.message) ? 'a diária mudou em outra tela ou já tem pagamento. Nada foi gerado: confira o valor novo.' : error.message;
      return '';
    }
    // exemplo (sem banco): mesma regra, em memória
    const atuais = l.map(f => ESC.diarias().find(y => y.id === f.id)), x0 = atuais[0], fl = ESC.freelancer(x0.freelancer_id), un = unidade(x0);
    const datas = atuais.map(x => ESC.dm(x.data)).sort().join(', '), contaId = ESC.novoId(), total = atuais.reduce((a, x) => a + Number(x.valor), 0);
    CONTAS_PAGAR.push({ id: contaId, fornecedor: null, favorecido: 'Freelancer · ' + fl.nome, categoria: '4.09', unidade: un, empresa: UNIDADE_EMPRESA[un], centro: null,
      documento: (atuais.length > 1 ? atuais.length + ' diárias ' : 'Diária ') + datas, valor: total, vencimento, pagoEm: null, valorPago: null, forma: x0.forma_pagamento === 'dinheiro' ? 'Dinheiro' : 'Pix',
      obs: fl.nome + (fl.pix ? ' · Pix ' + fl.pix : '') + ' · ' + datas, origem: 'freela' });
    const agora = new Date().toISOString(); atuais.forEach(x => Object.assign(x, { conta_pagar_id: contaId, atualizado_em: agora }));
    avisarMudanca('freela_diarias', 'contas_pagar'); return '';
  }


  /* ---------- Pesquisa ao digitar (campoBusca): lista de freelancers para chamar ----------
     unidade (código) e dia da diária; atual = diária aberta (não conta como choque e mantém quem já estava nela).
     Quem já trabalhou nesta unidade vem primeiro (mais recente antes); bloqueado aparece com o motivo, sem poder escolher;
     etiqueta se já tem diária no dia e se a frequência está alta. Acha por nome, função, telefone ou CPF. */
  function itensBusca(un, dia, atual = {}) {
    const ds = ESC.diarias().filter(z => vale(z) && z.id !== atual.id);
    return ESC.freelancers().filter(y => y.ativo || y.id === atual.freelancer_id).map(y => {
      const minhas = ds.filter(z => z.freelancer_id === y.id), u = minhas.slice().sort((a, b) => b.data.localeCompare(a.data))[0];
      const aqui = minhas.filter(z => unidade(z) === un).length, noDia = minhas.find(z => z.data === dia);
      const h = habitualidade(y.id, dia || hojeISO());
      return { id: y.id, nome: y.nome, ordem: [y.bloqueado ? 1 : 0, aqui ? 0 : 1, u ? u.data : ''],
        busca: [y.cpf, y.telefone, String(y.telefone || '').replace(/\D/g, '')].join(' '),
        sub: [y.funcao, y.diaria ? reais(y.diaria) : '', u ? `última ${ESC.dm(u.data)} ${nomeUnidade(unidade(u))}` : 'nunca chamado'].filter(Boolean).join(' · '),
        etq: (y.cadastro_pendente ? ' <span class="etiqueta pendente" title="Cadastro feito na loja: o financeiro completa">cadastro pendente</span>' : '')
          + (noDia ? ` <span class="etiqueta pendente" title="Já tem diária neste dia">já na ${esc(nomeUnidade(unidade(noDia)))} ${ESC.hm(noDia.entrada)}</span>` : '') + ' ' + etqHabitual(h),
        bloqueio: y.bloqueado && y.id !== atual.freelancer_id ? 'Bloqueado: ' + (y.motivo_bloqueio || 'não chamar') : '' };
    }).sort((a, b) => a.ordem[0] - b.ordem[0] || a.ordem[1] - b.ordem[1] || b.ordem[2].localeCompare(a.ordem[2]) || a.nome.localeCompare(b.nome))
      .concat(colabsComoFreela(dia));
  }
  /* Funcionário também faz freelance (pedido do Alexandre, 12/12/2026): todo colaborador ativo aparece na busca, depois dos
     freelancers, com id "col:<id>". Quem já tem cadastro de freelancer (mesmo CPF ou mesmo nome) não se repete.
     Ao salvar, virarFreelancer cria o cadastro de freelancer com nome, CPF e Pix do colaborador. */
  const docDe = v => String(v || '').replace(/\D/g, '');
  const freelaDoColab = c => ESC.freelancers().find(y => (docDe(c.cpf) && docDe(y.cpf) === docDe(c.cpf)) || normalizar(y.nome) === normalizar(c.nome));
  function colabsComoFreela(dia) {
    return COLABORADORES.filter(c => c.ativo && !freelaDoColab(c)).map(c => {
      const r = dia ? ESC.dia(c, dia) : null;
      return { id: 'col:' + c.id, nome: c.nome, colab: true, busca: [c.cpf, c.matricula].join(' '),
        sub: [CARGOS[c.cargo] || c.cargo, nomeUnidade(c.unidade), r && r.tipo === 'turno' ? 'trabalha ' + ESC.horario(r) + ' neste dia' : ''].filter(Boolean).join(' · '),
        etq: ' <span class="etiqueta">funcionário</span>' + (r && r.tipo === 'turno' ? ' <span class="etiqueta pendente" title="Está na escala neste dia">na escala</span>' : '') };
    }).sort((a, b) => a.nome.localeCompare(b.nome));
  }
  const ehColab = id => String(id || '').startsWith('col:');
  // Devolve { id } do freelancer (cria a partir do colaborador se precisar) ou { erro }
  async function virarFreelancer(id, extra = {}) {
    if (!ehColab(id)) return { id };
    const c = COLABORADORES.find(y => y.id === id.slice(4));
    if (!c) return { erro: 'Colaborador não encontrado (saiu do cadastro?).' };
    const ja = freelaDoColab(c); if (ja) return { id: ja.id };
    const novo = ESC.novoId();
    const erro = await ESC.salvar('freelancers', { id: novo, nome: c.nome, cpf: docDe(c.cpf).length === 11 ? docDe(c.cpf) : null, pix: c.pix || '',
      funcao: (extra.funcao || CARGOS[c.cargo] || c.cargo || '').slice(0, 40), diaria: extra.diaria || 0, ativo: true, cadastro_pendente: !(docDe(c.cpf).length === 11 && c.pix),
      obs: `Funcionário, matrícula ${c.matricula || '?'} (${nomeUnidade(c.unidade)})`.slice(0, 200) });
    return erro ? { erro } : { id: novo };
  }


  /* ---------- As três etapas (pedido do Alexandre, 12/12/2026) ----------
     1. Solicitação (loja): freelancer, unidade, dia, horário, valor e forma de pagamento → ESC.janelaDiaria
     2. Confirmação (loja): trabalhou ou não veio, data em que trabalhou e qualidade do serviço → janelaConfirmar
     3. Pagamento (financeiro): conta a pagar → gerarPagamentos */
  const FORMAS = { banco: 'Banco (Pix)', dinheiro: 'Dinheiro' };
  function janelaConfirmar(atual) {
    const foto = JSON.parse(JSON.stringify(atual)), f0 = ESC.freelancer(atual.freelancer_id);
    const v = janela(`Confirmar trabalho · ${f0.nome}`, `<p class="sub" style="margin:0 0 6px">Solicitado: ${dataBR(atual.data + 'T12:00')} · ${esc(nomeUnidade(unidade(atual)))} · ${ESC.hm(atual.entrada)}–${ESC.hm(atual.saida)} · ${reais(atual.valor)} · ${esc(FORMAS[atual.forma_pagamento] || 'forma não informada')}</p>
      <div class="opcoes-dia" role="radiogroup"><label><input type="radio" name="sit" value="trabalhou"${atual.situacao === 'trabalhou' ? ' checked' : ''}> Trabalhou</label><label><input type="radio" name="sit" value="nao_veio"${atual.situacao === 'nao_veio' ? ' checked' : ''}> Não veio</label></div>
      <div class="form-grade" style="margin-top:8px">
      <label class="c4" data-so-veio>Dia em que trabalhou *<input name="data" type="date" class="campo" value="${atual.data}" max="${hojeISO()}"></label>
      <label class="c4" data-so-veio>Previsão de pagamento *<input name="prev" type="date" class="campo" value="${atual.previsao_pagamento || ''}"></label>
      <label class="c4" data-so-veio>Chegou às<input name="entR" type="time" class="campo" value="${ESC.hm(atual.entrada_real || atual.entrada)}"></label>
      <label class="c4" data-so-veio>Saiu às<input name="saiR" type="time" class="campo" value="${ESC.hm(atual.saida_real || atual.saida)}"></label>
      <label class="c6" data-so-veio>Qualidade do serviço *<select name="nota" class="campo"><option value="">— escolha —</option>${[[5, 'Ótimo'], [4, 'Bom'], [3, 'Regular'], [2, 'Ruim'], [1, 'Péssimo']].map(([n, t]) => `<option value="${n}"${Number(atual.avaliacao) === n ? ' selected' : ''}>${'★'.repeat(n)} ${t}</option>`).join('')}</select></label>
      <label class="c6 marcar oculto" data-so-faltou><input type="checkbox" name="bloq"> Bloquear este freelancer (não chamar mais)</label>
      <label class="c12">Observação<input name="obs" class="campo" maxlength="200" value="${esc(atual.obs)}" placeholder="Ex.: chegou atrasado; muito bom no salão"></label></div>
      <div class="form-nota">Confirmado como "Trabalhou", a diária vai para o financeiro (aba Pagamento): a conta a pagar vence na previsão de pagamento.</div>`, 'Confirmar', async f => {
      const sit = f.querySelector('[name=sit]:checked')?.value;
      if (!sit) return 'Marque se trabalhou ou não veio.';
      const agora = ESC.diarias().find(y => y.id === atual.id);
      const m = mudouDesde(foto, agora, Object.keys(foto), 'A diária'); if (m) return m;
      if (agora.conta_pagar_id) return 'Esta diária já tem pagamento gerado: não muda mais.';
      const dados = { situacao: sit, obs: f.obs.value.trim(), confirmado_em: new Date().toISOString() };
      if (sit === 'trabalhou') {
        if (!f.data.value || f.data.value > hojeISO()) return 'Informe o dia em que trabalhou (hoje ou antes).';
        if (!f.nota.value) return 'Informe a qualidade do serviço.';
        if (!f.prev.value) return 'Informe a previsão de pagamento (vira o vencimento da conta a pagar).';
        if (f.prev.value < f.data.value) return 'A previsão de pagamento não pode ser antes do dia trabalhado.';
        Object.assign(dados, { previsao_pagamento: f.prev.value, data: f.data.value, entrada_real: f.entR.value || null, saida_real: f.saiR.value || null, avaliacao: Number(f.nota.value) });
      } else Object.assign(dados, { entrada_real: null, saida_real: null, avaliacao: null, previsao_pagamento: null });
      const e = await ESC.salvar('freela_diarias', dados, agora);
      if (e || sit !== 'nao_veio' || !f.bloq.checked) return e;
      const fl = ESC.freelancers().find(y => y.id === atual.freelancer_id);
      return ESC.salvar('freelancers', { bloqueado: true, motivo_bloqueio: ('Não veio em ' + ESC.dm(atual.data) + (f.obs.value.trim() ? ': ' + f.obs.value.trim() : '')).slice(0, 200) }, fl);
    });
    const f = v.querySelector('form');
    const ver = () => { const s = f.querySelector('[name=sit]:checked')?.value;
      v.querySelectorAll('[data-so-veio]').forEach(e => e.classList.toggle('oculto', s !== 'trabalhou'));
      v.querySelectorAll('[data-so-faltou]').forEach(e => e.classList.toggle('oculto', s !== 'nao_veio')); };
    f.addEventListener('change', ver); ver();
    return v;
  }

  /* Cadastro rápido da loja: só nome e Pix. Fica "cadastro pendente" até o financeiro completar (CPF, telefone, documentos). */
  function janelaCadastroRapido(depois) {
    return janela('Novo freelancer (cadastro rápido)', `<div class="form-grade">
      <label class="c7">Nome completo *<input name="nome" class="campo" maxlength="80" placeholder="Nome e sobrenome"></label>
      <label class="c5">Chave Pix para pagamento<input name="pix" class="campo" maxlength="80" placeholder="CPF, telefone, e-mail ou chave"></label></div>
      <div class="form-nota">O cadastro fica pendente até o financeiro completar CPF e documentos. Já dá para solicitar diária com ele.</div>`, 'Salvar', async f => {
      const nome = f.nome.value.trim().replace(/\s+/g, ' ');
      if (nome.length < 5 || !nome.includes(' ')) return 'Informe nome e sobrenome.';
      const igual = ESC.freelancers().find(y => normalizar(y.nome) === normalizar(nome));
      if (igual) return `Já existe freelancer com este nome${igual.cadastro_pendente ? ' (cadastro pendente)' : ''}.`;
      const id = ESC.novoId();
      const e = await ESC.salvar('freelancers', { id, nome, pix: f.pix.value.trim(), ativo: true, cadastro_pendente: true, diaria: 0 });
      if (!e) depois?.(id);
      return e;
    });
  }

  /* ---------- Cancelar a solicitação e voltar uma etapa (Alexandre, 12/12/2026) ----------
     Nada se exclui: cancelar grava cancelado_em + motivo (fica em Configurações › Cancelados).
     Voltar: confirmação → solicitação (apaga a confirmação e a nota); pagamento → confirmação (cancela a conta a pagar em aberto,
     com motivo, e solta todas as diárias juntas nela; paga não volta: estorne antes em Contas a pagar). */
  const podePagar = () => { try { return window.parent?.telaLiberada ? window.parent.telaLiberada('pagar') : true; } catch { return true; } };
  function etapaVoltar(x) {
    if (x.conta_pagar_id) { const c = ESC.contaDe(x); return c?.pago ? { erro: 'O pagamento já foi feito. Estorne antes em Contas a pagar.' }
      : !podePagar() ? { erro: 'Só o financeiro volta uma diária que já está em Contas a pagar.' } : { de: 'pagamento', para: 'confirmação', conta: c }; }
    if (['trabalhou', 'nao_veio'].includes(x.situacao)) return { de: 'confirmação', para: 'solicitação' };
    return { erro: 'A diária já está na solicitação (etapa 1).' };
  }
  function janelaVoltar(atual) {
    const foto = JSON.parse(JSON.stringify(atual)), e = etapaVoltar(atual), f0 = ESC.freelancer(atual.freelancer_id);
    if (e.erro) return janela('Voltar etapa', `<p>${esc(e.erro)}</p>`, 'Entendi', () => '');
    const juntas = atual.conta_pagar_id ? ESC.diarias().filter(y => y.conta_pagar_id === atual.conta_pagar_id) : [atual];
    return janela(`Voltar etapa · ${f0.nome}`, `<p>${dataBR(atual.data + 'T12:00')} · ${esc(nomeUnidade(unidade(atual)))} · ${reais(atual.valor)}: volta do <b>${e.de}</b> para a <b>${e.para}</b>.</p>
      ${e.de === 'pagamento' ? `<p>${e.conta ? `A conta a pagar de ${reais(e.conta.valor)} (vencimento ${ESC.dm(e.conta.vencimento)}) será CANCELADA` : 'A conta a pagar já não existe (cancelada)'}${juntas.length > 1 ? ` e as ${juntas.length} diárias juntas nela voltam também` : ''}. Depois, gere o pagamento de novo.</p>`
        : '<p>A confirmação (trabalhou, dia e qualidade) é apagada e a diária volta a esperar confirmação.</p>'}
      <div class="form-grade"><label class="c12">Motivo *<input name="motivo" class="campo" maxlength="200" placeholder="Ex.: forma de pagamento errada; confirmado por engano"></label></div>`, 'Voltar etapa', async f => {
      const motivo = f.motivo.value.trim(); if (motivo.length < 5) return 'Diga o motivo (fica no histórico).';
      const agora = ESC.diarias().find(y => y.id === atual.id);
      const m = mudouDesde(foto, agora, Object.keys(foto), 'A diária'); if (m) return m;
      if (e.de === 'confirmação') return ESC.salvar('freela_diarias', { situacao: 'combinada', confirmado_em: null, avaliacao: null, entrada_real: null, saida_real: null, previsao_pagamento: null,
        obs: ('Voltou para solicitação: ' + motivo + (agora.obs ? ' · ' + agora.obs : '')).slice(0, 200) }, agora);
      if (ESC.REAL) {
        const { error } = await db.rpc('voltar_pagamento_freela', { p_diaria: agora.id, p_foto: agora.atualizado_em, p_motivo: motivo });
        await ESC.avisar('freela_diarias', 'contas_pagar');
        if (error) return /DIARIA_MUDOU/.test(error.message) ? 'A diária mudou em outra tela. Nada foi feito: confira.' : error.message;
        return '';
      }
      const i = CONTAS_PAGAR.findIndex(c => c.id === agora.conta_pagar_id); if (i >= 0) { if (CONTAS_PAGAR[i].pagoEm) return 'O pagamento já foi feito.'; CONTAS_PAGAR.splice(i, 1); }
      const t = new Date().toISOString(); ESC.diarias().filter(y => y.conta_pagar_id === agora.conta_pagar_id).forEach(y => Object.assign(y, { conta_pagar_id: null, atualizado_em: t }));
      avisarMudanca('freela_diarias', 'contas_pagar'); return '';
    });
  }
  // Histórico da auditoria (quem mudou o quê): só para quem vê a auditoria (Fernanda e Alexandre) e com banco
  const podeHistorico = () => ESC.REAL && typeof podeVerAuditoria === 'function' && podeVerAuditoria();
  const historico = x => verHistorico('freela_diarias', x.id, `Diária · ${ESC.freelancer(x.freelancer_id).nome} · ${ESC.dm(x.data)}`);
  // Diária paga: só leitura
  function janelaPaga(x) {
    const c = ESC.contaDe(x), f0 = ESC.freelancer(x.freelancer_id);
    const v = janela(`Diária paga · ${f0.nome}`, `<p>${dataBR(x.data + 'T12:00')} · ${esc(nomeUnidade(unidade(x)))} · ${ESC.hm(x.entrada_real || x.entrada)}–${ESC.hm(x.saida_real || x.saida)} · ${reais(x.valor)} · ${esc(FORMAS[x.forma_pagamento] || '—')}
      ${x.avaliacao ? ' · <span class="estrelas">' + estrelas(x.avaliacao) + '</span>' : ''}</p>
      <p>Paga em ${ESC.dm(c.pagoEm)}. Diária paga pelo financeiro não muda mais. Erro no valor? Acerte em Contas a pagar (acerto visível).</p>
      ${podeHistorico() ? '<button type="button" class="btn btn-mini" data-hist>Histórico de alterações</button>' : ''}`, 'Fechar', () => '');
    v.querySelector('[data-hist]')?.addEventListener('click', () => historico(x));
    return v;
  }
  function janelaCancelar(atual) {
    const foto = JSON.parse(JSON.stringify(atual)), f0 = ESC.freelancer(atual.freelancer_id);
    if (atual.conta_pagar_id) return janela('Cancelar solicitação', '<p>Esta diária já está em Contas a pagar. Use antes "Voltar etapa" (cancela a conta) e depois cancele a solicitação.</p>', 'Entendi', () => '');
    return janela(`Cancelar solicitação · ${f0.nome}`, `<p>${dataBR(atual.data + 'T12:00')} · ${esc(nomeUnidade(unidade(atual)))} · ${reais(atual.valor)}. A solicitação sai das listas e do custo, mas fica guardada em Configurações › Cancelados.</p>
      <div class="form-grade"><label class="c12">Motivo *<input name="motivo" class="campo" maxlength="200" placeholder="Ex.: lançada por teste; a loja não precisou mais"></label></div>`, 'Cancelar solicitação', async f => {
      const motivo = f.motivo.value.trim(); if (motivo.length < 5) return 'Diga o motivo (fica no histórico).';
      const agora = ESC.diarias().find(y => y.id === atual.id);
      const m = mudouDesde(foto, agora, Object.keys(foto), 'A diária'); if (m) return m;
      if (agora.conta_pagar_id) return 'Esta diária acabou de ir para Contas a pagar. Nada foi cancelado.';
      return ESC.apagar('freela_diarias', agora, motivo);
    });
  }

  /* ---------- Convite pelo WhatsApp (mensagem pronta) ---------- */
  function linkConvite(x) {
    const f = ESC.freelancer(x.freelancer_id), tel = String(f.telefone || '').replace(/\D/g, '');
    if (tel.length < 10) return '';
    const txt = `Olá, ${f.nome.split(' ')[0]}! Diária na Gran Sabor · ${nomeUnidade(unidade(x))}\n`
      + `Dia ${dataBR(x.data + 'T12:00')} (${ESC.SEMANA[ESC.dow(x.data)].toLowerCase()}), das ${ESC.hm(x.entrada)} às ${ESC.hm(x.saida)}`
      + `${x.funcao ? ' · ' + x.funcao : ''}\nValor: ${reais(x.valor)}\nPode confirmar?`;
    return `https://wa.me/${tel.length <= 11 ? '55' + tel : tel}?text=${encodeURIComponent(txt)}`;
  }

  /* ---------- Recibo das diárias (para o freelancer assinar) ---------- */
  function recibo(id, de, ate) {
    const f = ESC.freelancer(id), ds = doFreela(id).filter(x => x.situacao === 'trabalhou' && x.data >= (de || '0000') && x.data <= (ate || '9999')).sort((a, b) => a.data.localeCompare(b.data));
    if (!ds.length) return 'Nenhuma diária trabalhada deste freelancer no período.';
    const total = ds.reduce((a, x) => a + Number(x.valor || 0), 0), emps = [...new Set(ds.map(empresa))];
    const w = window.open('', '_blank'); if (!w) return 'O navegador bloqueou a janela do recibo: permita janelas (pop-up) para este site.';
    const linha = x => `<tr><td>${dataBR(x.data + 'T12:00')}</td><td>${esc(nomeUnidade(unidade(x)))}</td><td>${esc(x.funcao || f.funcao || '')}</td><td>${ESC.hm(x.entrada_real || x.entrada)}–${ESC.hm(x.saida_real || x.saida)}</td><td style="text-align:right">${reais(x.valor)}</td></tr>`;
    w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Recibo · ${esc(f.nome)}</title>
      <style>body{font:13px/1.5 Inter,Arial,sans-serif;max-width:720px;margin:24px auto;padding:0 16px;color:#222}h1{font-size:18px;margin:0 0 4px}
      table{width:100%;border-collapse:collapse;margin:12px 0}td,th{border-bottom:1px solid #ccc;padding:4px 6px;text-align:left}.ass{margin-top:56px;border-top:1px solid #222;width:320px;padding-top:4px}
      @media print{button{display:none}}</style></head><body>
      <h1>Recibo de pagamento de diárias</h1><div>${emps.map(e => esc(nomeEmpresa(e))).join(' · ')}</div>
      <p>Eu, <b>${esc(f.nome)}</b>${f.cpf ? `, CPF ${esc(fmtDoc(f.cpf))}` : ''}, recebi ${reais(total)} pelas diárias abaixo, prestadas como autônomo, sem vínculo de emprego.</p>
      <table><thead><tr><th>Dia</th><th>Unidade</th><th>Função</th><th>Horário</th><th style="text-align:right">Valor</th></tr></thead><tbody>${ds.map(linha).join('')}</tbody>
      <tfoot><tr><th colspan="4">Total (${ds.length} diária${ds.length > 1 ? 's' : ''})</th><th style="text-align:right">${reais(total)}</th></tr></tfoot></table>
      ${f.pix ? `<div>Pagamento por Pix: ${esc(f.pix)}</div>` : ''}<p>Data: ____/____/________</p><div class="ass">${esc(f.nome)}</div>
      <p><button onclick="print()">Imprimir</button></p></body></html>`);
    w.document.close(); return '';
  }

  return { REGRA, habitualidade, etqHabitual, avisoHabitual, pendencias, situacao, podeChamar, avaliacao, estrelas,
    custo, soma, contaDe, gerarPagamentos, linkConvite, recibo, doFreela, itensBusca, ehColab, virarFreelancer, FORMAS, janelaConfirmar, janelaCadastroRapido, etapaVoltar, janelaVoltar, janelaCancelar, janelaPaga, podeHistorico, historico };
})();
