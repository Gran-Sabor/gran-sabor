/* =====================================================================
   Gran Sabor · menu.js — mapa das telas (menu lateral)
   arquivo: null → tela ainda não feita (abre o aviso "em construção").
   O id de cada tela será o mesmo usado nas permissões por perfil (fase final).
   Exceção que perfil nenhum muda: 'rescisao' só aparece para quem tem
   usuarios.acesso_rescisao (Fernanda e Alexandre); a casca esconde e o banco barra.
   ===================================================================== */
const MENU = [
  { id: 'inicio', nome: 'Início', icone: 'inicio', arquivo: 'pages/inicio.html' },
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
    { id: 'inventario',     nome: 'Inventário' }
  ]},
  { grupo: 'Compras', icone: 'compras', itens: [
    { id: 'pedidos_compra', nome: 'Pedidos de compra' },
    { id: 'notas_entrada',  nome: 'Notas de entrada (XML)', arquivo: 'pages/compras-xml.html' },
    { id: 'sugestao',       nome: 'Sugestão de compra' }
  ]},
  { grupo: 'Financeiro', icone: 'financeiro', itens: [
    { id: 'pagar',          nome: 'Contas a pagar', arquivo: 'pages/fin-pagar.html' },
    { id: 'receber',        nome: 'Contas a receber', arquivo: 'pages/fin-receber.html' },
    { id: 'fluxo',          nome: 'Fluxo de caixa' },
    { id: 'conciliacao',    nome: 'Extratos e conciliação', arquivo: 'pages/fin-conciliacao.html' },
    { id: 'conciliacao_cartoes', nome: 'Conciliação de cartões', arquivo: 'pages/fin-cartoes.html' },
    { id: 'dividas',        nome: 'Dívidas e empréstimos' }
  ]},
  { grupo: 'Fiscal', icone: 'fiscal', itens: [
    { id: 'notas_emitidas', nome: 'Cupons e notas emitidas' },
    { id: 'pendencias_fis', nome: 'Pendências fiscais' },
    { id: 'conferencia',    nome: 'Conferência vendas × notas × caixa' }
  ]},
  { grupo: 'Pessoas e RH', icone: 'pessoas', itens: [
    { id: 'colaboradores',  nome: 'Colaboradores', arquivo: 'pages/rh-colaboradores.html' },
    { id: 'escala',         nome: 'Escala', arquivo: 'pages/rh-escala.html' },
    { id: 'escala_config',  nome: 'Configuração da escala', arquivo: 'pages/rh-escala-config.html' },
    { id: 'faltas_freelas', nome: 'Faltas e freelancers', arquivo: 'pages/rh-faltas-freelas.html' },
    { id: 'custo_pessoal',  nome: 'Custo por colaborador', arquivo: 'pages/rh-custos.html' },
    { id: 'lancamentos',    nome: 'Lançamentos do mês', arquivo: 'pages/rh-lancamentos.html' },
    { id: 'consumo_interno', nome: 'Consumo interno', arquivo: 'pages/rh-consumo.html' },
    { id: 'adiantamento',   nome: 'Adiantamento salarial', arquivo: 'pages/rh-adiantamento.html' },
    { id: 'holerites',      nome: 'Folha e holerites', arquivo: 'pages/rh-holerite.html' },
    { id: 'holerites_contador', nome: 'Holerites do contador', arquivo: 'pages/rh-holerites-contador.html' },
    { id: 'decimo',         nome: '13º salário', arquivo: 'pages/rh-decimo.html' },
    { id: 'ferias',         nome: 'Férias', arquivo: 'pages/rh-ferias.html' },
    { id: 'experiencia',    nome: 'Contrato de experiência', arquivo: 'pages/rh-experiencia.html' },
    { id: 'rescisao',       nome: 'Rescisão', arquivo: 'pages/rh-rescisao.html' },
    { id: 'ponto',          nome: 'Ponto e horas extras' },
    { id: 'eventos_folha',  nome: 'Eventos da folha', arquivo: 'pages/rh-eventos.html' }
  ]},
  { grupo: 'Marketing', icone: 'marketing', itens: [
    { id: 'campanhas',      nome: 'Campanhas e promoções' },
    { id: 'comunicados',    nome: 'Comunicados' },
    { id: 'clientes_fieis', nome: 'Clientes e fidelidade' }
  ]},
  { grupo: 'Indicadores', icone: 'indicadores', itens: [
    { id: 'resultado',      nome: 'Resultado (DRE gerencial)' },
    { id: 'cmv',            nome: 'CMV por kg e por prato' },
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
    { id: 'usuarios',       nome: 'Usuários e acessos' },
    { id: 'auditoria',      nome: 'Auditoria' },
    { id: 'backups',        nome: 'Backups' }
  ]}
];

/* Empresas do grupo. Seleção "todas" = visão consolidada. */
const UNIDADES = [
  { id: 'todas',    nome: 'Consolidado (todas)' },
  { id: 'loja1',    nome: 'Loja 1' },
  { id: 'loja2',    nome: 'Loja 2' },
  { id: 'loja3',    nome: 'Loja 3' },
  { id: 'central',  nome: 'Central de carnes' },
  { id: 'escritorio', nome: 'Escritório' }
];

// Unidade → empresa (CNPJ que registra). Exemplo até as empresas reais entrarem no cadastro de unidades.
// Fica aqui (e não em exemplo.js) porque a casca também precisa dela para montar os colaboradores do banco.
const UNIDADE_EMPRESA = { loja1: 'emp1', central: 'emp1', escritorio: 'emp1', loja2: 'emp2', loja3: 'emp3' };

// Depois do login, a casca guarda as unidades do banco; aqui elas substituem a lista padrão
try {
  const doBanco = JSON.parse(localStorage.getItem('gs_unidadesBanco'));
  if (Array.isArray(doBanco) && doBanco.length) UNIDADES.splice(1, UNIDADES.length, ...doBanco);
} catch {}

/* Todas as telas numa lista só (para abas e busca) */
const TELAS = MENU.flatMap(m => m.itens ? m.itens.map(i => ({ ...i, grupo: m.grupo })) : [m]);
const acharTela = id => TELAS.find(t => t.id === id);
const enderecoTela = t => t.arquivo || 'pages/em-construcao.html?t=' + encodeURIComponent(t.nome) + '&g=' + encodeURIComponent(t.grupo || '');
