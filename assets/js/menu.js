/* =====================================================================
   Gran Sabor · menu.js — mapa das telas (menu lateral)
   arquivo: null → tela ainda não feita (abre o aviso "em construção").
   O id de cada tela será o mesmo usado nas permissões por perfil (fase final).
   Exceção que perfil nenhum muda: 'rescisao' (Projeção de rescisão) só aparece para quem tem
   usuarios.acesso_rescisao (Fernanda e Alexandre); a casca esconde e o banco barra.
   'rescisao_lanc' (lançar o TRCT do contador) segue o perfil (Financeiro).
   ===================================================================== */
const MENU = [
  { id: 'inicio', nome: 'Início', icone: 'inicio', arquivo: 'pages/inicio.html' },
  { id: 'pendencias', nome: 'Pendências', icone: 'sino', arquivo: 'pages/pendencias.html' },   // grupo 9: o que conferir (cada um vê o do seu acesso)
  { grupo: 'Vendas', icone: 'vendas', itens: [
    { id: 'caixa',          nome: 'Frente de caixa (PDV)', arquivo: 'pages/pdv.html' },
    { id: 'delivery',       nome: 'Delivery' },
    { id: 'faturamento_pj', nome: 'Faturamento empresas (PJ)', arquivo: 'pages/fin-receber.html' },
    { id: 'vendas_dia',     nome: 'Vendas do dia', arquivo: 'pages/vendas-dia.html' },
    { id: 'fechamento_cx',  nome: 'Abertura e fechamento de caixa', arquivo: 'pages/vendas-caixa.html' }
  ]},
  { grupo: 'Cozinha e produção', icone: 'cozinha', itens: [
    { id: 'ficha_tecnica',  nome: 'Ficha técnica', arquivo: 'pages/coz-ficha.html' },
    { id: 'producao',       nome: 'Produção do dia' },
    { id: 'cortes',         nome: 'Cortes de carne (central)' }
  ]},
  { grupo: 'Estoque', icone: 'estoque', itens: [
    { id: 'posicao',        nome: 'Posição de estoque', arquivo: 'pages/est-posicao.html' },
    { id: 'movimentos',     nome: 'Movimentações' },
    { id: 'transferencias', nome: 'Transferências entre unidades', arquivo: 'pages/est-transferencias.html' },
    { id: 'perdas',         nome: 'Perdas e consumo interno' },
    { id: 'inventario',     nome: 'Inventário', arquivo: 'pages/est-inventario.html' }
  ]},
  { grupo: 'Compras', icone: 'compras', itens: [
    { id: 'pedidos_compra', nome: 'Pedidos de compra' },
    { id: 'notas_entrada',  nome: 'Notas de entrada (XML)', arquivo: 'pages/compras-xml.html' },
    { id: 'sugestao',       nome: 'Sugestão de compra' }
  ]},
  { grupo: 'Financeiro', icone: 'financeiro', itens: [
    { id: 'pagar',          nome: 'Contas a pagar', arquivo: 'pages/fin-pagar.html' },
    { id: 'receber',        nome: 'Contas a receber', arquivo: 'pages/fin-receber.html' },
    { id: 'fluxo',          nome: 'Fluxo de caixa', arquivo: 'pages/fin-fluxo.html' },
    { id: 'conciliacao',    nome: 'Extratos e conciliação', arquivo: 'pages/fin-conciliacao.html' },
    { id: 'aprovacao_conciliacao', nome: 'Aprovação da conciliação', arquivo: 'pages/fin-aprov-conciliacao.html' },   // só Fernanda e Alexandre (marca acesso_rescisao)
    { id: 'conciliacao_cartoes', nome: 'Conciliação de cartões', arquivo: 'pages/fin-cartoes.html' },
    { id: 'dividas',        nome: 'Dívidas e empréstimos' }
  ]},
  { grupo: 'Fiscal', icone: 'fiscal', itens: [
    { id: 'notas_emitidas', nome: 'Cupons e notas emitidas' },
    { id: 'pendencias_fis', nome: 'Pendências fiscais' },
    { id: 'conferencia',    nome: 'Conferência vendas × notas × caixa' }
  ]},
  { grupo: 'Tributário', icone: 'tributario', itens: [   // a construir (regime das 3 empresas ainda a confirmar com o contador; hoje assume Simples)
    { id: 'regime_tributario', nome: 'Regime tributário' },
    { id: 'apuracao_impostos', nome: 'Apuração do Simples (DAS)' },
    { id: 'guias_impostos',    nome: 'Guias de impostos' },
    { id: 'retencoes',         nome: 'Retenções (ISS, INSS, IRRF)' },
    { id: 'obrigacoes',        nome: 'Calendário de obrigações' }
  ]},
  { grupo: 'Pessoas e RH', icone: 'pessoas', itens: [
    { id: 'aprovacoes_rh',  nome: 'Aprovações do RH', arquivo: 'pages/rh-aprovacoes.html' },   // a Fernanda aprova (marca usuarios.aprova_rh)
    { id: 'colaboradores',  nome: 'Colaboradores', arquivo: 'pages/rh-colaboradores.html' },
    { id: 'escala',         nome: 'Escala', arquivo: 'pages/rh-escala.html' },
    { id: 'escala_config',  nome: 'Configuração da escala', arquivo: 'pages/rh-escala-config.html' },
    { id: 'faltas_freelas', nome: 'Faltas e atestados', arquivo: 'pages/rh-faltas-freelas.html' },
    { id: 'freelancers',    nome: 'Freelancers', arquivo: 'pages/rh-freelancers.html' },
    { id: 'custo_pessoal',  nome: 'Custo por colaborador', arquivo: 'pages/rh-custos.html' },
    { id: 'lancamentos',    nome: 'Lançamentos do mês', arquivo: 'pages/rh-lancamentos.html' },
    { id: 'consumo_interno', nome: 'Consumo interno', arquivo: 'pages/rh-consumo.html' },
    { id: 'adiantamento',   nome: 'Adiantamento salarial', arquivo: 'pages/rh-adiantamento.html' },
    { id: 'vale_transporte', nome: 'Vale-transporte', arquivo: 'pages/rh-vt.html' },
    { id: 'holerites',      nome: 'Folha e holerites', arquivo: 'pages/rh-holerite.html' },
    { id: 'holerites_contador', nome: 'Holerites do contador', arquivo: 'pages/rh-holerites-contador.html' },
    { id: 'decimo',         nome: '13º salário', arquivo: 'pages/rh-decimo.html' },
    { id: 'ferias',         nome: 'Férias', arquivo: 'pages/rh-ferias.html' },
    { id: 'experiencia',    nome: 'Contrato de experiência', arquivo: 'pages/rh-experiencia.html' },
    { id: 'rescisao_lanc',  nome: 'Rescisão (lançamento)', arquivo: 'pages/rh-rescisao-lancar.html' },   // financeiro lança o TRCT do contador
    { id: 'rescisao',       nome: 'Projeção de rescisão', arquivo: 'pages/rh-rescisao.html' },   // só Fernanda e Alexandre (marca acesso_rescisao)
    { id: 'ponto',          nome: 'Ponto e horas extras' },
    { id: 'eventos_folha',  nome: 'Eventos da folha', arquivo: 'pages/rh-eventos.html' }
  ]},
  { grupo: 'Marketing', icone: 'marketing', itens: [
    { id: 'campanhas',      nome: 'Campanhas e promoções' },
    { id: 'comunicados',    nome: 'Comunicados' },
    { id: 'clientes_fieis', nome: 'Clientes e fidelidade' }
  ]},
  { grupo: 'Indicadores', icone: 'indicadores', itens: [
    { id: 'resultado',      nome: 'Resultado (DRE gerencial)', arquivo: 'pages/resultado.html' },
    { id: 'cmv',            nome: 'CMV por kg e por prato', arquivo: 'pages/cmv.html' },
    { id: 'dias_trabalhados', nome: 'Dias trabalhados no mês', arquivo: 'pages/ind-dias-trabalhados.html' },
    { id: 'comparativo',    nome: 'Comparativo entre unidades' },
    { id: 'orcamento',      nome: 'Orçamento e metas' }
  ]},
  { grupo: 'Cadastros', icone: 'cadastros', itens: [
    { id: 'unidades',       nome: 'Empresas e unidades', arquivo: 'pages/unidades.html' },
    { id: 'produtos',       nome: 'Produtos de venda (cardápio)', arquivo: 'pages/cad-produtos.html' },
    { id: 'insumos',        nome: 'Insumos e matéria-prima', arquivo: 'pages/cad-insumos.html' },
    { id: 'categorias_produto', nome: 'Categorias de produto', arquivo: 'pages/cad-categorias-produto.html' },
    { id: 'fornecedores',   nome: 'Fornecedores', arquivo: 'pages/cad-fornecedores.html' },
    { id: 'clientes',       nome: 'Clientes e convênios', arquivo: 'pages/cad-clientes.html' },
    { id: 'plano_contas',   nome: 'Categorias financeiras', arquivo: 'pages/cad-categorias.html' },
    { id: 'grupos_financeiros', nome: 'Grupos financeiros', arquivo: 'pages/cad-grupos-financeiros.html' },
    { id: 'contas_bancarias', nome: 'Contas bancárias', arquivo: 'pages/cad-contas-bancarias.html' },
    { id: 'centros_custo',  nome: 'Centros de custo', arquivo: 'pages/cad-centros.html' }
  ]},
  { grupo: 'Configurações', icone: 'config', itens: [
    { id: 'usuarios',       nome: 'Usuários e acessos', arquivo: 'pages/cfg-usuarios.html' },
    { id: 'cancelados',     nome: 'Cancelados', arquivo: 'pages/cancelados.html' },
    { id: 'auditoria',      nome: 'Auditoria', arquivo: 'pages/auditoria.html' },
    { id: 'parametros',     nome: 'Parâmetros dos indicadores', arquivo: 'pages/parametros.html' },
    { id: 'backups',        nome: 'Backups' }
  ]}
];

// Menu inteiro, antes do filtro do perfil de acesso (a casca mostra só as telas permitidas; a tela Usuários lista todas)
const MENU_COMPLETO = JSON.parse(JSON.stringify(MENU));

/* Empresas do grupo. Seleção "todas" = visão consolidada. */
const UNIDADES = [
  { id: 'todas',    nome: 'Consolidado (todas)' },
  { id: 'loja1',    nome: 'Loja 1' },
  { id: 'loja2',    nome: 'Loja 2' },
  { id: 'loja3',    nome: 'Loja 3' },
  { id: 'central',  nome: 'Central de carnes' },
  { id: 'escritorio', nome: 'Escritório' }
];

// Unidade → empresa. Com o banco, a empresa é a RAIZ do CNPJ (8 primeiros caracteres) gravado em cada unidade
// na tela Empresas e unidades: unidades com a mesma raiz são da mesma empresa. Unidade sem CNPJ fica em
// "Sem CNPJ cadastrado" até alguém preencher. Sem banco (demonstração), vale o exemplo abaixo.
// Fica aqui (e não em exemplo.js) porque a casca também precisa dela para montar os colaboradores do banco.
const UNIDADE_EMPRESA = { loja1: 'emp1', central: 'emp1', escritorio: 'emp1', loja2: 'emp2', loja3: 'emp3' };
const CORES_EMPRESA = ['#b4532a', '#2c5f8a', '#2f7d4f', '#7a4fa3', '#a1782a', '#3d7f86'];
const EMPRESAS_BANCO = [];   // preenchida a partir das unidades do banco (mesmo objeto sempre: as telas veem na hora)
// Lojas (vendem ao público): pelo tipo gravado na unidade; no modo demonstração, loja1..3
const idsLojas = () => UNIDADES.filter(u => u.id !== 'todas' && (u.tipo ? u.tipo === 'loja' : /^loja/.test(u.id))).map(u => u.id);
const fmtCnpjMenu = c => c && c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : c || '';

// Depois do login, a casca guarda as unidades do banco; aqui elas substituem a lista padrão.
// Chamada de novo sempre que alguém muda uma unidade (ao vivo), trocando o conteúdo dos MESMOS objetos.
function aplicarUnidadesBanco() {
  let doBanco = null;
  try { doBanco = JSON.parse(localStorage.getItem('gs_unidadesBanco')); } catch {}
  if (!Array.isArray(doBanco) || !doBanco.length) return false;
  UNIDADES.splice(1, UNIDADES.length, ...doBanco.filter(u => u.ativo !== false).map(u => ({ id: u.id, nome: u.nome, tipo: u.tipo, cnpj: u.cnpj || '' })));
  if (!doBanco.some(u => 'cnpj' in u) || (typeof MODO_DEMO !== 'undefined' && MODO_DEMO)) return true;
  Object.keys(UNIDADE_EMPRESA).forEach(k => delete UNIDADE_EMPRESA[k]);
  const emps = new Map();
  doBanco.forEach(u => {
    const raiz = u.cnpj ? u.cnpj.slice(0, 8) : '', id = raiz || 'sem_cnpj';
    UNIDADE_EMPRESA[u.id] = id;
    const e = emps.get(id) || { id, nome: '', razao: '', cnpj: '', unidades: [] };
    e.unidades.push(u.id); if (u.ativo !== false) e.ativa = true;
    // matriz (/0001) manda no nome e no CNPJ da empresa; senão, a primeira unidade com dados
    const matriz = u.cnpj && u.cnpj.slice(8, 12) === '0001';
    if (raiz && (matriz || !e.cnpj)) { e.cnpj = u.cnpj; e.razao = u.razao || e.razao; }
    emps.set(id, e);
  });
  // empresa só com unidades inativas sai dos filtros (o histórico continua ligado pela unidade)
  const lista = [...emps.values()].filter(e => e.ativa).map((e, i) => ({ ...e,
    nome: e.id === 'sem_cnpj' ? 'Sem CNPJ cadastrado' : (e.razao || 'CNPJ ' + fmtCnpjMenu(e.cnpj)),
    cor: e.id === 'sem_cnpj' ? '#8a8a8a' : CORES_EMPRESA[i % CORES_EMPRESA.length] }));
  EMPRESAS_BANCO.splice(0, EMPRESAS_BANCO.length, ...lista);
  // EMPRESAS (exemplo.js) é a lista que as telas usam: troca o conteúdo no lugar
  if (typeof EMPRESAS !== 'undefined' && EMPRESAS !== EMPRESAS_BANCO) EMPRESAS.splice(0, EMPRESAS.length, ...lista);
  return true;
}
aplicarUnidadesBanco();
// Unidade mudou em qualquer tela ou computador: refaz unidades e empresas nesta aba antes de ela se redesenhar
window.addEventListener('message', e => {
  if (e.origin === location.origin && e.data?.tipo === 'dados' && e.data.tabelas?.includes('unidades')) aplicarUnidadesBanco();
});

/* Todas as telas numa lista só (para abas e busca) */
const TELAS = MENU.flatMap(m => m.itens ? m.itens.map(i => ({ ...i, grupo: m.grupo })) : [m]);
const acharTela = id => TELAS.find(t => t.id === id);
const enderecoTela = t => t.arquivo || 'pages/em-construcao.html?t=' + encodeURIComponent(t.nome) + '&g=' + encodeURIComponent(t.grupo || '');
