/* =====================================================================
   Gran Sabor · nome-extrato.js — O NOME DO EXTRATO CONFERE COM O TÍTULO? (NOMEX)
   Regra do Alexandre (12/12/2026): a conciliação confronta o nome do destinatário
   que o banco mostra no extrato com o favorecido do título a pagar. Diferente
   (ex.: freelancer lançado no título e o Pix foi para a esposa) não concilia
   sozinho: só com justificativa, e fica aguardando a aprovação da Fernanda
   (tela Financeiro › Aprovação da conciliação).
   Uma conta só, usada pela Conciliação, pela tela de aprovação e pelas Pendências.
   - O banco corta o nome em 18 letras: a última palavra do extrato vale como começo.
   - Palavras genéricas (LTDA, COMERCIO, DISTRIBUIDORA, DA, DOS...) não contam.
   - Uma letra trocada (leitura do PDF) ainda confere em palavra de 5+ letras.
   - Nome muito comum (MARIA, JOSE, SILVA...) sozinho não basta: precisa de outra palavra.
   - Cadastro com CPF/CNPJ (colaborador, freelancer, fornecedor) com o mesmo nome do
     título: os dígitos visíveis do documento do extrato têm de bater; batendo, confere.
   Só conta a pagar (saída): recebimento de venda vem de cliente sem nome no título.
   ===================================================================== */
const NOMEX = (() => {
  const GENERICAS = new Set(('LTDA ME EPP EIRELI SA S A CIA COMERCIO COMERCIAL COM DISTRIBUIDORA DISTRIBUICAO DISTRIB INDUSTRIA IND ' +
    'SERVICOS SERVICO SERV ALIMENTOS ALIMENTICIOS ATACADO ATACADISTA VAREJO MERCADO SUPERMERCADO EMPRESA GRUPO DE DA DO DAS DOS E EM ' +
    'PARA COM PAGAMENTO PIX BOLETO TED DOC CONTA BANCO').split(' '));
  const COMUNS = new Set('MARIA JOSE JOAO ANA ANTONIO FRANCISCO CARLOS PAULO PEDRO LUCAS LUIZ LUIS SILVA SANTOS SOUZA SOUSA OLIVEIRA LIMA PEREIRA FERREIRA COSTA RODRIGUES ALVES GOMES RIBEIRO MARTINS CARVALHO'.split(' '));
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const palavras = s => norm(s).split(' ').filter(p => p.length >= 3 && !GENERICAS.has(p) && !/^\d+$/.test(p));
  const digitos = s => String(s || '').replace(/\D/g, '');
  // distância de edição até 1 (uma letra a mais, a menos ou trocada)
  function quase(a, b) {
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, dif = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++dif > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return dif + (a.length - i) + (b.length - j) <= 1;
  }
  // palavras do extrato que aparecem no título (a última do extrato pode estar cortada pelo banco)
  function comuns(ext, tit) {
    const e = palavras(ext), t = palavras(tit), ultima = norm(ext).split(' ').pop();
    return e.filter(p => t.some(q => quase(p, q) || (p === ultima && p.length >= 3 && q.startsWith(p))));
  }
  // Cadastros com documento, para conferir pelo CPF/CNPJ (cada lista pode não existir na tela)
  function cadastros() {
    const L = t => { try { return casca().dadosBanco?.lista(t) || []; } catch { return []; } };
    const colab = typeof COLABORADORES !== 'undefined' ? COLABORADORES : [], forn = typeof FORNECEDORES !== 'undefined' ? FORNECEDORES : [];
    return [
      ...colab.map(c => ({ nomes: [c.nome, c.nomeSocial], doc: c.cpf })),
      ...L('freelancers').map(c => ({ nomes: [c.nome], doc: c.cpf })),
      ...forn.map(f => ({ nomes: [f.nome, f.fantasia, f.razao, f.razaoSocial], doc: f.cnpj || f.doc }))
    ].filter(c => digitos(c.doc).length >= 11);
  }
  // Documento mascarado do extrato (***.123.456*** ou **123.456/0***) × documento completo do cadastro
  function docConfere(mascara, doc) {
    const m = String(mascara || ''), d = digitos(doc);
    if (!/\d{3}/.test(m) || !d) return null;
    if (d.length === 11) { const meio = digitos(m).slice(0, 6); return meio.length < 6 ? null : d.slice(3, 9) === meio; }
    if (d.length === 14) { const meio = digitos(m).slice(0, 7); return meio.length < 6 ? null : d.slice(2, 2 + meio.length) === meio; }
    return null;
  }
  /* Confere a linha do extrato `x` (favorecido, cpf_cnpj, valor) com o título a pagar `c` (favorecido).
     Devolve null quando confere (ou não há o que conferir) e, quando não confere, { texto, acao }. */
  function divergencia(x, c, tipo) {
    if (tipo !== 'pagar' && !(x && Number(x.valor) < 0)) return null;
    const ext = String(x?.favorecido || '').trim(), tit = String(c?.favorecido || '').trim();
    if (!ext) return null;                          // tarifa, boleto sem beneficiário: o banco não mostra nome
    const extTxt = `${ext}${x.cpf_cnpj ? ' (' + x.cpf_cnpj + ')' : ''}`;
    if (!tit) return { texto: `O título não tem favorecido; o extrato pagou ${extTxt}`, acao: 'Em Contas a pagar, preencha o favorecido com o nome de quem recebeu, ou concilie com justificativa (vai para a aprovação da Fernanda).' };
    // pelo cadastro: o favorecido do título é uma pessoa/empresa com documento
    const cad = cadastros().find(k => k.nomes.some(n => n && norm(n) === norm(tit)) || k.nomes.some(n => n && comuns(tit, n).length >= Math.min(2, palavras(tit).length)));
    const doc = cad ? docConfere(x.cpf_cnpj, cad.doc) : null;
    if (doc === true) return null;
    const iguais = comuns(ext, tit), forte = iguais.filter(p => !COMUNS.has(p));
    const confere = forte.length >= 1 || iguais.length >= 2;
    if (confere && doc !== false) return null;
    const texto = doc === false ? `CPF/CNPJ do extrato (${x.cpf_cnpj}) não é o do cadastro de ${tit}` : `Extrato pagou ${extTxt}; o título é de ${tit}`;
    return { texto, acao: 'Se o título está com o nome errado, corrija o favorecido em Contas a pagar. Se o pagamento foi mesmo para outra pessoa (ex.: esposa do freelancer), concilie com justificativa: vai para a aprovação da Fernanda.' };
  }
  return { divergencia, norm, palavras, comuns, docConfere };
})();
if (typeof module !== 'undefined') module.exports = NOMEX;
