# Gran Sabor — guia para o Claude

Sistema de gestão da Gran Sabor (LHMS · 3 lojas self-service por kg, central de carnes e escritório).
Tudo em português do Brasil: telas, mensagens, comentários, tabelas e commits. O Alexandre não é técnico:
explique em passos simples, clique a clique, e chame Pull Request de "pacote".

## Arquitetura (padrão Business: NOX + Venner + Drogarema)
- Telas em HTML + JS puro, sem build, publicadas no GitHub Pages. Instalável como aplicativo (PWA).
- `index.html` (login) e `sistema.html` (casca: topo, menu lateral, abas). Cada tela abre numa aba (iframe)
  e não recarrega ao trocar de aba.
- `pages/<tela>.html`: telas. `pages/em-construcao.html` cobre as que ainda não existem.
- `assets/js/menu.js`: mapa do menu (`MENU`) e das unidades (`UNIDADES`). Tela nova = preencher `arquivo`.
- `assets/js/config.js`: endereço e chave publishable do Supabase. Sem chave → modo demonstração.
- `assets/js/tela.js`: ajudas das telas (formatos BR, unidade escolhida, abrir outra tela).
- `assets/js/folha.js` (conta da folha) e `assets/js/vendas.js` (conta das vendas: total, NFC-e, caixa, indicadores): cada conta num lugar só.
- Cardápio real: tabelas `produtos` + `produto_precos` (preço por loja). A casca lê uma vez (`carregarProdutos` em sistema.js)
  e `exemplo.js` monta `PRODUTOS_VENDA` com elas; sem a tabela, ficam os produtos de exemplo. Dado real entra pela tela
  (botão "Importar planilha" da Saipos), nunca por migração.
- Financeiro no banco: `categorias_financeiras`, `contas_bancarias`, `contas_pagar`, `contas_receber`, `extrato_lancamentos`.
  `assets/js/dados-banco.js` (na casca) lê cada tabela uma vez, guarda para todas as abas e escuta `dados_versao` pelo Realtime
  (um gatilho por tabela sobe a versão a cada gravação); `assets/js/financeiro.js` converte, grava e importa (fluxo de caixa xlsx,
  extrato OFX/CSV/PDF; o PDF "Extrato por período" da Caixa é lido no navegador por `assets/js/extrato-pdf.js` (EPDF):
  texto pelo pdf.js ou, se for imagem, OCR Tesseract em português + 2ª leitura só dos números, e cada valor é confirmado pelo saldo da linha;
  devolve as mesmas chaves do CSV, então não duplica). Gravação com conferência: `update ... eq('atualizado_em', foto)`; se não voltou linha, alguém mudou antes.
  Tabela nova que precisa ser ao vivo: gatilho `subir_versao` + linha em `dados_versao` + entrada em `TABELAS_BANCO`.
- Produto × insumo: `produtos` = só o que se VENDE (cardápio, código da Saipos); `insumos` = o que se COMPRA (matéria-prima,
  revenda, embalagem, limpeza), código automático `I0001` bloqueado. `categorias_produto` (código sequencial próprio, uso
  venda/compra/ambos, `revisada` para a Fernanda, `pai_id` = grupo principal › subgrupo, dois níveis; nome e lista em
  `nomeCategoriaProduto`/`opcoesCategoriaProduto` de cadastro.js) agrupa os dois; o texto `categoria` é mantido pelo banco (gatilho) e renomear
  propaga. `insumo_codigos`: código de barras / código de cada fornecedor (marca) → um insumo interno, com fator de embalagem;
  o XML acha o insumo por ele. A casca (`carregarInsumos`) monta `INSUMOS` a partir do banco. Nada disso se apaga: inativa.
- RH e escala no banco: `colaboradores`, `escala_turnos`, `escala_funcionamento` (abre/fecha/mínimo por unidade e dia da semana),
  `escala_padrao` (folgas), `escala_dias` (troca, folga, falta, atestado), `feriados`, `freelancers`, `freela_diarias`.
  A casca (`carregarRH` em sistema.js) monta `COLABORADORES`, `TURNOS` e `FERIADOS` a partir do banco e refaz no mesmo objeto a cada mudança.
  Turno no cadastro do colaborador (Alexandre, 12/12/2026): um turno da Configuração OU "Horário manual (digitar)" com entrada e saída digitadas
  (gravadas em `escala_padrao.entrada/saida`; `colaboradores.turno` guarda o turno base). Digitar horário diferente do turno vira manual sozinho.
  `assets/js/escala.js` (ESC) é a regra da escala num lugar só (dia de cada pessoa, cobertura mínima, faltas, pagamento de freelancer);
  a folha desconta falta direto da escala (`ESC.faltasNoMes`), sem lançamento. `UNIDADE_EMPRESA` mora em menu.js.
  Colaboradores reais entram pela tela (Novo ou "Importar planilha"), nunca pelo repositório.
- Freelancers (tela RH › Freelancers, `pages/rh-freelancers.html`, pedido do Alexandre 12/12/2026): `assets/js/freelas.js` (FL) tem a regra num lugar só:
  ficha de contratação (documentos, termo), bloqueio, frequência alta (risco de vínculo, `FL.REGRA`, exemplo), avaliação, custo (`FL.custo(filtro)`)
  e pagamento (`FL.gerarPagamentos` → função do banco `gerar_pagamento_freela`: uma conta a pagar para uma ou mais diárias do mesmo freelancer e
  unidade, tudo ou nada, categoria 4.09 obrigatória). "Faltas e atestados" (`rh-faltas-freelas.html`) ficou só com faltas. Tela que chama
  `ESC.janelaDiaria` carrega freelas.js. Pesquisa ao digitar: `campoBusca(input, op)` em tela.js (lista com setas/Enter, item bloqueado
  aparece sem poder escolher, "+ Cadastrar novo"); freelancer pela lista `FL.itensBusca(unidade, dia)` (quem já trabalhou na unidade primeiro,
  "já na Loja X" se tem diária no dia); "Cobrindo quem" mostra primeiro quem está fora no dia e acerta motivo e horário. Usar campoBusca em
  todo campo de escolha com lista grande. Funcionário também faz freelance (Alexandre, 12/12/2026): todo colaborador ativo aparece na busca
  (id `col:<id>`, etiqueta "funcionário"); ao salvar, `FL.virarFreelancer` cria o cadastro de freelancer com nome, CPF e Pix dele (não repete: mesmo CPF ou nome).
  Três etapas (Alexandre, 12/12/2026), numa tela só (aba Diárias: botões de etapa no topo filtram com a contagem, cada linha mostra o botão da sua etapa; `etapaDe`/`acaoEtapa`): 1 Solicitações (`ESC.janelaDiaria`: unidade SEMPRE em branco e obrigatória, dia da execução, valor e
  `freela_diarias.forma_pagamento` banco|dinheiro obrigatórios; também no "Chamar freelancer" da Escala), 2 Confirmação (`FL.janelaConfirmar`: trabalhou/não veio,
  dia trabalhado, horário real, qualidade 1–5 e `previsao_pagamento` obrigatórias, `confirmado_em`; a previsão vira o vencimento da conta), 3 Pagamento (financeiro = quem abre `pagar`; a função do banco também exige
  `pode_alguma(['pagar'])`, mesma forma no grupo, conta com `forma` Pix/Dinheiro). Gerente cadastra só nome + Pix (`FL.janelaCadastroRapido`, nome novo digitado
  na solicitação também): `freelancers.cadastro_pendente` = true até o financeiro salvar a ficha com CPF e Pix; pendente ou banco sem Pix não paga.
  Voltar etapa e cancelar (12/12/2026): `FL.janelaVoltar` (confirmação → solicitação apaga confirmação e nota; pagamento → confirmação pela função
  `voltar_pagamento_freela`, só financeiro: cancela a conta em aberto com motivo e solta as diárias juntas), `FL.janelaCancelar` (motivo obrigatório,
  `ESC.apagar(t, atual, motivo)`). Diária PAGA não muda nada (`FL.janelaPaga` só leitura + gatilho `freela_diaria_paga_trava`). Botão "Histórico"
  (auditoria) só para quem tem `acesso_rescisao` (Fernanda e Alexandre).
- Folha do contador: `eventos_folha` (códigos do contador, tipo, incidências, categoria financeira, "revisado") e `holerites_contador`
  (um holerite por pessoa × mês × tipo, itens em jsonb). Entram pela tela RH › Holerites do contador › "Importar holerites (PDF)":
  `assets/js/holerites-pdf.js` (HPDF) lê a "Folha de Pagamento Analítica" no navegador (pdf.js) e confere cada holerite com o
  total impresso; a prévia mostra eventos novos, o que muda no cadastro (nome, cargo, admissão, salário, `matricula_contador`,
  `empresa_cnpj`, VT, filhos do salário-família, cargo de confiança, quebra de caixa) e os holerites.
  A folha calculada (folha.js) usa os MESMOS códigos do contador (`COD_FOLHA` em exemplo.js: 024 hora extra, 501 falta,
  559 consumo, 600 adiantamento, 770 INSS...) e as regras conferidas nos holerites reais (`FOLHA.PARAM`: INSS 2026 truncado
  por faixa, DSR = HE ÷ úteis × domingos e feriados, uniforme, gorjeta estimada, salário-família, arredondamento 299).
  Nome e (depois de "revisado") incidências vêm de `eventos_folha`. Mudou regra do contador: muda em `FOLHA.PARAM`.
- Lançamentos da folha no banco: `lancamentos`, `adiantamentos`, `fechamentos_folha`, `autorizacoes_consumo` (registro em
  `dados` jsonb). `assets/js/espelho-banco.js` (na casca, `criarEspelho`) espelha LANCAMENTOS/ADIANTAMENTOS/FECHAMENTOS_FOLHA/AUTORIZACOES_CONSUMO:
  as telas mexem na lista e avisam; a casca grava com conferência (inclusão, alteração e exclusão) e aplica o Realtime.
  Contas a pagar da folha (adiantamento, salários, INSS, FGTS) saem de `FOLHA.criarContas` com chave fixa (não duplica).
- Tudo o que era só memória agora é tabela (revisão 1.2, `TELAS_BANCO` em espelho-banco.js, mesmo formato `id` + `dados` jsonb):
  fornecedores, clientes_pj, centros, consumos_pj, fechamentos_pj, receber_outros, notas_entrada, compra_itens (mapa nota → itens),
  transferencias, estoque (id = insumo@local), fichas, pagamentos_13, taxas_contrato, extrato_cartoes, comandas, regra_consumo (mapa), produto_composicao (mapa).
  A tabela tem o MESMO nome do `avisarMudanca` da tela. Lista nova em memória = tabela nova na migração + entrada em `TELAS_BANCO`.
  Tela de cadastro sobre lista espelhada: `montarCadastro({ espelhado: true })` (some a etiqueta "exemplo" quando `TELAS_NO_BANCO`).
  Único no banco: índice parcial em `dados->>'cnpj'` (fornecedores, clientes_pj) e em unidade + código (centros), só não cancelados.
- Cadastros (revisão grupo 2): CNPJ/CPF com dígito conferido (`cnpjValido`, `cpfValido`, `erroDoc` em tela.js) e sem repetir.
  Nas telas a unidade é o `codigo` da tabela; loja = `tipo === 'loja'` (nunca pelo nome do código). Filtro de empresa só aparece quando a tela tem `escopo`
  (`barraFiltros({ empresa: false })`). Custo médio do insumo NÃO se digita: o XML grava `insumos.custo_medio` (média ponderada,
  com conferência). XML com fornecedor novo cadastra o fornecedor na mesma ação. Reimportar a Saipos só muda o nome (categoria só se
  estiver em "Sem categoria"; `vende_por` fica); sem 1.01/1.02 a importação para e sugere criá-las ali. Produto pertence à categoria
  pelo id (`categoriaId`). Categoria financeira do produto: no Editar e em lote (botão "Categoria financeira em lote" em Produtos de venda: vale para a lista filtrada, grava linha a linha com conferência). Categoria financeira: o banco dá o código (trava por grupo), usada não troca de tipo e 1.01/1.02 não se
  desativam (gatilho `categoria_financeira_proteger`).
- Notas de entrada pelo XML (revisão grupo 3, `pages/compras-xml.html`): a tela lê o XML e confere (modelo 55, saída do emitente,
  autorizada, destino pelo CNPJ REAL gravado nas unidades, nota repetida); todo item precisa de insumo e fator; forma de pagamento e
  parcelas (vencimento + valor somando a nota) são obrigatórias quando o XML não traz. A gravação é UMA função do banco, tudo ou nada:
  `lancar_nota_entrada(p)` grava nota (`notas_entrada`, chave e fornecedor+série+número únicos), itens (`nota_itens`, histórico tipado
  para indicadores), XML original (`notas_entrada_xml`), fornecedor (cadastra se novo), código do fornecedor/EAN + fator em
  `insumo_codigos`, estoque + `estoque_movimentos` (saldo e custo antes/depois), custo médio ponderado, contas a pagar por parcela ×
  categoria (`origem 'xml'`, chave `xml|nota|parcela|categoria`) e `compra_itens` (central). `cancelar_nota_entrada(id, motivo)` estorna
  tudo: contas em aberto canceladas, parcela paga vira acerto em contas a receber, estoque e custo voltam. Conta de origem `xml` não se
  cancela nem muda de valor em Contas a pagar: cancela-se a nota.
- Compra com RECIBO (fornecedor sem nota fiscal, pedido do Alexandre 12/12/2026): botão "+ Compra com recibo" na mesma tela. Fornecedor (campoBusca;
  novo cadastra na mesma ação, CPF/CNPJ opcional), nº do recibo (opcional), data, unidade, forma, vencimento e linhas insumo × qtd (unidade do insumo) ×
  unitário = total. UMA função do banco, `lancar_recibo_compra(p)`: mesma cadeia do XML (nota tipo `recibo` em `notas_entrada`, `nota_itens`, estoque,
  movimentos, custo médio, compra_itens) e UM título em contas a pagar (origem `xml`, chave `xml|nota|1`; mais de uma categoria = `rateio` na mesma conta).
  Repetido: fornecedor + nº (índice único); sem nº, mesma data e valor pede confirmação (erro P0002). Cancela-se como a nota (`cancelar_nota_entrada`).
  Foto: `assets/js/recibo-foto.js` (RFOTO) reduz a imagem (guardada em `notas_entrada_foto`) e lê por OCR só para PREENCHER; lido da foto exige marcar "Conferi".
- Pagar e receber (revisão grupo 4): pagamento só pela função `pagar_conta(p)` (conta bancária obrigatória, conferência por
  `atualizado_em`, desconto separado, juros/multa viram conta paga própria na categoria Juros bancários 9.05, pagamento parcial
  gera conta do saldo `...|saldo|n`; folha/férias/13º não aceitam parcial). Desfazer: `estornar_pagamento(id, motivo)` /
  `estornar_recebimento(id, motivo)`, histórico em `estornos_baixa`; conciliado no extrato não estorna. Gatilho `travar_conta_baixada`:
  conta paga/recebida não muda valor, data, conta nem categoria (só obs), e baixa nova exige conta bancária (menos origem `fluxo`).
  Títulos do PDV (`receber_outros`) e convênio PJ (`fechamentos_pj`, a partir do boleto) viram linhas de `contas_receber` pelo gatilho
  `titulo_para_receber` (chave `titulo|id` / `pj|id`; recebe-se e estorna-se NO TÍTULO, com `valorRecebido`, `conta`, `motivoEstorno`);
  recebido a menos vira conta paga de taxa (`...|taxa`, 9.03/9.02/9.08) SEM conta bancária (descontada na fonte: fora do saldo,
  do fluxo e da Conciliação; entra no Resultado). Histórico `hist|`, juros `|juros` e taxa `|taxa` não se estornam sozinhos (função recusa). Conta gerada por outra tela (xml, folha, pdv, pj) não muda
  valor/unidade/categoria em Contas a pagar. Nova conta (a pagar em fin-pagar e a receber em fin-receber, "+ Nova conta a receber", categoria de receita obrigatória; parcelas pelo `FIN.plano`): única, parcelada (divide o valor) ou repete (valor cheio; documento com o mês 12/2026 ou a data); frequência todo mês, semanal ou quinzenal (dia da semana escolhido), termina depois de N vezes ou numa data (máx. 120; `FIN.camposRepeticao`/`ligarRepeticao`/`erroPlano`); mais de um vencimento = série, `chave_importacao` 'serie|id|n', e na conta da série "Cancelar também as próximas" (`FIN.serieAbertas`/`cancelarVarias`, cada uma com conferência);
  competência (emissão) já vem igual ao mês do vencimento, acompanha o vencimento e avança com cada parcela; só a parcelada pode ficar
  toda num mês ("Todas no mês da competência"). Rateio: `contas_pagar.rateio` jsonb [{unidade_id, categoria_id, valor}] (soma = valor; categoria/unidade da
  conta = maior parte; gatilho `conta_pagar_rateio` confere e reparte na proporção no pagamento parcial; saldo leva o rateio). Quem soma por
  categoria ou unidade usa `FIN.partes(conta, total)` (DRE, CMV, fluxo, resumos). Com filtro de loja/empresa, conta rateada (ex.: salário de quem
  trabalha para as três lojas) mostra só a parte daquela loja (`valorNoFiltro` em fin-pagar, "parte de R$ total"; Início igual); o pagamento é um só, pelo total.
  Rateio do colaborador (pedido da Fernanda, 02/12/2026): `colaboradores.rateio` [{unidade_id, pct}] soma 100 (gatilho `colaborador_rateio`; cadastro em
  RH › Colaboradores, campos % por unidade; também em `colaboradores_basico`). Conta da folha nasce rateada: `FOLHA.partesColab`/`partesPessoas` → item
  `partes` em `FOLHA.criarContas` (holerite via `folha().partesUn`, adiantamento, 13º, VT, férias e guias; `rateioBanco` p/ insert direto). Conta à mão em
  Contas a pagar com favorecido = colaborador rateado (`colabRateado`) grava o rateio do cadastro. A unidade da folha na conta rateada vem da chave (`unidadeFolha`). DRE: chave Competência | Caixa (pago_em, valor_pago) e
  rastreio (clique no valor da categoria → lançamentos que formam o número). Datas: `FIN.somaMeses` (dia 31 → último dia do mês). Saldo da conta bancária:
  `FIN.saldoConta(id)` = saldo inicial (com data, digitado na conferência) + recebido − pago; tela Financeiro › Fluxo de caixa
  (`pages/fin-fluxo.html`) = realizado + previsto dia a dia, alimentado SÓ por contas a pagar e a receber (regra do Alexandre, 01/12/2026: sem importação de
  planilha, sem lançamento direto). Realizado pela data de LIQUIDAÇÃO (a mesma do extrato; diferente = etiqueta "data diferente" na Conciliação e pendência
  `fin-data-liq`); título vencido e não liquidado fica no dia do vencimento, em vermelho, pesando no saldo daquele dia (obriga liquidar ou mudar o vencimento).
  Histórico até 30/11/2026 (regra do Alexandre, 02/12/2026): a planilha "Fluxo de Caixa" da consultoria entra UMA vez pelo botão
  "Histórico até 30/11" do Fluxo de caixa (`assets/js/historico.js`, HIST): cada célula digitada antes de 01/12/2026 vira um título já
  liquidado (origem `fluxo`, chave `hist|loja|dia|...`, SEM conta bancária), recebimento na 1.01 (cliente "Consumidor final", forma = linha;
  Fiado é venda no dia em que entrou), pagamento com fornecedor genérico e a categoria da linha (`MAPA em historico.js`; CMV uma categoria por linha,
  pista × churrasco separados; a prévia deixa trocar). Somas/subtotais e colunas de total do mês não entram. Fica fora do saldo, do fluxo e da
  Conciliação; entra no Resultado e no CMV. O histórico de uma loja se cancela de uma vez (`marcar_cancelamento` aceita pago de origem
  `fluxo` sem conta). A partir de 01/12/2026 só lançamentos do sistema.
  Dezembro em diante, até o PDV funcionar (regra do Alexandre, 02/12/2026): contas a receber é uma coisa, fluxo de caixa é outra. A mesma planilha
  entra em Contas a receber pelo botão "Importar planilha (recebido do dia)" (`assets/js/receber-planilha.js`, RPLAN; lê com `HIST.ler(arq, de, ate)`):
  só o bloco RECEBIMENTO, de 01/12 até hoje, cada célula = título EM ABERTO (vencimento = dia, 1.01, "Consumidor final", forma = linha, origem `fluxo`,
  chave `plan|loja|dia|r|forma`, sem conta). Reimportar não duplica; em aberto com valor novo é ajustado; baixado com valor diferente só aparece na prévia.
  A baixa de contas a receber E a pagar em aberto é na Conciliação, pela linha do extrato (`baixar` em fin-conciliacao: data e conta do extrato,
  a pagar pelo `pagar_conta`). Conciliação 100% (regra do Alexandre, 12/12/2026): sem tolerância de data nem de centavo. Baixado = mesma data e
  mesmo valor do extrato; em aberto = mesmo valor (baixa na data do extrato). O parecido aparece com o que acertar (`problemas`: estornar a baixa,
  corrigir o valor) e não concilia; o automático só liga o único que bate (em aberto, com vencimento no dia do extrato). Nome (12/12/2026): o destinatário do extrato
  (favorecido + CPF/CNPJ mascarado) tem de conferir com o favorecido do título a pagar: `assets/js/nome-extrato.js` (NOMEX.divergencia, conta única usada
  pela Conciliação, pela aprovação e pelas Pendências; nome cortado em 18 letras, palavras genéricas fora, 1 letra trocada ok, cadastro com CPF/CNPJ manda).
  Diferente não entra no automático; à mão só com justificativa (`extrato_lancamentos.aprovacao` = pendente) e vai para Financeiro › Aprovação da conciliação
  (`pages/fin-aprov-conciliacao.html`, só quem tem a marca `acesso_rescisao`: Fernanda e Alexandre; gatilho `extrato_conciliacao_aprovacao` barra os outros).
  Recusar desfaz a ligação (motivo, `titulo_recusado`); ligar a outra conta ou desfazer zera a aprovação. A fila é calculada do dado de agora: corrigiu o favorecido, some. Aba "Títulos não baixados" lista o vencido sem baixa com "Achar no extrato".
  Tela no mapa da Drogarema (folha-drogarema/fluxo_caixa.html): Diário (dias do mês) | Mensal 12 meses nas colunas; Entradas e Pagamentos
  por grupo › categoria (clique no grupo abre), Saldo por conta bancária e saldo real + previsto. Toda célula e indicador é rastreável
  (`RASTRO`/`compor`: abre saldo inicial + títulos e confere com o valor da célula). Em aberto em dia sem banco vai para o próximo dia útil. Conciliação só liga conta paga/recebida NA MESMA conta bancária.
- Folha → financeiro por UNIDADE (revisão 4.11): salários, INSS, FGTS e IRRF (DARF) do holerite (`folha().porUnidade`), adiantamento
  (`adiantamento:comp:unidade`, categoria 4.02) e 13º (`13:ano:parcela:unidade:tipo`: 13º 4.08, FGTS 8% da parcela, INSS e IRRF na 2ª).
  Categoria pela tabela `FOLHA.CAT` (tipo → código do plano + nome) em `FOLHA.categoriaFolha`. Depois de pago, diferença vira acerto:
  conta separada (a mais a pagar) ou evento 600 na folha do mês seguinte (pago a mais) — folha em rh-holerite, férias em
  `PRAZOS.acertoFerias` (chave `ferias-acerto:id:n`). Eventos do contador: botão "Sugerir categorias" em RH › Eventos (regra pelo nome;
  não marca revisado).
- Pessoas e RH (revisão grupo 5): mês do holerite paga só os dias fora das férias (`salDias`; 001, 330 e 006 proporcionais) e o
  adiantamento é proporcional; o recibo de férias de verdade vem do CONTADOR: rh-ferias confronta com `holerites_contador` tipo `ferias`
  (`PRAZOS.confronto`/`usarContador`; pago vira acerto). Férias geram recibo + guias INSS (771), IRRF e FGTS (chave `ferias-<tipo>:id`,
  dia 20 do mês seguinte); rescisão gera TRCT + FGTS + INSS + IRRF (`rescisao-inss:`/`rescisao-irrf:`). Categoria das contas da folha:
  evento revisado em `eventos_folha` manda (`FOLHA.categoriaFolha(tipo, cats, codEvento)`), senão `FOLHA.CAT`. Holerite = recibo
  (`FOLHA.recibo`/`imprimirRecibos`, um por página); fechar a folha grava `recibos` (foto de cada pessoa) e mês fechado imprime a foto.
  VT: valor > 0 já é optante; desconto = mín(6% do salário dos dias, VT × dias trabalhados na escala). Falta: regra única `ESC.valeAusencia`.
  "Desligado" e demissão só pela rescisão (gatilho `colaborador_desligar_so_rescisao`, liberado por `gs.rescisao`). Banco barra lançamento
  em competência fechada (`lancamento_mes_aberto`). Cargo livre: sempre `CARGOS[c.cargo] || c.cargo`. Eventos novos do contador
  (forma horas/dias/valor) entram em Lançamentos (`FOLHA.codigosEventos`). Holerites do contador: liga por matrícula+CNPJ (ou CPF);
  nome é só sugestão (sem "atualizar"), desligado fora; ligação manual grava matrícula e CNPJ no cadastro; aba "Sistema × contador".
- Vale-transporte (tela RH › Vale-transporte, `pages/rh-vt.html`, estrutura da Drogarema): `vt_mes` (espelhada `VT_MES`, id `vt:mês:colab`), um registro
  por pessoa × MÊS DE USO (pago no último dia útil do mês anterior): recebe, valor/dia (cadastro; mudou = justificativa), dias (escala), desconto
  (regra 6% | valor | sem desconto, os dois com justificativa), status lancado/aguardando/recusado/nao_recebe. Diferença > 1 dia do mês anterior vai
  para a Fernanda (aba Aprovação; só quem tem `aprova_rh`). Lançado = conta a pagar da unidade (4.03, `FOLHA.CAT.vt`, chave `vt:mês:unidade:n`), ajustada até ser paga; paga trava.
  A folha desconta o 510 daqui (`FOLHA.descontoVT` → `registroVT`/`regraVT`); custo por colaborador usa o valor lançado. Rascunho no localStorage.
- Aprovação do RH (pacote 1 da revisão pela Drogarema, 02/12/2026): quem APROVA é a Fernanda, pela marca da pessoa `usuarios.aprova_rh`
  (liga-se só no Table Editor; `window.APROVA_RH` na casca; `pode_aprovar_rh()` no banco). A Michele faz o administrativo com a Sabrina
  (perfil `rh`: Pessoas e RH menos Rescisão). `assets/js/aprovacao.js` (APR) é a peça comum: `souAprovador`, justificativa (`curta` mín. 10,
  `fraca` + `dica` com exemplo), rascunho no localStorage (`APR.rascunho(chave)`), `FONTES` (cada tela que pede aprovação registra
  `pendentes()`), `irPara`/`aoIrPara` (Abrir já no mês e na aba de aprovação). Tela RH › Aprovações do RH (`pages/rh-aprovacoes.html`),
  regra `rh-aprovar` em Pendências/sino (vermelha para quem aprova). O banco barra decisão de quem não tem a marca (gatilho
  `aprovacao_rh_proteger`: gravar `gestorEm` ou tirar de `aguardando` para `lancado`). Tela nova com aprovação: entrada em `APR.FONTES`
  + `APR.VIGIAR` + gatilho `<tabela>_aprovacao` + `aprovacoes_rh` na regra de leitura da tabela.
- Inventário (tela Estoque › Inventário, `pages/est-inventario.html`): a contagem de cada unidade entra por planilha (.xlsx/.csv: Seção, Código,
  Item, Unidade, Quantidade, Observação; "Baixar modelo" gera com os insumos ativos). A prévia liga cada linha ao insumo (código ou nome) e o que
  não existe é cadastrado na mesma ação (categoria e categoria financeira sugeridas pela seção, editáveis). Gravação = UMA função do banco,
  `lancar_inventario(p)`: tabela `inventarios` (id + dados, um por unidade × data não cancelado), saldo do local = contado, diferença em
  `estoque_movimentos` (tipo `inventario`, `inventario_id`). `cancelar_inventario(id, motivo)` devolve os saldos (só o mais novo da unidade).
- Composição do produto (ficha técnica › produto): `produto_composicao` (mapa espelhado `PRODUTO_COMPOSICAO`, id = produto, `{ perda, comp }`).
  `produtoDoBanco` lê `comp`/`perda` por getter (mudou em outra tela, custo/CMV acompanham); edita-se no "Editar" do produto real.
- PDV no banco: `caixas` e `vendas` (registro inteiro em `dados` jsonb, colunas de busca calculadas). `assets/js/caixas-banco.js`
  (na casca) carrega CAIXAS/VENDAS antes das abas, grava o que as telas mudaram (ao ouvir `avisarMudanca('caixas'|'vendas')`)
  com conferência e aplica o Realtime no mesmo objeto. Um PDV só tem um caixa aberto (índice único). Início mostra "Caixas agora".
- Ao vivo em toda a casca (mesma dinâmica da Drogarema): `dados_versao` pelo Realtime + conferência das versões a cada 10 s
  (reserva se o Realtime cair, com faixa vermelha no topo). Tabela lida aos pedaços (`incremental`) anota cada linha apagada em
  `dados_apagados` (gatilho `anotar_apagada`) para sumir de todas as telas. Cardápio (`produtos`/`produto_precos`) e `unidades`
  também sobem versão; `dadosBanco.aoVivoExtra` relê o que não é lista simples. `vigiarDados` sempre vigia `unidades` também.
- Empresa = raiz do CNPJ (8 primeiros) gravado em cada unidade (`aplicarUnidadesBanco` em menu.js monta `UNIDADE_EMPRESA` e
  `EMPRESAS`); unidade sem CNPJ cai em "Sem CNPJ cadastrado". Os ids `emp1/2/3` só existem no modo demonstração.
- Sessão (`assets/js/sessao.js`, na casca): 15 min sem uso = sai (menos com a aba Frente de caixa aberta); 23:59 de Brasília
  todos saem, as abas fecham e o cache é renovado. `versao.txt`: TODO pacote troca o conteúdo (faixa azul "Atualizar agora").
- Perfis de acesso (`perfis` + `usuarios.perfil`/`telas_extra`; tela Configurações › Usuários e acessos, `pages/cfg-usuarios.html`):
  Gestor (todas), Financeiro, Caixa, Gerente, Compras. `minhas_telas()` no banco ('*' = todas); a casca (`aplicarAcessos` em
  sistema.js) filtra MENU/TELAS a partir de `MENU_COMPLETO` e refaz ao vivo. O bloqueio de verdade é no banco: regras RESTRITIVAS
  `<tabela>_perfil_*` com `pode_alguma(telas)`. Tela nova que lê/grava uma tabela = somar o id da tela na regra dessa tabela.
  Regra permissiva de gravação NUNCA só `usuario_ativo()`: também exige a tela (`pode_alguma`), igual à restritiva (migração
  20261203020000; a migração para se sobrar alguma). Conferir depois de tabela nova: `select * from regras_gravacao_sem_tela()` (vazio = certo).
  Sem tela de RH, `colaboradores` vem de `colaboradores_basico` (sem salário, CPF, Pix; view `security_invoker`, o recorte vem da função
  `privado.colaboradores_basico()`, esquema fora da API). View nova: sempre `security_invoker = true`; o que precisa passar por cima da RLS vai para função em `privado`. Rescisão segue só pela marca `acesso_rescisao`.
- Auditoria (grupo 8): tabela `auditoria` gravada SÓ pelo gatilho `auditar()` (<tabela>_auditoria, after insert/update em todas as tabelas
  menos auditoria/dados_versao/dados_apagados): quem, quando, tabela, registro, ação (incluiu/alterou/cancelou/pagou/recebeu/estornou/inativou)
  e só os campos que mudaram (`mudancas` {campo: [de, para]}, espelho compara dentro de `dados`). Imutável (gatilho). Ver só com `pode_rescisao()`.
  Tela Configurações › Auditoria (`pages/auditoria.html`) e botão "Histórico" (`verHistorico` em cadastro.js; montarCadastro já mostra).
  TABELA NOVA: criar também o gatilho `<tabela>_auditoria`.
- Indicadores (grupo 6): `parametros` (id = assunto, `valor` jsonb: meta_cmv {padrao, grupos}, imposto {padrao, empresas[raiz]}, taxa_cartao,
  rateio_escritorio {metodo 'faturamento'|'igual'}; tela Configurações › Parâmetros) lidos a cada uso por `param()` em exemplo.js
  (`IMPOSTO_EMPRESA`, `META_CMV`, `taxaCartao()`, `metaCMVPadrao()`, `rateioEscritorio()`). Item da venda grava `cat` e `custo` na hora
  (`VENDA.novoItem`/`carimbarItens`); CMV só sobre o que tem custo, sem ficha = null ("sem ficha", nunca 0%). `vendas_resumo(de, ate)` soma
  as vendas por mês no banco (mesmo formato de `VENDA.resumo`). `competencia` (dia 1) em contas a pagar/receber: quem grava manda,
  senão o gatilho `competencia_padrao` (folha/adiantamento pelo mês, 13º dezembro, férias, rescisão, XML pela emissão, resto vencimento).
  Telas `pages/resultado.html` (DRE gerencial por competência; escritório rateado entre as lojas pelo parâmetro, decisão 01/12/2026:
  proporcional ao faturamento) e `pages/cmv.html`.
- Pendências (grupo 9): `assets/js/pendencias.js` (PEND) é a lista única do que conferir (financeiro, caixa, RH, cadastros e os prazos
  do RH), calculada do dado de agora (corrigiu, some). Usam a mesma lista: tela Pendências (`pages/pendencias.html`, topo do menu, todos
  abrem), Início e o sino (contador vermelho; amarelo se não há vermelha; popup só com vermelha NOVA, `perigosVistos`). Cada um só vê a
  pendência de tela que abre (`telaLiberada` na casca). Regra nova = uma linha em `PEND.lista` + tabela em `PEND.VIGIAR`. Exemplos do sino só no modo demonstração.
- Banco: Supabase (projeto `sayplpvhnoeytfnkbvpm`, São Paulo). Migrações em `supabase/migrations/`,
  aplicadas pelo GitHub Actions no merge (segredos SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_ID, SUPABASE_DB_PASSWORD).

## Regras que não se quebram
- Nunca chave secreta (service_role / sb_secret) no repositório: o repositório é público.
- Nenhum dado pessoal ou real no repositório.
- Toda venda ao consumidor gera NFC-e no fechamento, pelo botão "Emitir NFC-e" do operador. Não existe venda ao consumidor sem nota.
  Não são venda ao consumidor (sem NFC-e, com documento próprio): convênio PJ (NF-e + boleto no fechamento do período),
  consumo de funcionário (desconto na folha, evento 559 do contador) e cortesia/degustação (alerta para a Fernanda no fechamento do caixa).
- Toda tabela nova: RLS ligado e políticas na mesma migração.
- Categoria financeira é obrigatória em todo lançamento que um dia vira entrada ou saída de dinheiro (contas a pagar e a receber,
  folha, férias, rescisão, freelancer, XML, venda). A venda leva a categoria do cadastro do produto (`categoriaDaVenda` em exemplo.js);
  a compra leva a do cadastro do insumo (XML dividido por categoria). Indicadores, resumos, DRE e relatórios somam por essa categoria.
  Plano: linha da DRE › grupo › categoria (`assets/js/plano-dre.js`); categoria do escritório é rateada entre as lojas (regra em aberto).
  A Gran Sabor começa do zero: não há controle antigo a migrar.
- Nada se exclui (regra do Alexandre, 30/11/2026): lançamento é CANCELADO (`cancelado_em`/`cancelado_por`/`motivo_cancelamento`,
  gatilho `marcar_cancelamento`), cadastro é INATIVADO (`ativo`/`situacao`). DELETE bloqueado em todas as tabelas (`bloquear_exclusao`).
  `dadosBanco.lista(t)` já vem sem os cancelados (estão em `dadosBanco.canceladas(t)`); a tela Configurações › Cancelados mostra todos.
  Regra "um por..." (índice único) vale só para os não cancelados. Tabela nova de lançamento: mesmas colunas e gatilho.
- Nunca push direto na `main`: ramo próprio + pacote; o Alexandre faz o merge.

## Dados sempre atualizados em toda a cadeia (lição da Drogarema, 08/11/2026)
**Regra obrigatória: toda tela é ao vivo.** Qualquer cadastro, edição, exclusão, valor ou texto alterado por um usuário
aparece na hora para todos os usuários e em todas as telas, contas, pagamentos e relatórios ligados àquele dado, sem botão
de atualizar e sem fechar a tela (usar Supabase Realtime ou equivalente). Nenhuma entrega é aceita sem testar isso com duas
telas abertas. Toda tabela nova entra na publicação `supabase_realtime` na mesma migração.

Na Drogarema uma tela aberta mostrava valor antigo e um pagamento saiu errado. Aqui, sempre:
- Cada dado mora num lugar só e cada conta é feita numa função só (hoje `exemplo.js`/`dadoComum`, depois o banco).
  Tela nenhuma guarda cópia própria nem número calculado congelado; derivado (custo, margem, saldo, líquido) é recalculado da origem.
- Quem grava avisa (`avisarMudanca('tabela')`) e toda tela que usa o dado se redesenha sozinha (`vigiarDados`),
  esperando a pessoa terminar de digitar. Com o banco: Supabase Realtime nas mesmas tabelas.
- Ação que gera efeito (pagar, receber, fechar período, emitir, gerar boleto/acerto, receber transferência) relê o dado
  na hora de confirmar (`mudouDesde`); se mudou desde que a janela abriu, não faz nada e mostra o valor novo.
- Uma ação alimenta a cadeia inteira de uma vez (ex.: XML → contas a pagar + estoque + custo médio → ficha → margem).
  Nada de "lançar depois em outra tela". Depois de pago, diferença vira acerto visível, nunca ajuste silencioso.
- Teste de toda entrega: alterar numa aba e conferir as outras abas abertas, e tentar confirmar com dado mudado.

## Visual (padrão para toda tela)
Clean, bordas finas, pouco espaço vazio. Cabeçalho numa linha; indicadores em faixa fina (`.kpis`), não em
cartões altos; listas e tabelas aparecem sem rolar. Alertas importantes em popup. Funciona no celular
(menu vira gaveta, telas em uma coluna). Valores 1.234,56, datas dd/mm/aaaa.

## Verificação
`node --check` nos JS alterados; abrir com `python3 -m http.server` e conferir no navegador (desktop e 390px).
