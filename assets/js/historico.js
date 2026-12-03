/* =====================================================================
   Gran Sabor · historico.js — histórico da planilha "Fluxo de Caixa" (até 30/11/2026)
   Pedido do Alexandre (02/12/2026): a planilha da consultoria é, na verdade, o recebido e o pago de cada dia
   por loja. Ela entra UMA vez, como histórico, para ligar os indicadores de venda e de despesa (DRE, CMV,
   resumos). Regras combinadas:
   - Data de corte: só dias ANTES de 01/12/2026. Dali para frente vale só o que é lançado no sistema
     (contas a pagar e a receber). O fluxo de caixa e o saldo bancário começam em 01/12/2026.
   - Cada célula digitada vira UM título já liquidado (o valor somado na célula, "=120+112", é um título só).
     Subtotais e linhas de soma da planilha NÃO entram (há somas erradas); colunas de total do mês também não.
   - Recebimento: contas a receber recebidas no dia, categoria 1.01, forma = linha (Dinheiro, Pix...),
     cliente "Consumidor final". Fiado também é venda, na data em que o dinheiro entrou.
   - Pagamento: contas a pagar pagas no dia, fornecedor genérico, categoria da linha (MAPA abaixo; a pessoa
     confere e troca na prévia). CMV: uma categoria por linha, pista e churrasco separados.
   - Sem conta bancária: fica fora do saldo, do fluxo de caixa e da Conciliação (origem 'fluxo').
   - Importar de novo não duplica (chave_importacao 'hist|...'); o histórico de uma loja se cancela de uma vez.
   ===================================================================== */
const HIST = (() => {
  const CORTE = '2026-12-01';
  const PREFIXO = 'hist|';
  const chaveTxt = s => normalizar(s).replace(/\s+/g, ' ').trim();
  const limpo = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  const iso = (a, m, d) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const temRef = f => /(^|[^A-Za-z])\$?[A-Z]{1,3}\$?\d+/.test(f);   // fórmula que usa outra célula = soma, não lançamento
  const tidy = s => { s = limpo(s); return s ? s[0].toUpperCase() + s.slice(1) : s; };

  // Blocos da planilha (linha em MAIÚSCULAS com soma) → grupo financeiro (número do plano)
  const SECOES = {
    'recebimento': { tipo: 'receita', n: 1 },
    'impostos': { n: 2 }, 'cmv': { n: 3 }, 'folha de pagamento': { n: 4 },
    'despesas fixas': { n: 5 }, 'manutencao': { n: 6 }, 'veiculos': { n: 7 }, 'mkt': { n: 8 },
    'bancario': { n: 9 }, 'dividas anteriores': { n: 10 }, 'investimento': { n: 11 }
  };
  // Subgrupos (linha com soma de um pedaço do bloco): entram no nome da categoria (CMV) — pista × churrasco separados
  const SUB = { 'proteina pista': 'Pista', 'proteina churrasco': 'Churrasco', 'hort fruit': 'Hortifrúti', 'bebidas': 'Bebidas',
    'agregados': 'Agregados', 'produtos': '', 'caixa economica': '', 'stoni': '' };
  const PULAR = ['pagamentos', 'administrativo', 'total de recebimento', 'total de pagamento', 'saldo disponivel bancario'];

  /* Linha da planilha → categoria do plano. Código = categoria que já existe; sem código = categoria nova
     no grupo da seção, com o nome da linha (CMV: "Pista · Carne bovina"). Na prévia a pessoa troca. */
  const MAPA = {
    'impostos': { 'simples nacional': '2.01', 'prefeitura': '2.02', 'darf': '2.04' },
    'cmv': { '': '3.01' },
    'folha de pagamento': { 'salario': '4.01', 'adiantamento salario': '4.02', 'freelances': '4.09', 'vale refeicao': '4.06',
      'vale transporte': '4.03', 'fgts': '4.04', 'inss': '4.05', 'darf': '2.04', 'rescisao': '4.10', 'ferias': '4.07',
      'decimo terceiro': '4.08', 'seguro de vida': '4.14', 'uniformes': '4.15', 'sindicato': '4.12', 'advogado': '4.13',
      'aniversar/paes/pascoa/reuni': '4.16', 'aniversar/paes/pascoa/reuniao': '4.16', 'aniversarios/paes/pascoa': '4.16' },
    'despesas fixas': { 'aluguel': '5.01', 'agua': '5.05', 'luz': '5.06', 'gas': '5.07', 'internet/recarga': '5.04',
      'contabilidade': '5.02', 'sistema de gestao (saipos)': '5.03', 'aluguel/agua/luz/tel/ escritorio': '5.14',
      'mat de escritorio': '5.08', 'detetizacao': '5.10', 'dedetizacao': '5.10', 'impressao/plastificacao': '8.03', 'grafica': '8.03' },
    'manutencao': { 'diversos/ reposicao': '6.12', 'eletrica mao de obra': '6.01', 'eletrica material': '6.01', 'entulho': '6.11',
      'grafica': '8.03', 'informatica': '6.03', 'maquina lavar louca': '6.06', 'pedreiro mao de obra': '6.07', 'pedreiro material': '6.07',
      'pintura mao de obra': '6.09', 'pintura material': '6.09', 'refrigeracao mao de obra': '6.04', 'refrigeracao material': '6.04',
      'serralheiro mao de obra': '6.08', 'serralheiro material': '6.08', 'dedetizacao': '5.10', 'detetizacao': '5.10', 'mosquicida': '5.10' },
    'veiculos': { 'combustivel': '7.01', 'manutencao': '7.02', 'guincho': '7.02' },
    'mkt': { 'anuncios on line': '8.01', 'anuncios': '8.02', 'brindes para clientes': '8.04', 'material grafico': '8.03' },
    'bancario': { 'cesta mensal': '9.06', 'juros': '9.05', 'ted/doc': '9.04', 'aluguel de maquina': '9.01', 'taxa de credito': '9.03',
      'taxa de debito': '9.02', 'taxa de vaucher': '9.08' },
    'dividas anteriores': { '*': '10.03' },
    'investimento': { '*': '11.01' }
  };

  /* ---------- Leitura de uma aba ---------- */
  // ws: aba; de/ate: período (padrão: tudo antes do corte). Dezembro em diante entra por Contas a receber (receber-planilha.js).
  function lerAba(ws, de = '', ate = '') {
    const ref = XLSX.utils.decode_range(ws['!ref'] || 'A1:A1');
    const cel = (r, c) => ws[XLSX.utils.encode_cell({ r, c })];
    // Datas na linha 1; data repetida ou anterior = coluna de total do mês (fica de fora). Só antes do corte.
    const dias = []; let ant = '';
    for (let c = 1; c <= ref.e.c; c++) {
      const x = cel(0, c); if (!x || typeof x.v !== 'number') continue;
      const p = XLSX.SSF.parse_date_code(x.v); if (!p || p.y < 2000) continue;
      const d = iso(p.y, p.m, p.d); if (d <= ant) continue; ant = d;
      if (ate ? (d >= de && d <= ate) : d < CORTE) dias.push([c, d]);
    }
    if (!dias.length) return null;
    const rot = r => limpo(cel(r, 0)?.v);
    if (!/^recebimento/.test(chaveTxt(rot(1)))) return null;
    const itens = [], ign = { negativos: 0, texto: 0 };
    let sec = null, secK = '', sub = '', subFim = -1;
    for (let r = 1; r <= ref.e.r; r++) {
      const nome = rot(r), k = chaveTxt(nome);
      if (PULAR.includes(k)) continue;
      const ehSoma = dias.some(([c]) => cel(r, c)?.f && temRef(cel(r, c).f));
      if (SECOES[k] && (ehSoma || !sec)) { sec = SECOES[k]; secK = k; sub = ''; subFim = -1; continue; }
      if (k in SUB && ehSoma) {
        sub = SUB[k];
        const f = dias.map(([c]) => cel(r, c)?.f).find(Boolean) || '';
        const m = /SUM\(\$?[A-Z]+\$?(\d+):\$?[A-Z]+\$?(\d+)\)/i.exec(f);
        subFim = m ? Number(m[2]) - 1 : r;
        continue;
      } else if (r > subFim) sub = '';
      if (!sec || ehSoma) continue;   // linha de soma no meio do bloco: não é lançamento
      for (const [c, data] of dias) {
        const x = cel(r, c); if (!x || x.v == null || x.v === '') continue;
        if (x.f && temRef(x.f)) continue;
        if (typeof x.v !== 'number') { ign.texto++; continue; }
        const v = FIN.centavos(x.v); if (!v) continue;
        if (v < 0) { ign.negativos++; continue; }
        itens.push({ tipo: sec.tipo || 'despesa', secK, n: sec.n, sub, rotulo: nome, data, valor: v });
      }
    }
    return { itens, ign, de: dias[0][1], ate: dias[dias.length - 1][1] };
  }

  async function ler(arquivo, de = '', ate = '') {
    await FIN.carregarXlsx();
    const wb = XLSX.read(await arquivo.arrayBuffer(), { type: 'array', cellFormula: true });
    const abas = [];
    wb.SheetNames.forEach(nome => {
      const lida = lerAba(wb.Sheets[nome], de, ate); if (!lida || !lida.itens.length) return;
      abas.push({ nome, ...lida, consolidado: /consolid/i.test(nome) });
    });
    if (!abas.length) throw new Error(`não achei abas no formato do fluxo de caixa (datas na linha 1, "RECEBIMENTO" na linha 2) com dias ${ate ? `de ${FIN.dataBRIso(de)} a ${FIN.dataBRIso(ate)}` : 'antes de 01/12/2026'}`);
    return abas;
  }

  /* ---------- Linha da planilha → categoria ---------- */
  const chaveLinha = i => `${i.secK}|${chaveTxt(i.sub)}|${chaveTxt(i.rotulo)}`;
  // nome bonito para a categoria nova (a planilha vem sem acento e em caixa alta em alguns pontos)
  const NOMES = { 'agua': 'Água', 'frete': 'Frete', 'descartaveis': 'Descartáveis', 'utensilios em geral': 'Utensílios em geral',
    'utensilios de cozinha': 'Utensílios de cozinha', 'exames adm/dem/per': 'Exames admissionais, demissionais e periódicos',
    'coca-cola': 'Coca-Cola', 'carne bovina': 'Carne bovina', 'carne suina': 'Carne suína', 'manutencao eletrodomesticos': 'Manutenção de eletrodomésticos',
    'curso': 'Cursos e treinamentos', 'cantor': 'Cantor (música ao vivo)', 'telegrama': 'Correios e telegramas', 'ipva/licenciamento': 'IPVA e licenciamento' };
  const nomeNova = i => { const base = NOMES[chaveTxt(i.rotulo)] || tidy(i.rotulo) || 'Outros (sem nome na planilha)'; return i.sub ? `${i.sub} · ${base}` : base; };
  const grupos = () => FIN.L('grupos_financeiros');
  const grupoN = n => grupos().find(g => Number(g.numero) === Number(n)) || {};
  const catCodigo = cod => FIN.categorias().find(c => c.codigo === cod && c.ativo !== false);
  // categoria que já existe com o mesmo nome no mesmo grupo (importar de novo usa a mesma)
  const catNome = (n, nome) => FIN.categorias().find(c => c.tipo === 'despesa' && c.ativo !== false && String(c.codigo).split('.')[0] === String(n) && chaveTxt(c.nome) === chaveTxt(nome));
  function sugestao(i) {
    if (i.tipo === 'receita') { const c = catCodigo('1.01'); return c ? 'id:' + c.id : ''; }
    const m = MAPA[i.secK] || {}, k = chaveTxt(i.rotulo), cod = m[k] ?? (k ? m['*'] : (m[''] ?? m['*']));
    const c = cod && catCodigo(cod); if (c) return 'id:' + c.id;
    const ja = catNome(i.n, nomeNova(i)); if (ja) return 'id:' + ja.id;
    return `nova:${i.n}:${nomeNova(i)}`;
  }

  /* ---------- Janela: histórico já importado + importar ---------- */
  const lojas = () => FIN.unidades().filter(u => u.ativo !== false && u.tipo === 'loja');
  const doHist = c => String(c.chave_importacao || '').startsWith(PREFIXO);
  function resumoImportado() {
    const por = {};
    [['contas_receber', 'valor_recebido', 'rec'], ['contas_pagar', 'valor_pago', 'pag']].forEach(([t, campo, k]) =>
      FIN.L(t).filter(doHist).forEach(c => { const u = por[c.unidade_id] ||= { rec: 0, pag: 0, n: 0, de: c.vencimento, ate: c.vencimento };
        u[k] += Number(c[campo] || 0); u.n++; if (c.vencimento < u.de) u.de = c.vencimento; if (c.vencimento > u.ate) u.ate = c.vencimento; }));
    return por;
  }

  let avisar = () => {};
  function abrir(aoAvisar) {
    if (aoAvisar) avisar = aoAvisar;
    const por = resumoImportado(), ids = Object.keys(por);
    const corpo = `<p class="sub">A planilha "Fluxo de Caixa" entra uma vez, como <b>histórico até 30/11/2026</b>: cada célula vira um título já
        recebido ou pago, para os indicadores de venda e de despesa (Resultado, CMV, resumos). A partir de 01/12/2026 valem só os lançamentos
        do sistema. O histórico não tem conta bancária: fica fora do saldo, do fluxo de caixa e da Conciliação.</p>
      ${ids.length ? `<div class="rolagem"><table class="tabela"><thead><tr><th>Loja</th><th>Período</th><th class="num">Recebido</th><th class="num">Pago</th><th class="num">Títulos</th><th></th></tr></thead><tbody>
        ${ids.map(id => { const u = por[id]; return `<tr><td>${esc(FIN.unidade(id).nome || '—')}</td><td class="mono">${FIN.dataBRIso(u.de)} a ${FIN.dataBRIso(u.ate)}</td>
          <td class="num">${reais(u.rec)}</td><td class="num">${reais(u.pag)}</td><td class="num">${numero(u.n)}</td>
          <td><button type="button" class="btn" data-cancelar="${esc(id)}">Cancelar</button></td></tr>`; }).join('')}</tbody></table></div>`
        : '<p>Nenhum histórico importado ainda.</p>'}
      <label class="c12">Planilha (.xlsx)<input class="campo" type="file" name="arq" accept=".xlsx,.xls"></label>`;
    janela('Histórico até 30/11/2026', corpo, 'Ler planilha', async f => {
      const arq = f.elements.arq.files[0]; if (!arq) return 'Escolha a planilha.';
      let abas; try { abas = await ler(arq); } catch (e) { return 'Não foi possível ler a planilha: ' + e.message + '.'; }
      setTimeout(() => previa(arq, abas), 0);
    }, v => v.querySelectorAll('[data-cancelar]').forEach(b => b.onclick = () => cancelar(b.dataset.cancelar)));
  }

  function previa(arquivo, abas) {
    const padrao = a => { if (a.consolidado) return ''; const n = (/(\d+)\s*$/.exec(a.nome) || [])[1];
      return (lojas().find(u => u.codigo === 'loja' + n) || {}).id || ''; };
    const soma = (l, t) => FIN.centavos(l.filter(i => i.tipo === t).reduce((s, i) => s + i.valor, 0));
    // linhas distintas da planilha (todas as abas que não são o consolidado)
    const linhas = new Map();
    abas.filter(a => !a.consolidado).forEach(a => a.itens.filter(i => i.tipo === 'despesa').forEach(i => {
      const k = chaveLinha(i); const l = linhas.get(k) || { i, total: 0, n: 0 }; l.total += i.valor; l.n++; linhas.set(k, l); }));
    const ordem = [...linhas.entries()].sort((a, b) => a[1].i.n - b[1].i.n || nomeNova(a[1].i).localeCompare(nomeNova(b[1].i)));
    const despesas = FIN.categorias().filter(c => c.tipo === 'despesa' && c.ativo !== false).sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt', { numeric: true }));
    const opcoes = (i, sel) => {
      const nova = `nova:${i.n}:${nomeNova(i)}`;
      const ja = catNome(i.n, nomeNova(i));
      return (ja ? '' : `<option value="${esc(nova)}"${sel === nova ? ' selected' : ''}>Nova: ${esc(i.n + ' ' + (grupoN(i.n).nome || '') + ' › ' + nomeNova(i))}</option>`)
        + despesas.map(c => `<option value="id:${c.id}"${sel === 'id:' + c.id ? ' selected' : ''}>${esc(c.codigo + ' ' + c.nome)}</option>`).join('');
    };
    const secNome = { 'impostos': 'Impostos', 'cmv': 'CMV', 'folha de pagamento': 'Folha', 'despesas fixas': 'Despesas fixas', 'manutencao': 'Manutenção',
      'veiculos': 'Veículos', 'mkt': 'Marketing', 'bancario': 'Bancário', 'dividas anteriores': 'Dívidas anteriores', 'investimento': 'Investimento' };
    const corpo = `
      <p class="sub">Só os dias antes de 01/12/2026 e só os valores digitados nas células (somas, subtotais e colunas de total do mês ficam de fora).
        Recebimentos viram <b>contas a receber recebidas</b> (categoria 1.01, cliente "Consumidor final", forma = linha da planilha; Fiado é venda no dia em que o dinheiro entrou).
        Pagamentos viram <b>contas a pagar pagas</b> no dia, com fornecedor genérico e a categoria escolhida abaixo. Importar de novo não duplica.</p>
      <div class="rolagem"><table class="tabela"><thead><tr><th>Aba</th><th>Loja</th><th>Período</th><th class="num">Recebido</th><th class="num">Pago</th><th class="num">Ignorados</th></tr></thead><tbody>
        ${abas.map((a, k) => `<tr><td><b>${esc(a.nome)}</b>${a.consolidado ? '<br><small class="sub">soma das lojas: importar duplicaria</small>' : ''}</td>
          <td><select class="campo" name="un_${k}"><option value="">Não importar</option>${lojas().map(u => `<option value="${u.id}"${u.id === padrao(a) ? ' selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></td>
          <td class="mono">${FIN.dataBRIso(a.de)} a ${FIN.dataBRIso(a.ate)}</td>
          <td class="num">${reais(soma(a.itens, 'receita'))}</td>
          <td class="num">${reais(soma(a.itens, 'despesa'))}<br><small class="sub">${numero(a.itens.filter(i => i.tipo === 'despesa').length)} títulos</small></td>
          <td class="num">${a.ign.negativos + a.ign.texto ? `${a.ign.negativos} negativo(s), ${a.ign.texto} texto(s)` : '–'}</td></tr>`).join('')}</tbody></table></div>
      <h3 style="margin:10px 0 4px">Linha da planilha → categoria (${numero(ordem.length)} linhas com valor)</h3>
      <div class="rolagem" style="max-height:42vh"><table class="tabela"><thead><tr><th>Bloco › linha</th><th class="num">Total (lojas)</th><th class="num">Títulos</th><th>Categoria</th></tr></thead><tbody>
        ${ordem.map(([k, l], j) => `<tr><td>${esc(secNome[l.i.secK] || l.i.secK)} › ${esc(nomeNova(l.i))}</td><td class="num">${reais(l.total)}</td><td class="num">${numero(l.n)}</td>
          <td><select class="campo" name="cat_${j}" data-k="${esc(k)}">${opcoes(l.i, sugestao(l.i))}</select></td></tr>`).join('')}</tbody></table></div>
      <div class="form-nota" id="histProg"></div>`;
    const v = janela(`Importar histórico · ${arquivo.name}`, corpo, 'Importar', async f => {
      const escolhidas = abas.map((a, k) => ({ a, un: f.elements['un_' + k]?.value })).filter(x => x.un);
      if (!escolhidas.length) return 'Escolha a loja de pelo menos uma aba.';
      const uns = escolhidas.map(x => x.un);
      if (new Set(uns).size !== uns.length) return 'Duas abas estão indo para a mesma loja. Confira.';
      const prog = t => { v.querySelector('#histProg').textContent = t; };
      const escolha = new Map(ordem.map(([k], j) => [k, f.elements['cat_' + j].value]));
      try {
        prog('Criando as categorias novas…');
        const ids = await criarCategorias(escolha);
        const rec1 = catCodigo('1.01'); if (!rec1) return 'Falta a categoria 1.01 (Vendas nas lojas) no plano. Crie em Cadastros › Categorias financeiras.';
        let nr = 0, np = 0;
        for (const { a, un } of escolhidas) {
          const { receber, pagar } = montar(a, un, rec1.id, k => ids.get(k), arquivo.name);
          await gravarEmLotes('contas_receber', receber, prog, `${a.nome} · recebimentos`);
          await gravarEmLotes('contas_pagar', pagar, prog, `${a.nome} · pagamentos`);
          nr += receber.length; np += pagar.length;
        }
        prog('Atualizando as telas…');
        await FIN.gravou('contas_receber', 'contas_pagar', 'categorias_financeiras');
        avisar(`Histórico importado: ${numero(nr)} recebimentos e ${numero(np)} pagamentos (${escolhidas.map(x => FIN.unidade(x.un).nome).join(', ')}).`);
      } catch (e) {
        await FIN.gravou('contas_receber', 'contas_pagar', 'categorias_financeiras').catch(() => {});
        return 'Parou no meio: ' + e.message + '. O que entrou já aparece nas telas; importe de novo para completar (não duplica).';
      }
    }, x => { x.querySelector('.janela').style.width = 'min(1100px, 100%)'; });
  }

  // Cria (uma vez) as categorias "Nova: ..." escolhidas; o banco dá o código no grupo. Devolve linha → id da categoria.
  async function criarCategorias(escolha) {
    const ids = new Map(), criar = new Map();
    for (const [k, val] of escolha) {
      if (val.startsWith('id:')) { ids.set(k, val.slice(3)); continue; }
      const [, n, ...resto] = val.split(':'); const nome = resto.join(':');
      const ja = catNome(n, nome); if (ja) { ids.set(k, ja.id); continue; }
      criar.set(`${n}|${chaveTxt(nome)}`, { n, nome, linhas: [...(criar.get(`${n}|${chaveTxt(nome)}`)?.linhas || []), k] });
    }
    for (const c of criar.values()) {
      const g = grupoN(c.n); if (!g.id) throw new Error(`o grupo ${c.n} não existe no plano`);
      const { data, error } = await db.from('categorias_financeiras').insert({ codigo: '', grupo_id: g.id, grupo: g.nome, nome: c.nome.slice(0, 80), tipo: 'despesa',
        dre: g.dre, natureza: 'variavel', alocacao: 'unidade', origem: 'fluxo' }).select('id').single();
      if (error) throw new Error(/permission|row-level|policy/i.test(error.message) ? 'seu perfil não pode criar categorias (precisa da tela Plano de contas)' : error.message);
      c.linhas.forEach(k => ids.set(k, data.id));
    }
    return ids;
  }

  // Um título por célula. Chave estável: loja + dia + bloco + linha (+ ordem, se a mesma linha se repete no bloco)
  function montar(aba, unidadeId, catReceita, catDe, arquivo) {
    const cod = FIN.codUnidade(unidadeId), vistos = {};
    const receber = [], pagar = [];
    aba.itens.forEach(i => {
      if (i.tipo === 'receita') {
        receber.push({ unidade_id: unidadeId, categoria_id: catReceita, cliente: 'Consumidor final', forma: tidy(i.rotulo) || 'Outros', documento: 'Histórico (planilha)',
          valor: i.valor, vencimento: i.data, recebido_em: i.data, valor_recebido: i.valor, origem: 'fluxo', competencia: i.data.slice(0, 8) + '01',
          obs: `Planilha ${arquivo}, aba ${aba.nome}`, chave_importacao: `${PREFIXO}${cod}|${i.data}|r|${chaveTxt(i.rotulo)}` });
        return;
      }
      const k = chaveLinha(i), base = `${PREFIXO}${cod}|${i.data}|p|${k}`, n = vistos[base] = (vistos[base] ?? -1) + 1;
      pagar.push({ unidade_id: unidadeId, categoria_id: catDe(k), favorecido: 'Fornecedor (histórico)', documento: 'Histórico (planilha)',
        valor: i.valor, vencimento: i.data, pago_em: i.data, valor_pago: i.valor, origem: 'fluxo', competencia: i.data.slice(0, 8) + '01',
        obs: `Planilha ${arquivo}, aba ${aba.nome}, linha "${limpo(i.rotulo) || 'sem nome'}"`, chave_importacao: base + (n ? '|' + n : '') });
    });
    return { receber, pagar };
  }

  async function gravarEmLotes(tabela, linhas, prog, rotulo) {
    const T = 500;
    for (let i = 0; i < linhas.length; i += T) {
      const { error } = await db.from(tabela).upsert(linhas.slice(i, i + T), { onConflict: 'chave_importacao', ignoreDuplicates: true });
      if (error) throw new Error(`${rotulo}: ${error.message}`);
      prog(`${rotulo}: ${numero(Math.min(i + T, linhas.length))} de ${numero(linhas.length)}…`);
    }
  }

  // Cancela todo o histórico de uma loja (nada se exclui). Depois dá para importar de novo.
  function cancelar(unidadeId) {
    const nome = FIN.unidade(unidadeId).nome || 'esta loja';
    janela(`Cancelar o histórico · ${nome}`, `<p>Cancela todos os títulos do histórico da planilha de <b>${esc(nome)}</b> (recebimentos e pagamentos até 30/11/2026).
      Eles saem dos indicadores e ficam na tela Configurações › Cancelados. Os lançamentos do sistema (a partir de 01/12) não mudam.</p>
      <label class="c12">Motivo<input class="campo" name="motivo" maxlength="200" required></label>`, 'Cancelar o histórico', async f => {
      const motivo = limpo(f.elements.motivo.value); if (motivo.length < 5) return 'Escreva o motivo.';
      for (const t of ['contas_receber', 'contas_pagar']) {
        const { error } = await db.from(t).update({ cancelado_em: new Date().toISOString(), motivo_cancelamento: 'Histórico da planilha: ' + motivo })
          .eq('unidade_id', unidadeId).eq('origem', 'fluxo').like('chave_importacao', PREFIXO + '%').is('cancelado_em', null);
        if (error) { await FIN.gravou('contas_receber', 'contas_pagar').catch(() => {}); return 'Não foi possível cancelar: ' + error.message; }
      }
      await FIN.gravou('contas_receber', 'contas_pagar');
      avisar(`Histórico de ${nome} cancelado.`);
    });
  }

  return { abrir, ler, montar, sugestao, CORTE, chaveTxt, tidy };
})();
