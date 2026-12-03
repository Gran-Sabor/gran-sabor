/* =====================================================================
   Gran Sabor · exemplo.js — DADOS FICTÍCIOS compartilhados pelas telas
   Servem para aprovar telas e regras antes dos dados reais. Nomes, CNPJs,
   pessoas e valores são inventados. Quando os dados reais chegarem, cada
   tela passa a ler do banco e este arquivo deixa de ser usado.
   Os dados ficam num lugar só (dadoComum): todas as abas abertas veem o mesmo
   valor, e quem altera avisa as outras (avisarMudanca).
   ===================================================================== */

// Com o banco ligado (a casca já carregou produtos ou RH do banco), os LANÇAMENTOS de exemplo
// (contas, notas, estoque, transferências, vendas, comandas, lançamentos da folha) começam vazios:
// a tela mostra só o que foi lançado de verdade. Sem banco (modo demonstração), seguem os exemplos.
const COM_BANCO = (() => { try { const d = casca().__gsDados || {}; return Array.isArray(d.PRODUTOS_BANCO) || d.RH_BANCO === true; } catch { return false; } })();
// Insumos reais no banco (a casca monta INSUMOS a partir da tabela): fichas de exemplo, que usam insumos fictícios, saem
const INSUMOS_DO_BANCO = (() => { try { return (casca().__gsDados || {}).INSUMOS_BANCO === true; } catch { return false; } })();
// Fornecedores, clientes PJ, centros, notas, estoque... gravados no banco (casca: espelho-banco.js, TELAS_BANCO)
const TELAS_NO_BANCO = (() => { try { return (casca().__gsDados || {}).TELAS_BANCO === true; } catch { return false; } })();
function lancamento(nome, criar) {
  return dadoComum(nome, () => { const v = criar(); return COM_BANCO ? (Array.isArray(v) ? [] : {}) : v; });
}

// 3 empresas (CNPJs) — fictícias. A distribuição das unidades é suposição.
// Com o banco, EMPRESAS = empresas reais montadas pelo CNPJ de cada unidade (menu.js · aplicarUnidadesBanco).
const EMPRESAS = EMPRESAS_BANCO.length ? EMPRESAS_BANCO : [
  { id: 'emp1', nome: 'Empresa 1', razao: 'Empresa Exemplo Um Ltda',   cnpj: '11222333000181', cor: '#b4532a' },
  { id: 'emp2', nome: 'Empresa 2', razao: 'Empresa Exemplo Dois Ltda', cnpj: '44555666000181', cor: '#2c5f8a' },
  { id: 'emp3', nome: 'Empresa 3', razao: 'Empresa Exemplo Três Ltda', cnpj: '77888999000181', cor: '#2f7d4f' }
];
// Unidade → empresa: UNIDADE_EMPRESA fica em menu.js (a casca também usa)
const empresaDe = un => EMPRESAS.find(e => e.id === UNIDADE_EMPRESA[un]);
const nomeUnidade = un => (UNIDADES.find(u => u.id === un) || {}).nome || un || '—';
const nomeEmpresa = id => (EMPRESAS.find(e => e.id === id) || {}).nome || 'Todas';

/* ---------- Categorias financeiras (plano de contas gerencial) ---------- */
// dre: linha do resultado gerencial onde a categoria soma
const CATEGORIAS = dadoComum('CATEGORIAS', () => [
  ['1.01', 'Vendas balcão (por kg)',         'receita', 'Vendas brutas', 'variavel'],
  ['1.02', 'Vendas delivery',                'receita', 'Vendas brutas', 'variavel'],
  ['1.03', 'Convênios empresas (PJ)',        'receita', 'Vendas brutas', 'variavel'],
  ['1.04', 'Bebidas e sobremesas',           'receita', 'Vendas brutas', 'variavel'],
  ['1.05', 'Vendas entre empresas do grupo',  'receita', 'Vendas brutas', 'variavel'],
  ['2.01', 'Simples Nacional (DAS)',         'despesa', 'Impostos', 'variavel'],
  ['2.02', 'Taxas de cartão e apps',         'despesa', 'Despesas', 'variavel'],
  ['3.01', 'Carnes',                         'despesa', 'Custos · Mercadoria', 'variavel'],
  ['3.02', 'Hortifrúti',                     'despesa', 'Custos · Mercadoria', 'variavel'],
  ['3.03', 'Mercearia',                      'despesa', 'Custos · Mercadoria', 'variavel'],
  ['3.04', 'Bebidas para revenda',           'despesa', 'Custos · Mercadoria', 'variavel'],
  ['3.05', 'Embalagens e descartáveis',      'despesa', 'Custos · Mercadoria', 'variavel'],
  ['3.06', 'Gás de cozinha',                 'despesa', 'Custos · Mercadoria', 'variavel'],
  ['3.07', 'Compras entre empresas do grupo', 'despesa', 'Custos · Mercadoria', 'variavel'],
  ['4.01', 'Salários',                       'despesa', 'Custos · Pessoal', 'fixa'],
  ['4.02', 'Encargos (INSS, FGTS)',          'despesa', 'Custos · Pessoal', 'fixa'],
  ['4.03', 'Vale-transporte e refeição',     'despesa', 'Custos · Pessoal', 'fixa'],
  ['4.04', '13º e férias (provisão)',        'despesa', 'Custos · Pessoal', 'fixa'],
  ['4.05', 'Horas extras',                   'despesa', 'Custos · Pessoal', 'variavel'],
  ['5.01', 'Aluguel e condomínio',           'despesa', 'Despesas', 'fixa'],
  ['5.02', 'Energia elétrica',               'despesa', 'Despesas', 'fixa'],
  ['5.03', 'Água e esgoto',                  'despesa', 'Despesas', 'fixa'],
  ['5.04', 'Manutenção e reparos',           'despesa', 'Despesas', 'variavel'],
  ['6.01', 'Contabilidade',                  'despesa', 'Despesas', 'fixa'],
  ['6.02', 'Sistemas e internet',            'despesa', 'Despesas', 'fixa'],
  ['6.03', 'Marketing e divulgação',         'despesa', 'Despesas', 'variavel'],
  ['7.01', 'Juros e tarifas bancárias',      'despesa', 'Resultado financeiro', 'variavel'],
  ['7.02', 'Rendimentos de aplicação',       'receita', 'Resultado financeiro', 'variavel']
].map(([codigo, nome, tipo, dre, natureza]) => ({ id: codigo, codigo, nome, tipo, dre, natureza, ativo: true })));

/* ---------- Centros de custo (unidade + setor) ---------- */
const CENTROS = dadoComum('CENTROS', () => [
  ['loja1', 'cozinha', 'Cozinha'], ['loja1', 'salao', 'Salão e caixa'], ['loja1', 'delivery', 'Delivery'],
  ['loja2', 'cozinha', 'Cozinha'], ['loja2', 'salao', 'Salão e caixa'], ['loja2', 'delivery', 'Delivery'],
  ['loja3', 'cozinha', 'Cozinha'], ['loja3', 'salao', 'Salão e caixa'], ['loja3', 'delivery', 'Delivery'],
  ['central', 'acougue', 'Açougue e cortes'], ['central', 'estoque', 'Armazenagem'], ['central', 'logistica', 'Entrega às lojas'],
  ['escritorio', 'adm', 'Administrativo'], ['escritorio', 'financeiro', 'Financeiro e RH']
].map(([unidade, setor, nome], i) => ({ id: unidade + '.' + setor, codigo: `${String(i + 1).padStart(2, '0')}`, unidade, empresa: UNIDADE_EMPRESA[unidade], setor, nome, ativo: true })));

/* ---------- Fornecedores ---------- */
const FORNECEDORES = lancamento('FORNECEDORES', () => [
  ['f1', 'Frigorífico Exemplo Sul',     '12345678000195', 'Carnes',     'SP', 'boleto 14 dias', ['emp1']],
  ['f2', 'Distribuidora Verde Fresco',  '23456789000195', 'Hortifrúti', 'SP', 'pix na entrega', ['emp1', 'emp2', 'emp3']],
  ['f3', 'Atacado Mercearia Central',   '34567890000130', 'Mercearia',  'SP', 'boleto 28 dias', ['emp1', 'emp2', 'emp3']],
  ['f4', 'Bebidas Exemplo Ltda',        '45678901000175', 'Bebidas',    'SP', 'boleto 21 dias', ['emp1', 'emp2', 'emp3']],
  ['f5', 'Embalagens Modelo',           '56789012000100', 'Embalagens', 'SP', 'boleto 30 dias', ['emp2', 'emp3']],
  ['f6', 'Gás Exemplo Distribuidora',   '67890123000116', 'Gás',        'SP', 'pix na entrega', ['emp1', 'emp2', 'emp3']],
  ['f7', 'Escritório Contábil Modelo',  '78901234000105', 'Serviços',   'SP', 'boleto dia 10',  ['emp1', 'emp2', 'emp3']]
].map(([id, nome, cnpj, categoria, uf, prazo, empresas]) => ({ id, nome, cnpj, categoria, uf, prazo, empresas, contato: '', ativo: true })));

/* ---------- Insumos (o que se compra) ---------- */
// un: unidade de estoque · custo: custo médio por un · min: estoque mínimo (central)
const INSUMOS = dadoComum('INSUMOS', () => [
  ['i01', 'Picanha bovina',            'Carnes',     'kg', 69.90, 30, 'f1'],
  ['i02', 'Alcatra bovina',            'Carnes',     'kg', 44.50, 40, 'f1'],
  ['i03', 'Coxa e sobrecoxa de frango','Carnes',     'kg', 12.80, 60, 'f1'],
  ['i04', 'Linguiça toscana',          'Carnes',     'kg', 18.90, 25, 'f1'],
  ['i05', 'Filé de tilápia',           'Carnes',     'kg', 39.00, 15, 'f1'],
  ['i06', 'Arroz tipo 1',              'Mercearia',  'kg',  5.40, 150, 'f3'],
  ['i07', 'Feijão carioca',            'Mercearia',  'kg',  7.20, 80, 'f3'],
  ['i08', 'Óleo de soja 900 ml',       'Mercearia',  'un',  6.90, 48, 'f3'],
  ['i09', 'Farinha de mandioca',       'Mercearia',  'kg',  6.10, 20, 'f3'],
  ['i10', 'Alface crespa',             'Hortifrúti', 'un',  2.50, 40, 'f2'],
  ['i11', 'Tomate',                    'Hortifrúti', 'kg',  6.80, 40, 'f2'],
  ['i12', 'Batata',                    'Hortifrúti', 'kg',  4.20, 60, 'f2'],
  ['i13', 'Cebola',                    'Hortifrúti', 'kg',  4.90, 30, 'f2'],
  ['i14', 'Refrigerante lata 350 ml',  'Bebidas',    'un',  2.95, 240, 'f4'],
  ['i15', 'Suco natural laranja 1 L',  'Bebidas',    'un',  7.50, 30, 'f4'],
  ['i16', 'Marmitex alumínio nº 9',    'Embalagens', 'un',  0.62, 500, 'f5'],
  ['i17', 'Gás P45',                   'Gás',        'un', 410.00, 2, 'f6']
].map(([id, nome, categoria, un, custo, min, fornecedor]) => ({ id, codigo: id.toUpperCase(), nome, categoria, un, custo, min, fornecedor, ncm: '', ativo: true,
  catFin: { Carnes: '3.01', 'Hortifrúti': '3.02', Mercearia: '3.03', Bebidas: '3.04', Embalagens: '3.05', 'Gás': '3.06' }[categoria] || '' })));

/* ---------- Eventos da folha (proventos e descontos) ---------- */
// Códigos do CONTADOR (conferidos nos holerites "Folha de Pagamento Analítica"): o holerite do sistema
// sai com os mesmos números do holerite do contador, e o comparativo casa linha a linha.
// Com o banco, o cadastro RH › Eventos (eventos_folha) manda no nome e, depois de "revisado", nas incidências.
const COD_FOLHA = {
  salario: '001', quebraCaixa: '006', noturno: '020', he50: '024', he100: '025', gratificacao: '030', dsrHe: '090',
  adiantamentoVale: '100', uniforme: '140', gorjeta: '173', salarioFamilia: '249', arredondamento: '299', cargoConfianca: '330',
  decimo1: '200', decimoFinal: '111', ferias: '120', feriasTerco: '122', abono: '123', abonoTerco: '125',
  faltas: '501', atrasos: '502', dsrFaltas: '503', vt: '510', consumo: '559', gorjetaDesconto: '561', adiantamento: '600',
  inss: '770', inssFerias: '771', inss13: '772', irrf: '780', fgts: '924'
};
// inc: incide em INSS / FGTS / IRRF
const EVENTOS = dadoComum('EVENTOS', () => [
  ['001', 'Salário base mensalistas',      'provento', 'fixo',       [1, 1, 1]],
  ['006', 'Quebra de caixa',               'provento', 'valor',      [1, 1, 1]],
  ['020', 'Adicional noturno 20%',         'provento', 'horas',      [1, 1, 1]],
  ['024', 'Hora extra 50%',                'provento', 'horas',      [1, 1, 1]],
  ['025', 'Hora extra 100% (domingo/feriado)', 'provento', 'horas',  [1, 1, 1]],
  ['030', 'Gratificação',                  'provento', 'valor',      [1, 1, 1]],
  ['090', 'Média variáveis (DSR sobre horas extras)', 'provento', 'calculado', [1, 1, 1]],
  ['100', 'Adiantamento de salário (vale)', 'provento', 'calculado', [0, 0, 0]],
  ['140', 'Taxa de uniforme',              'provento', 'calculado',  [0, 0, 0]],
  ['173', 'Estimativa de gorjetas',        'provento', 'calculado',  [1, 1, 1]],
  ['249', 'Salário-família',               'provento', 'calculado',  [0, 0, 0]],
  ['299', 'Arredondamento',                'provento', 'calculado',  [0, 0, 0]],
  ['330', 'Adicional de cargo de confiança', 'provento', 'calculado', [1, 1, 1]],
  ['200', '13º salário · 1ª parcela',      'provento', 'calculado',  [0, 1, 0]],
  ['111', '13º salário · parcela final',   'provento', 'calculado',  [1, 1, 1]],
  ['120', 'Férias normais',                'provento', 'calculado',  [1, 1, 1]],
  ['122', 'Férias normais · 1/3',          'provento', 'calculado',  [1, 1, 1]],
  ['123', 'Abono pecuniário',              'provento', 'calculado',  [0, 0, 0]],
  ['125', 'Abono pecuniário · 1/3',        'provento', 'calculado',  [0, 0, 0]],
  ['501', 'Faltas',                        'desconto', 'dias',       [1, 1, 1]],
  ['502', 'Atrasos',                       'desconto', 'horas',      [1, 1, 1]],
  ['503', 'Faltas (DSR)',                  'desconto', 'calculado',  [1, 1, 1]],
  ['510', 'Vale-transporte (6%)',          'desconto', 'calculado',  [0, 0, 0]],
  ['559', 'Consumo',                       'desconto', 'valor',      [0, 0, 0]],
  ['561', 'Desconto estimativa de gorjetas', 'desconto', 'calculado', [0, 0, 0]],
  ['600', 'Adiantamento de salário',       'desconto', 'calculado',  [0, 0, 0]],
  ['770', 'INSS folha',                    'desconto', 'calculado',  [0, 0, 0]],
  ['771', 'INSS férias',                   'desconto', 'calculado',  [0, 0, 0]],
  ['772', 'INSS 13º salário',              'desconto', 'calculado',  [0, 0, 0]],
  ['780', 'IRRF folha',                    'desconto', 'calculado',  [0, 0, 0]],
  ['924', 'FGTS do mês (8%)',              'informativo', 'calculado', [0, 0, 0]]
].map(([codigo, nome, tipo, forma, [inss, fgts, irrf]]) => ({ id: codigo, codigo, nome, tipo, forma, inss: !!inss, fgts: !!fgts, irrf: !!irrf, ativo: true })));

/* ---------- Datas relativas a hoje (para o exemplo parecer vivo) ---------- */
// Datas no fuso de quem usa (no Brasil, depois das 21h o UTC já é o dia seguinte)
const isoLocal = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const hojeISO = () => isoLocal(new Date());
const diasDaqui = n => { const d = new Date(); d.setDate(d.getDate() + n); return isoLocal(d); };
// Gerador simples e repetível (mesmos números a cada carga)
let _semente = 7; const aleat = () => (_semente = (_semente * 9301 + 49297) % 233280) / 233280;

/* ---------- Contas a pagar ---------- */
const CONTAS_PAGAR = lancamento('CONTAS_PAGAR', () => (() => {
  const base = [
    // fornecedor, categoria, unidade, centro, valor, venc (dias), doc
    ['f1', '3.01', 'central', 'central.acougue', 18450.00, -3, 'NF 4521 1/2'],
    ['f1', '3.01', 'central', 'central.acougue', 18450.00, 11, 'NF 4521 2/2'],
    ['f2', '3.02', 'loja1', 'loja1.cozinha', 1840.30, 0, 'NF 99812'],
    ['f2', '3.02', 'loja2', 'loja2.cozinha', 1322.10, 0, 'NF 99813'],
    ['f2', '3.02', 'loja3', 'loja3.cozinha', 968.75, 1, 'NF 99814'],
    ['f3', '3.03', 'loja1', 'loja1.cozinha', 3210.00, 6, 'NF 12034'],
    ['f3', '3.03', 'loja2', 'loja2.cozinha', 2480.40, 6, 'NF 12035'],
    ['f4', '3.04', 'loja2', 'loja2.salao', 1925.00, -8, 'NF 7781'],
    ['f5', '3.05', 'loja3', 'loja3.delivery', 740.00, 14, 'NF 3302'],
    ['f6', '3.06', 'loja1', 'loja1.cozinha', 1230.00, 2, 'Recibo 118'],
    ['f7', '6.01', 'escritorio', 'escritorio.adm', 2400.00, 4, 'Honorários'],
    [null, '5.01', 'loja1', 'loja1.salao', 9800.00, 5, 'Aluguel'],
    [null, '5.01', 'loja2', 'loja2.salao', 7800.00, 5, 'Aluguel'],
    [null, '5.01', 'loja3', 'loja3.salao', 6200.00, 5, 'Aluguel'],
    [null, '5.02', 'loja1', 'loja1.cozinha', 1890.00, 0, 'Energia'],
    [null, '5.02', 'central', 'central.estoque', 3120.00, 9, 'Energia'],
    [null, '2.01', 'loja1', 'loja1.salao', 7420.00, 12, 'DAS'],
    [null, '2.01', 'loja2', 'loja2.salao', 5180.00, 12, 'DAS'],
    [null, '2.01', 'loja3', 'loja3.salao', 3640.00, 12, 'DAS'],
    [null, '4.01', 'loja1', 'loja1.cozinha', 28400.00, 18, 'Folha'],
    [null, '7.01', 'escritorio', 'escritorio.financeiro', 189.90, -15, 'Tarifas'],
    ['f3', '3.03', 'loja3', 'loja3.cozinha', 1710.00, -12, 'NF 11877']
  ];
  const fornNome = { null: '' };
  return base.map(([forn, cat, un, cc, valor, d, doc], i) => {
    const pago = d < -9 || (d < 0 && i % 2 === 0);
    return { id: 'p' + (i + 1), fornecedor: forn, favorecido: forn ? (FORNECEDORES.find(f => f.id === forn) || {}).nome : ({ '5.01': 'Imobiliária (exemplo)', '5.02': 'Concessionária de energia', '2.01': 'Receita Federal', '4.01': 'Folha de pagamento', '7.01': 'Banco (exemplo)' })[cat] || 'Diversos',
      categoria: cat, unidade: un, empresa: UNIDADE_EMPRESA[un], centro: cc, documento: doc, valor, vencimento: diasDaqui(d),
      pagoEm: pago ? diasDaqui(d) : null, valorPago: pago ? valor : null, forma: pago ? 'Pix' : '' };
  });
})());

/* ---------- Clientes PJ (convênios) e consumo ---------- */
// fechamento: 'quinzenal' (1-15 e 16-fim) ou 'mensal'; prazo: dias para vencer o boleto
const CLIENTES_PJ = lancamento('CLIENTES_PJ', () => [
  ['c1', 'Construtora Exemplo Ltda',      '10111222000135', 'loja1', 'quinzenal', 10, 25],
  ['c2', 'Clínica Modelo de Saúde',       '20222333000172', 'loja1', 'quinzenal', 15, 12],
  ['c3', 'Transportadora Fictícia S/A',   '30333444000100', 'loja2', 'quinzenal', 10, 30],
  ['c4', 'Escritório Contábil Exemplo',   '40444555000147', 'loja3', 'mensal',    10, 8],
  ['c5', 'Indústria de Peças Modelo',     '50555666000184', 'loja2', 'quinzenal', 7,  40]
].map(([id, nome, cnpj, unidade, fechamento, prazo, pessoas]) => ({ id, nome, cnpj, unidade, empresa: UNIDADE_EMPRESA[unidade], fechamento, prazo, pessoas, limite: pessoas * 30 * 25, email: '', ativo: true })));

// Consumo do período aberto (sem NFC-e na comanda: a NF-e do período sai no fechamento, com o boleto)
const CONSUMOS_PJ = lancamento('CONSUMOS_PJ', () => (() => {
  const lista = []; let n = 1;
  CLIENTES_PJ.forEach(c => {
    const dias = 12;
    for (let d = dias; d >= 1; d--) {
      const qtd = Math.round(c.pessoas * (0.55 + aleat() * 0.35));
      for (let k = 0; k < Math.min(qtd, 4); k++) {
        const valor = +(qtd / Math.min(qtd, 4) * (24 + aleat() * 14)).toFixed(2);
        lista.push({ id: 'k' + n, cliente: c.id, unidade: c.unidade, empresa: c.empresa, data: diasDaqui(-d), refeicoes: Math.round(qtd / Math.min(qtd, 4)), valor, comanda: String(100 + (n++ * 37) % 200) });
      }
    }
  });
  return lista;
})());

// Fechamentos já feitos (etapas: fechado → nota → boleto → pago)
const FECHAMENTOS_PJ = lancamento('FECHAMENTOS_PJ', () => [
  { id: 'fx1', cliente: 'c1', periodo: 'Quinzena anterior', valor: 9640.50, refeicoes: 312, etapa: 'boleto', nota: 'NF-e 2231', boleto: '34191.79001 01043.510047 91020.150008 1 99990000964050', vencimento: diasDaqui(2) },
  { id: 'fx2', cliente: 'c3', periodo: 'Quinzena anterior', valor: 11820.00, refeicoes: 401, etapa: 'pago', nota: 'NF-e 2229', boleto: '—', vencimento: diasDaqui(-3), pagoEm: diasDaqui(-3) },
  { id: 'fx3', cliente: 'c5', periodo: 'Quinzena anterior', valor: 14210.80, refeicoes: 498, etapa: 'boleto', nota: 'NF-e 2232', boleto: '—', vencimento: diasDaqui(-4) },
  { id: 'fx4', cliente: 'c2', periodo: 'Quinzena anterior', valor: 3980.00, refeicoes: 140, etapa: 'fechado', nota: '', boleto: '', vencimento: '' }
].map(f => ({ ...f, empresa: (CLIENTES_PJ.find(c => c.id === f.cliente) || {}).empresa, unidade: (CLIENTES_PJ.find(c => c.id === f.cliente) || {}).unidade })));

/* ---------- Outros recebíveis (cartões e aplicativos de delivery) ---------- */
const RECEBER_OUTROS = lancamento('RECEBER_OUTROS', () => (() => {
  const r = []; let n = 1;
  ['loja1', 'loja2', 'loja3'].forEach((un, ui) => {
    [[-2, 'Cartão de crédito', 'Operadora (exemplo)'], [1, 'Cartão de débito', 'Operadora (exemplo)'], [3, 'Cartão de crédito', 'Operadora (exemplo)'],
     [6, 'Repasse delivery', 'App de delivery (exemplo)'], [13, 'Repasse delivery', 'App de delivery (exemplo)']].forEach(([d, origem, pagador]) => {
      const valor = +((3 - ui) * 1800 + aleat() * 2400).toFixed(2);
      r.push({ id: 'r' + n++, origem, pagador, unidade: un, empresa: UNIDADE_EMPRESA[un], vencimento: diasDaqui(d), valor, recebidoEm: d < 0 ? diasDaqui(d) : null });
    });
  });
  return r;
})());

/* ---------- Notas de entrada (XML) já lançadas ---------- */
const NOTAS_ENTRADA = lancamento('NOTAS_ENTRADA', () => [
  { id: 'n1', numero: '4521', serie: '1', fornecedor: 'f1', empresa: 'emp1', unidade: 'central', emissao: diasDaqui(-17), valor: 36565.00, itens: 4, parcelas: 2, situacao: 'lançada' },
  { id: 'n5', numero: '12001', serie: '2', fornecedor: 'f3', empresa: 'emp1', unidade: 'central', emissao: diasDaqui(-6), valor: 6228.00, itens: 3, parcelas: 1, situacao: 'lançada' },
  { id: 'n2', numero: '99812', serie: '1', fornecedor: 'f2', empresa: 'emp1', unidade: 'loja1', emissao: diasDaqui(-1), valor: 1840.30, itens: 9, parcelas: 1, situacao: 'lançada' },
  { id: 'n3', numero: '99813', serie: '1', fornecedor: 'f2', empresa: 'emp2', unidade: 'loja2', emissao: diasDaqui(-1), valor: 1322.10, itens: 7, parcelas: 1, situacao: 'lançada' },
  { id: 'n4', numero: '12036', serie: '2', fornecedor: 'f3', empresa: 'emp3', unidade: 'loja3', emissao: diasDaqui(0), valor: 2104.55, itens: 12, parcelas: 1, situacao: 'falta vincular itens' }
]);

/* =====================================================================
   BLOCO 3 · estoque, transferências, ficha técnica e cardápio
   ===================================================================== */
const insumo = id => INSUMOS.find(i => i.id === id) || { nome: id, un: '', custo: 0 };
// Onde existe estoque (o escritório não guarda mercadoria)
const LOCAIS_ESTOQUE = ['central', 'loja1', 'loja2', 'loja3'];

/* ---------- Itens das compras feitas pela central (para dividir entre as lojas) ---------- */
const COMPRA_ITENS = lancamento('COMPRA_ITENS', () => ({
  n1: [['i01', 200], ['i02', 300], ['i03', 500], ['i04', 150]],
  n5: [['i06', 600], ['i07', 300], ['i08', 120]]
}));

/* ---------- Transferências (central → lojas e entre lojas) ----------
   itens: [insumo, enviada, recebida] · custo: custo médio no dia do envio */
const TRANSFERENCIAS = lancamento('TRANSFERENCIAS', () => (() => {
  const t = []; let n = 1;
  const nova = (dias, origem, destino, itens, compra, situacao = 'recebida', acertoEm = null) => t.push({
    id: 't' + n, numero: 'T-' + String(n++).padStart(4, '0'), data: diasDaqui(dias), origem, destino, compra,
    itens: itens.map(([i, q, r]) => ({ insumo: i, enviada: q, recebida: situacao === 'em trânsito' ? null : (r ?? q), custo: insumo(i).custo })),
    situacao, acertoEm, obs: '' });
  // Compra de carnes n1 (200 kg picanha, 300 alcatra, 500 frango, 150 linguiça), dividida
  nova(-16, 'central', 'loja1', [['i01', 50], ['i02', 70], ['i03', 120], ['i04', 35]], 'n1', 'recebida', diasDaqui(-2));
  nova(-16, 'central', 'loja2', [['i01', 45], ['i02', 65], ['i03', 110], ['i04', 30]], 'n1', 'recebida', diasDaqui(-2));
  nova(-16, 'central', 'loja3', [['i01', 35], ['i02', 55], ['i03', 100, 97.5], ['i04', 30]], 'n1', 'divergente', diasDaqui(-2));
  nova(-9, 'central', 'loja1', [['i01', 25], ['i03', 60]], 'n1');
  nova(-9, 'central', 'loja2', [['i01', 20], ['i03', 50]], 'n1');
  // Mercearia n5 (600 kg arroz, 300 feijão, 120 óleo)
  nova(-5, 'central', 'loja1', [['i06', 150], ['i07', 70], ['i08', 30]], 'n5');
  nova(-5, 'central', 'loja2', [['i06', 140], ['i07', 65], ['i08', 28]], 'n5');
  nova(-1, 'central', 'loja3', [['i06', 120], ['i07', 60], ['i08', 24]], 'n5', 'em trânsito');
  // Empréstimo entre lojas no meio da semana
  nova(-3, 'loja2', 'loja3', [['i11', 8], ['i13', 5]], null);
  nova(0, 'loja1', 'loja2', [['i14', 48]], null, 'em trânsito');
  return t;
})());

/* ---------- Saldo de estoque por local (exemplo) ----------
   consumo: média de uso por dia · usado para "dias de cobertura" */
const ESTOQUE = lancamento('ESTOQUE', () => (() => {
  const r = [];
  INSUMOS.forEach(i => LOCAIS_ESTOQUE.forEach(local => {
    const central = local === 'central';
    if (!central && i.categoria === 'Gás') { r.push({ insumo: i.id, local, saldo: Math.round(aleat() * 3), min: 1, consumo: 0.15 }); return; }
    const min = central ? i.min : Math.max(1, Math.round(i.min / 4));
    const consumo = +(central ? 0 : min / 5).toFixed(2);
    let saldo = min * (aleat() < 0.18 ? 0.3 + aleat() * 0.6 : 1.05 + aleat() * 1.4);   // ~1 em 5 abaixo do mínimo
    if (i.un === 'un' || i.un === 'cx') saldo = Math.round(saldo); else saldo = +saldo.toFixed(1);
    r.push({ insumo: i.id, local, saldo, min, consumo });
  }));
  return r;
})());

/* ---------- Fichas técnicas (receitas de produção) ----------
   itens: [insumo, quantidade bruta, fator de correção (perda na limpeza/preparo)]
   rende: quanto sai pronto (kg) · porcao: gramas de referência */
const FICHAS = dadoComum('FICHAS', () => INSUMOS_DO_BANCO ? [] : [
  ['fc01', 'Arroz branco',            'Guarnições', 12,  150, 35, [['i06', 5, 1], ['i08', 0.2, 1], ['i13', 0.3, 1.1]], 'Refogar a cebola no óleo, juntar o arroz lavado e água na proporção 1:2. Cozinhar tampado.'],
  ['fc02', 'Feijão carioca temperado','Guarnições', 10,  150, 90, [['i07', 4, 1], ['i04', 0.8, 1], ['i13', 0.3, 1.1]], 'Deixar de molho 8 h, cozinhar na pressão 30 min e temperar com linguiça e cebola refogadas.'],
  ['fc03', 'Picanha na brasa',        'Carnes',     7.5, 120, 40, [['i01', 10, 1.15]], 'Limpar a capa de gordura em excesso, porcionar em bifes de 2 cm, sal grosso e brasa forte.'],
  ['fc04', 'Frango assado',           'Carnes',     7,   180, 70, [['i03', 10, 1.05], ['i13', 0.5, 1.1]], 'Temperar na véspera; assar a 200 °C por 50 min virando na metade.'],
  ['fc05', 'Tilápia grelhada',        'Carnes',     4,   150, 25, [['i05', 5, 1]], 'Temperar com limão e sal, grelhar na chapa 4 min de cada lado.'],
  ['fc06', 'Salada verde',            'Saladas',    4,   80,  15, [['i10', 12, 1.3], ['i11', 2, 1.1], ['i13', 0.5, 1.1]], 'Higienizar as folhas, cortar o tomate em gomos e a cebola em rodelas finas.'],
  ['fc07', 'Batata frita',            'Guarnições', 3.5, 100, 30, [['i12', 6, 1.25], ['i08', 1, 1]], 'Descascar, cortar em palito, pré-fritar a 160 °C e finalizar a 180 °C na hora.'],
  ['fc08', 'Farofa da casa',          'Guarnições', 2.6, 40,  15, [['i09', 2, 1], ['i04', 0.5, 1], ['i13', 0.3, 1.1]], 'Dourar a linguiça e a cebola, juntar a farinha aos poucos mexendo sempre.']
].map(([id, nome, grupo, rende, porcao, tempo, itens, preparo]) => ({
  id, codigo: id.toUpperCase(), nome, grupo, rende, porcao, tempo, preparo, ativo: true,
  itens: itens.map(([i, qtd, fc]) => ({ insumo: i, qtd, fc }))
})));
// Custo de uma ficha (total e por kg pronto), sempre pelo custo médio atual dos insumos
const custoFicha = f => { const total = f.itens.reduce((a, it) => a + it.qtd * insumo(it.insumo).custo, 0); return { total, kg: f.rende ? total / f.rende : 0 }; };

/* ---------- Cardápio e produtos de venda ----------
   comp: [tipo 'ficha'|'insumo', id, quantidade por unidade vendida]
   Para produtos por kg a composição soma 1 kg (o "mix" do buffet).
   precos: por empresa (cada CNPJ pode praticar o seu) */
/* Parâmetros dos indicadores (grupo 6.4): tabela parametros, editada em Configurações › Parâmetros.
   Valem na hora em todas as telas (lidos a cada uso). Sem o banco, os valores de exemplo abaixo. */
const PARAMETROS_EXEMPLO = dadoComum('PARAMETROS', () => ({
  meta_cmv: { padrao: 35, grupos: { Buffet: 35, Marmitex: 35, Bebidas: 50 } },
  imposto: { padrao: 6, empresas: { emp1: 6.0, emp2: 6.0, emp3: 4.5 } },
  taxa_cartao: { valor: 2.4 },
  rateio_escritorio: { metodo: 'faturamento' }
}));
function param(id) {
  try { const r = casca().dadosBanco?.lista('parametros').find(x => x.id === id); if (r && r.valor) return r.valor; } catch {}
  return PARAMETROS_EXEMPLO[id] || {};
}
const numParam = (v, padrao) => (v === '' || v == null || isNaN(Number(v))) ? padrao : Number(v);
// % de imposto sobre a venda de cada empresa (empresa sem valor próprio usa o padrão)
const IMPOSTO_EMPRESA = new Proxy({}, { get: (o, k) => { const p = param('imposto'); return numParam(p.empresas?.[k], numParam(p.padrao, 6)); } });
const taxaCartao = () => numParam(param('taxa_cartao').valor, 2.4);     // % média das maquininhas
// CMV máximo desejado (% do preço) por grupo/categoria do produto; sem meta própria, o padrão
const META_CMV = new Proxy({}, { get: (o, g) => { const p = param('meta_cmv'); return numParam(p.grupos?.[g], numParam(p.padrao, 35)); } });
const metaCMV = p => META_CMV[p.grupo];
const metaCMVPadrao = () => numParam(param('meta_cmv').padrao, 35);   // meta geral (Início, DRE, CMV do período)
const rateioEscritorio = () => param('rateio_escritorio').metodo === 'igual' ? 'igual' : 'faturamento';
// Com o banco ligado, o cardápio real vem das tabelas produtos + produto_precos: a casca lê uma vez,
// antes de abrir as telas, e todas as abas usam a mesma lista. Os produtos fictícios abaixo só
// aparecem no modo demonstração (ou se a tabela ainda não foi publicada no banco).
const PRODUTOS_DO_BANCO = Array.isArray(dadoComum('PRODUTOS_BANCO', () => null));
// Composição de cada produto real (fichas/insumos por unidade vendida e perda do buffet): tabela produto_composicao,
// uma linha por produto ({ perda, comp }). O produto lê na hora (getter): mudou em qualquer tela, custo e margem acompanham.
const PRODUTO_COMPOSICAO = dadoComum('PRODUTO_COMPOSICAO', () => ({}));
const composicaoDe = id => PRODUTO_COMPOSICAO[id] || {};
// Linha do banco → produto das telas. Preço guardado por loja; precos[empresa] = preço da loja daquela empresa.
const produtoDoBanco = r => {
  const precosUn = {}, precos = {};
  (r.produto_precos || []).filter(x => !x.cancelado_em).forEach(x => { const un = x.unidades?.codigo; if (!un) return; precosUn[un] = Number(x.preco); if (UNIDADE_EMPRESA[un]) precos[UNIDADE_EMPRESA[un]] = Number(x.preco); });
  return { id: r.id, codigo: r.codigo, nome: r.nome, grupo: r.categoria, categoriaId: r.categoria_produto_id || null, un: r.vende_por, get perda() { return Number(composicaoDe(r.id).perda) || 0; }, get comp() { const c = composicaoDe(r.id).comp; return Array.isArray(c) ? c : []; }, precos, precosUn,
    convenio: !!r.convenio, ativo: !!r.ativo, catFin: r.categoria_financeira_id || null, ...('controla_estoque' in r ? { controlaEstoque: !!r.controla_estoque } : {}), atualizadoEm: r.atualizado_em, doBanco: true };
};
// Categoria financeira (receita) da venda de um produto: a do cadastro ou o padrão.
// É a única conta disso: DRE, relatórios e telas chamam esta função.
const CATEGORIA_VENDA_PADRAO = p => p.convenio ? '1.02' : '1.01';
function categoriaDaVenda(p, cats) {
  const lista = cats || [];
  return (p.catFin && lista.find(c => c.id === p.catFin)) || lista.find(c => c.tipo === 'receita' && c.codigo === CATEGORIA_VENDA_PADRAO(p))
    || { codigo: CATEGORIA_VENDA_PADRAO(p), nome: p.convenio ? 'Convênios PJ' : 'Vendas nas lojas', padrao: true };
}
// Depois de gravar: troca a lista de todas as abas de uma vez (mesmo objeto, as outras telas veem na hora)
function trocarProdutosBanco(linhas) {
  casca().__gsDados.PRODUTOS_BANCO = linhas;
  PRODUTOS_VENDA.splice(0, PRODUTOS_VENDA.length, ...linhas.map(produtoDoBanco));
}
const PRODUTOS_VENDA = dadoComum('PRODUTOS_VENDA', () => PRODUTOS_DO_BANCO ? dadoComum('PRODUTOS_BANCO').map(produtoDoBanco) : ([
  ['p01', 'Buffet livre por kg',      'Buffet',     'kg', 8, [['ficha', 'fc01', .22], ['ficha', 'fc02', .18], ['ficha', 'fc03', .12], ['ficha', 'fc04', .16], ['ficha', 'fc05', .06], ['ficha', 'fc06', .10], ['ficha', 'fc07', .10], ['ficha', 'fc08', .06]], { emp1: 89.90, emp2: 84.90, emp3: 79.90 }],
  ['p02', 'Grelhados por kg',         'Buffet',     'kg', 5, [['ficha', 'fc03', .6], ['ficha', 'fc04', .4]], { emp1: 119.90, emp2: 114.90, emp3: 109.90 }],
  ['p03', 'Marmitex P (500 g)',       'Marmitex',   'un', 0, [['ficha', 'fc01', .14], ['ficha', 'fc02', .1], ['ficha', 'fc04', .14], ['ficha', 'fc06', .05], ['ficha', 'fc07', .05], ['ficha', 'fc08', .02], ['insumo', 'i16', 1]], { emp1: 24.90, emp2: 22.90, emp3: 21.90 }],
  ['p04', 'Marmitex G (800 g)',       'Marmitex',   'un', 0, [['ficha', 'fc01', .22], ['ficha', 'fc02', .16], ['ficha', 'fc03', .12], ['ficha', 'fc04', .12], ['ficha', 'fc06', .06], ['ficha', 'fc07', .08], ['ficha', 'fc08', .04], ['insumo', 'i16', 1]], { emp1: 34.90, emp2: 32.90, emp3: 31.90 }],
  ['p05', 'Refrigerante lata 350 ml', 'Bebidas',    'un', 0, [['insumo', 'i14', 1]], { emp1: 6.00, emp2: 6.00, emp3: 5.50 }],
  ['p06', 'Suco natural (copo 300 ml)','Bebidas',   'un', 0, [['insumo', 'i15', .3]], { emp1: 7.00, emp2: 7.00, emp3: 6.50 }]
].map(([id, nome, grupo, un, perda, comp, precos]) => ({ id, codigo: id.toUpperCase(), nome, grupo, un, perda, comp: comp.map(([tipo, ref, qtd]) => ({ tipo, ref, qtd })), precos, ativo: true }))));
// Ao vivo: o cardápio mudou em qualquer tela ou computador (a casca já releu do banco) → refaz PRODUTOS_VENDA
// no MESMO objeto antes de a tela se redesenhar. Unidade nova ou CNPJ trocado também muda o preço por empresa.
if (PRODUTOS_DO_BANCO) window.addEventListener('message', e => {
  if (e.origin !== location.origin || e.data?.tipo !== 'dados' || !e.data.tabelas?.some(t => t === 'produtos' || t === 'unidades')) return;
  const linhas = casca().__gsDados?.PRODUTOS_BANCO;
  if (Array.isArray(linhas)) PRODUTOS_VENDA.splice(0, PRODUTOS_VENDA.length, ...linhas.map(produtoDoBanco));
});
// Custo de 1 unidade vendida (ou 1 kg), já com a perda/sobra do buffet
const custoProduto = p => p.comp.reduce((a, c) => a + c.qtd * (c.tipo === 'ficha' ? custoFicha(FICHAS.find(f => f.id === c.ref) || { itens: [] }).kg : insumo(c.ref).custo), 0) * (1 + (p.perda || 0) / 100);
// Margem de contribuição de um preço numa empresa (preço − custo − imposto − cartão)
const margemProduto = (p, emp) => {
  const preco = p.precos[emp] || 0, custo = custoProduto(p);
  const desp = preco * ((IMPOSTO_EMPRESA[emp] || 0) + taxaCartao()) / 100;
  return { preco, custo, desp, margem: preco - custo - desp, pct: preco ? (preco - custo - desp) / preco * 100 : 0, cmv: preco ? custo / preco * 100 : 0 };
};
// Preço sugerido para atingir um CMV desejado
const precoParaCMV = (custo, cmv) => cmv > 0 ? custo / (cmv / 100) : 0;

/* =====================================================================
   BLOCO 4 · RH (colaboradores, lançamentos, adiantamento, folha, 13º, férias)
   Nomes inventados; nenhum CPF. As contas da folha ficam em folha.js.
   ===================================================================== */
const COMPETENCIA_ATUAL = hojeISO().slice(0, 7);          // AAAA-MM
const compAnterior = c => { const [a, m] = c.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };
const nomeComp = c => { const [a, m] = c.split('-'); return `${m}/${a}`; };

const CARGOS = { cozinheiro: 'Cozinheiro(a)', aux_cozinha: 'Auxiliar de cozinha', atendente: 'Atendente de salão', caixa: 'Operador(a) de caixa',
  acougueiro: 'Açougueiro(a)', aux_acougue: 'Auxiliar de açougue', motorista: 'Motorista', gerente: 'Gerente administrativo', aux_adm: 'Auxiliar administrativo', comprador: 'Comprador(a)',
  diretoria: 'Diretoria', assist_financeiro: 'Assistente financeiro', gerente_loja: 'Gerente de loja', subgerente: 'Subgerente', lider_cozinha: 'Líder de cozinha',
  churrasqueiro: 'Churrasqueiro(a)', motoboy: 'Motoboy' };
// Cargo escrito de qualquer jeito (planilha, holerite do contador) → cargo do cadastro. Desconhecido fica como veio.
const CARGO_APELIDOS = { 'op de caixa': 'caixa', 'operador de caixa': 'caixa', 'operadora de caixa': 'caixa', caixa: 'caixa', cozinheira: 'cozinheiro', cozinheiro: 'cozinheiro',
  'ajud cozinha': 'aux_cozinha', 'ajudante de cozinha': 'aux_cozinha', 'aux cozinha': 'aux_cozinha', 'auxiliar de cozinha': 'aux_cozinha', acougueiro: 'acougueiro', 'assist financeiro': 'assist_financeiro',
  'assistente financeiro': 'assist_financeiro', 'sub gerente': 'subgerente', subgerente: 'subgerente', 'lider cozinha': 'lider_cozinha', 'lider de cozinha': 'lider_cozinha', churrasqueiro: 'churrasqueiro',
  motoboy: 'motoboy', comprador: 'comprador', diretoria: 'diretoria', diretor: 'diretoria', atendente: 'atendente', motorista: 'motorista',
  'gerente de restaurante': 'gerente_loja', 'gerente de loja': 'gerente_loja', 'auxiliar administrativo': 'aux_adm', 'auxiliar de acougue': 'aux_acougue' };
const cargoDe = (t, un) => {
  const k = normalizar(String(t).replace(/\((a|o|as|os)\)/gi, '')).replace(/[^a-z0-9]+/g, ' ').trim();
  if (k === 'gerente') return un === 'escritorio' ? 'gerente' : 'gerente_loja';
  const livre = String(t).replace(/\((a|o)\)/gi, '').trim().toLowerCase().replace(/(^|\s)\S/g, x => x.toUpperCase()).replace(/ (De|Da|Do|Das|Dos|E) /g, x => x.toLowerCase());
  return CARGO_APELIDOS[k] || Object.keys(CARGOS).find(x => normalizar(CARGOS[x]).replace(/[^a-z0-9]+/g, ' ').trim() === k || x === k) || livre.slice(0, 40);
};
// Com o banco ligado, os colaboradores (e feriados e turnos) vêm das tabelas do banco: a casca lê antes de abrir as
// telas e mantém a MESMA lista ao vivo para todas as abas (sistema.js · carregarRH). Os de baixo só no modo demonstração.
const RH_DO_BANCO = !!dadoComum('RH_BANCO', () => false);
const COLABORADORES = dadoComum('COLABORADORES', () => RH_DO_BANCO ? [] : [
  // matrícula, nome (inventado), cargo, unidade, admissão, salário, VT/dia, dependentes, turno, situação
  ['0101', 'Ana Paula Ribeiro',     'cozinheiro',  'loja1',      '2020-03-02', 2650, 10.6, 1, 'M', 'ativo'],
  ['0102', 'Bruno Henrique Lopes',  'aux_cozinha', 'loja1',      '2023-07-10', 1780, 10.6, 0, 'M', 'ativo'],
  ['0103', 'Carla Nunes Teixeira',  'caixa',       'loja1',      '2021-11-15', 1850, 0,    2, 'I', 'ativo'],
  ['0104', 'Diego Martins Alves',   'atendente',   'loja1',      '2026-10-20', 1720, 10.6, 0, 'T', 'ativo'],
  ['0201', 'Elaine Cristina Prado', 'cozinheiro',  'loja2',      '2019-05-06', 2700, 10.6, 0, 'M', 'ativo'],
  ['0202', 'Fábio Souza Ramos',     'aux_cozinha', 'loja2',      '2024-02-01', 1780, 10.6, 1, 'M', 'ferias'],
  ['0203', 'Gabriela Moura Lima',   'caixa',       'loja2',      '2022-08-22', 1850, 10.6, 0, 'I', 'ativo'],
  ['0204', 'Hugo Ferreira Dias',    'atendente',   'loja2',      '2025-04-14', 1720, 10.6, 0, 'T', 'ativo'],
  ['0301', 'Isabela Rocha Campos',  'cozinheiro',  'loja3',      '2022-01-10', 2650, 0,    1, 'M', 'ativo'],
  ['0302', 'João Victor Mendes',    'aux_cozinha', 'loja3',      '2025-09-01', 1780, 10.6, 0, 'M', 'ativo'],
  ['0303', 'Karina Almeida Costa',  'caixa',       'loja3',      '2023-03-20', 1850, 10.6, 3, 'I', 'afastado'],
  ['0304', 'Lucas Barbosa Pinto',   'atendente',   'loja3',      '2024-11-04', 1720, 10.6, 0, 'T', 'ativo'],
  ['0401', 'Marcos Antônio Silva',  'acougueiro',  'central',    '2018-06-11', 2950, 10.6, 2, 'M', 'ativo'],
  ['0402', 'Natália Gomes Freitas', 'aux_acougue', 'central',    '2024-06-03', 1900, 10.6, 0, 'M', 'ativo'],
  ['0403', 'Otávio Pereira Reis',   'motorista',   'central',    '2021-02-08', 2450, 0,    1, 'M', 'ativo'],
  ['0501', 'Patrícia Duarte Melo',  'gerente',     'escritorio', '2017-09-04', 5300, 0,    2, 'C', 'ativo'],
  ['0502', 'Rafael Tavares Cunha',  'aux_adm',     'escritorio', '2023-10-16', 2350, 10.6, 0, 'C', 'ativo'],
  ['0503', 'Sabrina Lopes Vieira',  'comprador',   'escritorio', '2022-05-09', 3150, 10.6, 1, 'C', 'ativo']
].map(([matricula, nome, cargo, unidade, admissao, salario, vt, dependentes, turno, situacao]) => ({
  id: 'c' + matricula, matricula, nome, cargo, unidade, empresa: UNIDADE_EMPRESA[unidade], admissao, salario, vt, optanteVT: vt > 0, dependentes, turno, situacao,
  jornada: '44h semanais', pix: '', ativo: situacao !== 'desligado',
  // exemplo de quem trabalha para as três lojas: rateio no cadastro (a conta do salário nasce dividida)
  rateio: matricula === '0502' ? [{ unidade: 'loja1', pct: 33.34 }, { unidade: 'loja2', pct: 33.33 }, { unidade: 'loja3', pct: 33.33 }] : null })));
const colab = id => COLABORADORES.find(c => c.id === id) || { nome: id, salario: 0 };

/* ---------- Lançamentos do mês (horas extras, faltas, consumo...) ---------- */
// qtd = horas ou dias; valor = R$ (eventos "valor")
const LANCAMENTOS = lancamento('LANCAMENTOS', () => {
  const r = []; let n = 1;
  if (RH_DO_BANCO) return r;   // colaboradores reais: nada de lançamento inventado
  const l = (comp, c, ev, qtd, valor, obs = '') => r.push({ id: 'l' + n++, comp, colab: 'c' + c, evento: ev, qtd, valor, obs, criadoEm: comp + '-25' });
  const ant = compAnterior(COMPETENCIA_ATUAL), at = COMPETENCIA_ATUAL;
  [[ant, 1], [at, 0.6]].forEach(([comp, k]) => {
    l(comp, '0101', '024', Math.round(12 * k), 0, 'Evento corporativo'); l(comp, '0201', '024', Math.round(8 * k), 0);
    l(comp, '0401', '024', Math.round(16 * k), 0, 'Recebimento de carga'); l(comp, '0401', '025', 6, 0, 'Feriado');
    l(comp, '0103', '006', 0, 120); l(comp, '0203', '006', 0, 120);
    l(comp, '0102', '559', 0, 64.5, 'Consumo no restaurante'); l(comp, '0204', '559', 0, 38.9);
    l(comp, '0304', '501', 1, 0, 'Falta sem atestado'); l(comp, '0302', '502', 2, 0);
  });
  l(COMPETENCIA_ATUAL, '0501', '030', 0, 500, 'Meta do trimestre');
  return r;
});

/* ---------- Adiantamento salarial (vale do dia 20) ---------- */
// Conferido nos holerites do contador: 40% do salário, pago no dia 20 (fim de semana/feriado: dia útil anterior),
// líquido arredondado para cima até o real inteiro (o centavo do arredondamento não é descontado depois)
const REGRA_ADIANTAMENTO = { pct: 40, dia: 20, minimoDiasCasa: 15, arredondar: true };
const ADIANTAMENTOS = dadoComum('ADIANTAMENTOS', () => RH_DO_BANCO ? [] : COLABORADORES.filter(c => c.admissao <= compAnterior(COMPETENCIA_ATUAL) + '-05' && c.situacao !== 'afastado')
  .map(c => ({ id: 'a' + c.id + compAnterior(COMPETENCIA_ATUAL), comp: compAnterior(COMPETENCIA_ATUAL), colab: c.id, valor: +(c.salario * REGRA_ADIANTAMENTO.pct / 100).toFixed(2), arred: +(Math.ceil(c.salario * REGRA_ADIANTAMENTO.pct / 100) - c.salario * REGRA_ADIANTAMENTO.pct / 100).toFixed(2), pagoEm: compAnterior(COMPETENCIA_ATUAL) + '-20' })));

/* ---------- Fechamentos da folha (uma linha por competência) ---------- */
// totais: foto do que foi fechado, por empresa, para comparar com a conta de agora
const FECHAMENTOS_FOLHA = dadoComum('FECHAMENTOS_FOLHA', () => []);
// Lançamentos, adiantamentos, fechamento e autorizações de consumo gravados no banco (casca: espelho-banco.js)
const FOLHA_NO_BANCO = !!dadoComum('FOLHA_BANCO', () => false);

/* ---------- 13º e férias ---------- */
// Vale-transporte por pessoa e mês de uso (tela RH › Vale-transporte): { comp, colab, unidade, status: lancado|aguardando|recusado|nao_recebe,
//   valorDia, dias, valor, justValorDia, motivo, descontoTipo: regra|valor|isento, desconto, descontoJust, vencimento, conta, gestorEm, gestorObs }
const VT_MES = dadoComum('VT_MES', () => []);
const PAGAMENTOS_13 = dadoComum('PAGAMENTOS_13', () => []);   // { colab, ano, parcela: 1|2, bruto, inss, irrf, liquido, pagoEm }
const FERIAS = dadoComum('FERIAS', () => RH_DO_BANCO ? [] : [
  { id: 'f1', colab: 'c0202', aquisitivo: '2025-02-01', inicio: diasDaqui(-6), dias: 30, abono: false, pagoEm: diasDaqui(-8) },
  { id: 'f2', colab: 'c0101', aquisitivo: '2024-03-02', inicio: '2025-07-01', dias: 30, abono: false, pagoEm: '2025-06-27' },
  { id: 'f3', colab: 'c0401', aquisitivo: '2024-06-11', inicio: '2025-08-04', dias: 20, abono: true, pagoEm: '2025-07-31' }
]);

/* ---------- Escala (turnos por dia) ---------- */
// Turnos, funcionamento das unidades, folgas, faltas e freelancers: regras e dados em escala.js.
// TURNOS[codigo] = [nome, 'entrada–saída'] (com o banco, vem de escala_turnos, ao vivo)
const TURNOS = dadoComum('TURNOS', () => ({ M: ['Manhã', '06:00–14:20'], I: ['Intermediário', '10:00–18:20'], T: ['Tarde', '14:00–22:20'], C: ['Comercial', '08:00–17:48'], F: ['Folga', ''] }));
const FERIADOS = dadoComum('FERIADOS', () => ({ '2026-11-15': 'Proclamação da República', '2026-11-20': 'Consciência Negra', '2026-12-25': 'Natal', '2027-01-01': 'Confraternização' }));

/* =====================================================================
   BLOCO 5 · PDV (vendas, NFC-e e caixas)
   As contas (total, NFC-e, saldo do caixa, indicadores) ficam em vendas.js.
   ===================================================================== */
// Quem opera o caixa de cada loja (o caixa da loja; se afastado, o primeiro ativo)
const operadorPadrao = un => { const ls = COLABORADORES.filter(c => c.unidade === un && c.situacao !== 'afastado');
  return (ls.find(c => c.cargo === 'caixa') || ls[0] || { nome: 'Operador' }).nome.split(' ')[0]; };
const LOJAS_PDV = ['loja1', 'loja2', 'loja3'];
const BANDEIRAS_EX = { deb: ['Visa', 'Mastercard', 'Elo'], cre: ['Visa', 'Mastercard', 'Elo', 'Amex'], vr: ['Alelo', 'Pluxee', 'Ticket', 'VR'] };

// Caixas (um por PDV e por turno): fundo de troco, sangrias/suprimentos e a conferência do fechamento
const CAIXAS = dadoComum('CAIXAS', () => []);
// Vendas dos últimos 8 dias + o almoço de hoje. Venda ao consumidor sai com NFC-e; ontem, na Loja 1,
// um consumo de funcionário (folha) e uma degustação (cortesia) para mostrar os outros tipos.
// Com o cardápio real (banco), não há vendas fictícias: elas eram de produtos que não existem mais.
const VENDAS = dadoComum('VENDAS', () => PRODUTOS_DO_BANCO ? [] : (() => {
  const r = [], num = {}; let n = 1;
  const formaSorteio = () => { const x = aleat(); return x < .35 ? 'cre' : x < .65 ? 'deb' : x < .87 ? 'pix' : x < .95 ? 'din' : 'vr'; };
  for (let d = -8; d <= 0; d++) {
    const data = diasDaqui(d), hoje = d === 0;
    LOJAS_PDV.forEach((un, ui) => {
      const empresa = UNIDADE_EMPRESA[un], cx = { id: `cx${un}${data}`, unidade: un, empresa, pdv: 1, operador: operadorPadrao(un),
        abertoEm: `${data}T10:30`, fundo: 200, movimentos: [], fechadoEm: null, conferencia: null };
      CAIXAS.push(cx);
      const qtd = Math.round((150 - ui * 25) * (new Date(data + 'T12:00').getDay() === 0 ? 1.3 : 1) * (0.85 + aleat() * 0.3));
      for (let k = 0; k < qtd; k++) {
        // hoje: só até a hora atual (depois das 11h), para nenhuma venda ficar "no futuro"
        const agoraMin = new Date().getHours() * 60 + new Date().getMinutes(), fim = hoje && agoraMin > 11 * 60 + 30 ? Math.min(240, agoraMin - 11 * 60 - 5) : 240;
        const min = 11 * 60 + Math.floor(aleat() * fim), hora = `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
        const itens = [], x = aleat(), prod = id => PRODUTOS_VENDA.find(p => p.id === id);
        const add = (id, qtdItem) => { const p = prod(id); itens.push({ prod: id, nome: p.nome, un: p.un, qtd: qtdItem, preco: p.precos[empresa] }); };
        if (x < .72) add('p01', +(0.32 + aleat() * 0.5).toFixed(3));
        else if (x < .82) add('p02', +(0.28 + aleat() * 0.35).toFixed(3));
        else add(aleat() < .55 ? 'p03' : 'p04', 1);
        if (aleat() < .33) add(aleat() < .65 ? 'p05' : 'p06', 1);
        const v = { id: 'v' + n++, unidade: un, empresa, pdv: 1, caixa: cx.id, operador: cx.operador, data, hora, itens, desconto: 0, cpf: aleat() < .2 ? 'informado' : '', pj: null,
          pagamentos: [], troco: 0, nota: null, canceladaEm: null };
        const tot = Math.round(itens.reduce((a, i) => a + i.qtd * i.preco, 0) * 100) / 100, f = formaSorteio();
        v.pagamentos = [{ forma: f, valor: f === 'din' ? Math.ceil(tot / 10) * 10 : tot }];
        if (BANDEIRAS_EX[f]) { const bs = BANDEIRAS_EX[f], y = aleat(); Object.assign(v.pagamentos[0], { bandeira: bs[y < .45 ? 0 : y < .8 ? 1 : y < .95 || bs.length < 4 ? 2 % bs.length : 3], nsu: String(100000 + (n * 7919) % 900000), aut: (n * 104729 % 999999).toString(36).toUpperCase().padStart(6, '0') }); }
        v.comandas = [k % 300 + 1]; if (itens.length > 1 && aleat() < .08) v.comandas.push((k + 150) % 300 + 1); v.troco = f === 'din' ? Math.round((Math.ceil(tot / 10) * 10 - tot) * 100) / 100 : 0;
        const ch = empresa + '|1'; num[ch] = (num[ch] || 4800) + 1;
        v.nota = { modelo: 65, serie: 1, numero: num[ch], chave: '', status: 'autorizada', protocolo: '135' + String(9e8 + n), emitidaEm: `${data}T${hora}`, transmitidaEm: `${data}T${hora}` };
        r.push(v);
      }
      // Fechamento dos dias anteriores (conferido sem diferença, 1 com quebra)
      if (!hoje) cx.fechadoEm = `${data}T16:10`;
    });
  }
  r.sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
  // Duas notas de hoje na Loja 2 ficaram em contingência (internet caiu) e ainda não subiram
  r.filter(v => v.unidade === 'loja2' && v.data === hojeISO()).slice(-2).forEach(v => { v.nota.status = 'contingencia'; v.nota.transmitidaEm = null; v.nota.protocolo = ''; });
  const ontem = r.filter(v => v.unidade === 'loja1' && v.data === diasDaqui(-1));
  const semNota = (v, extra) => Object.assign(v, { pagamentos: [], troco: 0, nota: null, cpf: '' }, extra);
  if (ontem.length > 20) {
    const f = semNota(ontem[10], { tipo: 'funcionario', colab: 'c0102' }), tot = Math.round(f.itens.reduce((a, i) => a + i.qtd * i.preco, 0) * 100) / 100;
    if (!LANCAMENTOS.some(l => l.venda === f.id)) LANCAMENTOS.push({ id: 'l' + f.id, comp: f.data.slice(0, 7), colab: f.colab, evento: '559', qtd: 0, valor: tot, obs: `Consumo na loja · Loja 1 ${f.data.split('-').reverse().join('/')} ${f.hora}`, venda: f.id, criadoEm: f.data });
    semNota(ontem[20], { tipo: 'cortesia', motivoCortesia: 'Degustação: cliente provou o prato novo antes de pesar', autorizadoPor: ontem[20].operador });
  }
  return r;
})());
// Chaves das notas de exemplo (depois de numerar)
VENDAS.forEach(v => { if (v.nota && !v.nota.chave) v.nota.chave = '35' + v.data.slice(2, 4) + v.data.slice(5, 7) + (EMPRESAS.find(e => e.id === v.empresa) || {}).cnpj + '65001' + String(v.nota.numero).padStart(9, '0') + (v.nota.status === 'contingencia' ? 9 : 1) + String(v.nota.numero * 7919 % 1e8).padStart(8, '0') + '0'; });
// Conferência dos caixas já fechados (contado = esperado; um com quebra de R$ 12,50)
CAIXAS.filter(c => c.fechadoEm && !c.conferencia).forEach((c, i) => {
  const vs = VENDAS.filter(v => v.caixa === c.id), por = {};
  vs.forEach(v => v.pagamentos.forEach(p => { por[p.forma] = Math.round(((por[p.forma] || 0) + p.valor) * 100) / 100; }));
  por.din = Math.round(((por.din || 0) - vs.reduce((a, v) => a + v.troco, 0)) * 100) / 100;
  const gaveta = Math.round((c.fundo + por.din) * 100) / 100, quebra = i === 4 ? -12.5 : 0;
  c.conferencia = { contado: { ...por, din: Math.round((gaveta + quebra) * 100) / 100 }, esperado: { ...por, din: gaveta }, diferenca: quebra, obs: quebra ? 'Troco dado a mais (operador avisado)' : '',
    fundoFica: 200, deposito: Math.round((gaveta + quebra - 200) * 100) / 100, fechadoPor: c.operador };
  const cts = vs.filter(v => v.tipo === 'cortesia' && !v.canceladaEm);
  c.conferencia.cortesias = { qtd: cts.length, valor: Math.round(cts.reduce((a, v) => a + v.itens.reduce((b, i) => b + i.qtd * i.preco, 0) - (v.desconto || 0), 0) * 100) / 100, vistoPor: null };
});

/* ---------- Taxas do contrato com a maquininha (por forma e bandeira) ----------
   Exemplo: a Gran Sabor confirma qual é a maquininha e as taxas do contrato. prazo = dias para cair. */
const TAXAS_CONTRATO = dadoComum('TAXAS_CONTRATO', () => [
  ['deb', 'Visa', 1.19, 1], ['deb', 'Mastercard', 1.19, 1], ['deb', 'Elo', 1.49, 1],
  ['cre', 'Visa', 2.89, 30], ['cre', 'Mastercard', 2.89, 30], ['cre', 'Elo', 3.19, 30], ['cre', 'Amex', 3.49, 30],
  ['vr', 'Alelo', 3.6, 15], ['vr', 'Pluxee', 3.6, 15], ['vr', 'Ticket', 3.6, 15], ['vr', 'VR', 3.6, 15]
].map(([forma, bandeira, taxa, prazo]) => ({ id: forma + '-' + bandeira, forma, bandeira, taxa, prazo, operadora: forma === 'vr' ? bandeira : 'Maquininha (exemplo)' })));

/* ---------- Comandas da balança ----------
   O cliente pesa o prato na balança e recebe uma comanda (cartão numerado). No caixa, uma ou várias
   comandas viram uma venda. As de hoje ficam aqui; as pagas apontam para a venda. */
const COMANDAS = lancamento('COMANDAS', () => {
  const r = [], hoje = hojeISO();
  if (PRODUTOS_DO_BANCO) return r;
  VENDAS.filter(v => v.data === hoje).forEach(v => (v.comandas || []).forEach((num, i) => {
    const [h, m] = v.hora.split(':').map(Number), ab = Math.max(0, h * 60 + m - 18);
    r.push({ id: `cm${v.unidade}${num}${v.id}`, numero: num, unidade: v.unidade, data: hoje, abertaEm: `${String(Math.floor(ab / 60)).padStart(2, '0')}:${String(ab % 60).padStart(2, '0')}`,
      itens: i === 0 ? v.itens.map(x => ({ ...x })) : [], status: 'paga', venda: v.id });
  }));
  // Clientes ainda comendo (comandas abertas)
  LOJAS_PDV.forEach((un, ui) => [301, 302, 303, 304, 305].slice(0, 5 - ui).forEach((num, k) => {
    const emp = UNIDADE_EMPRESA[un], p01 = PRODUTOS_VENDA.find(p => p.id === 'p01'), p05 = PRODUTOS_VENDA.find(p => p.id === 'p05');
    const itens = [{ prod: 'p01', nome: p01.nome, un: 'kg', qtd: +(0.35 + ((k * 37 + ui * 11) % 40) / 100).toFixed(3), preco: p01.precos[emp] }];
    if (k % 2 === 0) itens.push({ prod: 'p05', nome: p05.nome, un: 'un', qtd: 1, preco: p05.precos[emp] });
    const d = new Date(Date.now() - (10 + k * 7) * 60000);
    r.push({ id: `cm${un}${num}aberta`, numero: num, unidade: un, data: hoje, abertaEm: d.toTimeString().slice(0, 5), itens, status: 'aberta', venda: null });
  }));
  return r;
});

/* ---------- Extrato da operadora (importado na Conciliação de cartões) ---------- */
// { id, data, unidade, empresa, forma, bandeira, nsu, bruto, taxa, liquido, previsao, situacao: ''|'contestada'|'aceita', obs }
const EXTRATO_CARTOES = dadoComum('EXTRATO_CARTOES', () => []);
