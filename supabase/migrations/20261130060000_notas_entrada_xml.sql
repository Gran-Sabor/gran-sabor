-- =====================================================================
-- Gran Sabor · Notas fiscais de entrada pelo XML (revisão de 30/11/2026, grupo 3)
-- A nota entra INTEIRA numa ação só, dentro do banco (uma transação: ou
-- tudo, ou nada): nota com todos os itens e totais, XML original guardado,
-- fornecedor (cadastra se é novo), códigos do fornecedor no insumo (com o
-- fator de embalagem), contas a pagar por parcela e categoria, estoque com
-- histórico de movimentos, custo médio do insumo e itens para dividir a
-- compra da central. Cancelar a nota estorna toda a cadeia: contas em
-- aberto canceladas, parcela já paga vira acerto visível (a receber do
-- fornecedor), estoque e custo médio voltam. Nada se exclui.
--
-- Histórico para indicadores (pedido do Alexandre): nota_itens (preço de
-- compra por insumo, fornecedor, unidade e data) e estoque_movimentos (cada
-- entrada e saída, com custo antes e depois).
-- =====================================================================

/* ---------- 1. Tabelas de histórico ---------- */
create table public.nota_itens (
  id                  uuid primary key default gen_random_uuid(),
  nota_id             text not null references public.notas_entrada (id),
  item                int not null check (item > 0),
  insumo_id           uuid not null references public.insumos (id),
  categoria_id        uuid references public.categorias_financeiras (id),
  fornecedor_cnpj     text not null default '',
  emissao             date not null,
  unidade             text not null,
  codigo              text not null default '',
  ean                 text not null default '',
  descricao           text not null default '' check (length(descricao) <= 200),
  ncm                 text not null default '',
  cfop                text not null default '',
  un                  text not null default '',
  qtd                 numeric(14, 4) not null check (qtd > 0),
  valor_unit          numeric(16, 6) not null default 0,
  valor_produto       numeric(14, 2) not null default 0,
  desconto            numeric(14, 2) not null default 0,
  frete               numeric(14, 2) not null default 0,
  seguro              numeric(14, 2) not null default 0,
  outros              numeric(14, 2) not null default 0,
  ipi                 numeric(14, 2) not null default 0,
  icms_st             numeric(14, 2) not null default 0,
  custo_total         numeric(14, 2) not null check (custo_total >= 0),
  fator               numeric(14, 4) not null check (fator > 0),
  qtd_estoque         numeric(14, 4) not null check (qtd_estoque > 0),
  custo_unit_estoque  numeric(14, 4) not null default 0,
  controla_estoque    boolean not null default true,
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  atualizado_por      uuid references auth.users (id) default auth.uid(),
  cancelado_em        timestamptz,
  cancelado_por       uuid references auth.users (id),
  motivo_cancelamento text check (length(motivo_cancelamento) <= 300),
  unique (nota_id, item)
);
comment on table public.nota_itens is 'Itens das notas de entrada (histórico de compra por insumo: preço, fornecedor, unidade e data)';
create index nota_itens_insumo on public.nota_itens (insumo_id, emissao);
create index nota_itens_atualizado on public.nota_itens (atualizado_em);

create table public.estoque_movimentos (
  id              uuid primary key default gen_random_uuid(),
  insumo_id       uuid not null references public.insumos (id),
  local           text not null,
  tipo            text not null check (tipo in ('entrada_nf', 'estorno_nf', 'transferencia_saida', 'transferencia_entrada', 'perda', 'consumo', 'inventario', 'producao', 'ajuste')),
  qtd             numeric(14, 4) not null,                  -- + entra, − sai
  valor           numeric(14, 2) not null default 0,        -- valor da movimentação (custo)
  saldo_depois    numeric(14, 4),
  custo_antes     numeric(14, 4),
  custo_depois    numeric(14, 4),
  nota_id         text references public.notas_entrada (id),
  documento       text not null default '' check (length(documento) <= 120),
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid references auth.users (id) default auth.uid(),
  criado_por      uuid references auth.users (id) default auth.uid()
);
comment on table public.estoque_movimentos is 'Histórico de cada entrada e saída de estoque (nunca muda: o estorno é um movimento contrário)';
create index estoque_movimentos_insumo on public.estoque_movimentos (insumo_id, criado_em);
create index estoque_movimentos_atualizado on public.estoque_movimentos (atualizado_em);

create table public.notas_entrada_xml (
  id              text primary key references public.notas_entrada (id),
  chave           text not null default '',
  xml             text not null check (length(xml) <= 2000000),
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid references auth.users (id) default auth.uid()
);
comment on table public.notas_entrada_xml is 'XML original de cada nota de entrada (guardado como veio do fornecedor)';

-- Composição do produto de venda (ficha técnica e insumos por unidade vendida, perda do buffet): registro em "dados",
-- espelhado ao vivo como as outras listas (TELAS_BANCO). id = id do produto.
create table public.produto_composicao (
  id                  text primary key check (length(id) between 1 and 120),
  dados               jsonb not null check (jsonb_typeof(dados) = 'object'),
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  atualizado_por      uuid references auth.users (id) default auth.uid(),
  cancelado_em        timestamptz,
  cancelado_por       uuid references auth.users (id),
  motivo_cancelamento text check (length(motivo_cancelamento) <= 300)
);
comment on table public.produto_composicao is 'Composição de cada produto do cardápio (fichas/insumos e perda) · registro inteiro em dados';
create index produto_composicao_atualizado on public.produto_composicao (atualizado_em);

/* ---------- 2. Carimbos, nada se exclui, ao vivo, acesso ---------- */
do $$
declare t text;
begin
  foreach t in array array['nota_itens', 'estoque_movimentos', 'notas_entrada_xml', 'produto_composicao'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.marcar_atualizacao()', t || '_atualizacao', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.bloquear_exclusao()', t || '_sem_exclusao', t);
    execute format('create trigger %I after insert or update on public.%I for each statement execute function public.subir_versao()', t || '_versao', t);
    insert into public.dados_versao (tabela) values (t) on conflict (tabela) do nothing;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end $$;
create trigger nota_itens_cancelamento before update on public.nota_itens for each row execute function public.marcar_cancelamento();
create trigger produto_composicao_cancelamento before update on public.produto_composicao for each row execute function public.marcar_cancelamento();

-- Histórico: só leitura pelas telas (quem grava é a função do banco, abaixo)
create policy nota_itens_ver on public.nota_itens for select to authenticated using ((select public.usuario_ativo())
  and (select public.pode_alguma(array['notas_entrada', 'insumos', 'posicao', 'movimentos', 'ficha_tecnica', 'produtos', 'resultado', 'comparativo', 'pagar'])));
create policy estoque_movimentos_ver on public.estoque_movimentos for select to authenticated using ((select public.usuario_ativo())
  and (select public.pode_alguma(array['notas_entrada', 'posicao', 'movimentos', 'transferencias', 'perdas', 'inventario', 'resultado'])));
create policy notas_entrada_xml_ver on public.notas_entrada_xml for select to authenticated using ((select public.usuario_ativo())
  and (select public.pode_alguma(array['notas_entrada', 'pagar'])));
grant select on public.nota_itens, public.estoque_movimentos, public.notas_entrada_xml to authenticated;

create policy produto_composicao_ver on public.produto_composicao for select to authenticated using ((select public.usuario_ativo()));
create policy produto_composicao_incluir on public.produto_composicao for insert to authenticated with check ((select public.pode_alguma(array['produtos', 'ficha_tecnica'])));
create policy produto_composicao_alterar on public.produto_composicao for update to authenticated
  using ((select public.pode_alguma(array['produtos', 'ficha_tecnica']))) with check ((select public.pode_alguma(array['produtos', 'ficha_tecnica'])));
grant select, insert, update on public.produto_composicao to authenticated;

/* ---------- 3. Nota repetida não entra (nem em outro computador) ---------- */
create unique index notas_entrada_chave_unica on public.notas_entrada ((dados ->> 'chave'))
  where cancelado_em is null and coalesce(dados ->> 'chave', '') <> '';
create unique index notas_entrada_numero_unico on public.notas_entrada ((dados ->> 'emitCnpj'), (dados ->> 'serie'), (dados ->> 'numero'))
  where cancelado_em is null and coalesce(dados ->> 'emitCnpj', '') <> '';

-- Acerto do estorno de nota já paga entra em contas a receber (crédito com o fornecedor)
alter table public.contas_receber drop constraint if exists contas_receber_origem_check;
alter table public.contas_receber add constraint contas_receber_origem_check check (origem in ('tela', 'fluxo', 'pdv', 'pj', 'xml'));

/* ---------- 4. Lançar a nota (tudo numa transação) ----------
   p: { chave, numero, serie, modelo, emissao, emitCnpj, emitNome, emitUF, destCnpj, empresa, unidade (código),
        valor, forma, totais, pagamento, parcelas: [{numero, vencimento, valor}],
        itens: [{codigo, ean, nome, ncm, cfop, un, qtd, vun, total, desc, frete, seg, outro, ipi, st, insumo, fator}], xml }
   Devolve o id da nota. */
create or replace function public.lancar_nota_entrada(p jsonb)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id      text := 'ne' || replace(gen_random_uuid()::text, '-', '');
  v_un      public.unidades;
  v_forn    text;
  v_fnome   text;
  v_emp     text := coalesce(p ->> 'empresa', '');
  v_cnpj    text := coalesce(p ->> 'emitCnpj', '');
  v_emissao date := (p ->> 'emissao')::date;
  v_valor   numeric := round((p ->> 'valor')::numeric, 2);
  v_forma   text := trim(coalesce(p ->> 'forma', ''));
  it jsonb; ins public.insumos; n int := 0;
  v_q numeric; v_custo numeric; v_fator numeric; v_saldo numeric; v_cm numeric; v_novo_cm numeric; v_saldo_local numeric;
  v_cats jsonb := '{}'; v_itens jsonb := '[]'; v_rateio jsonb := '[]';
  v_ean text; v_cod text;
  parc jsonb; v_np int; k int := 0; v_base numeric; v_resto numeric; v_parte numeric; cat record; v_ncat int; j int;
begin
  if not public.pode_tela('notas_entrada') then
    raise exception 'Seu perfil não lança notas de entrada.' using errcode = '42501';
  end if;
  select * into v_un from public.unidades where codigo = p ->> 'unidade' and ativo;
  if not found then raise exception 'Escolha a unidade onde a mercadoria entrou.' using errcode = 'P0001'; end if;
  if v_un.tipo = 'escritorio' then raise exception 'O escritório não guarda mercadoria: escolha a central ou uma loja.' using errcode = 'P0001'; end if;
  if v_emissao is null or v_valor is null or v_valor <= 0 then raise exception 'Nota sem data de emissão ou sem valor.' using errcode = 'P0001'; end if;
  if v_forma = '' then raise exception 'Informe a forma de pagamento.' using errcode = 'P0001'; end if;

  -- repetida (o índice único garante também com dois computadores ao mesmo tempo)
  if coalesce(p ->> 'chave', '') <> '' and exists (select 1 from public.notas_entrada where cancelado_em is null and dados ->> 'chave' = p ->> 'chave') then
    raise exception 'Esta nota já foi lançada (mesma chave). Nada foi feito.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.notas_entrada where cancelado_em is null and dados ->> 'emitCnpj' = v_cnpj
             and dados ->> 'serie' = p ->> 'serie' and dados ->> 'numero' = p ->> 'numero') then
    raise exception 'Esta nota já foi lançada (mesmo fornecedor, série e número). Nada foi feito.' using errcode = 'P0001';
  end if;

  -- parcelas: obrigatórias, com vencimento, e somando o valor da nota
  if jsonb_typeof(p -> 'parcelas') is distinct from 'array' or jsonb_typeof(p -> 'itens') is distinct from 'array' then
    raise exception 'Nota sem itens ou sem parcelas.' using errcode = 'P0001';
  end if;
  v_np := jsonb_array_length(p -> 'parcelas');
  if v_np = 0 then raise exception 'Informe as parcelas (vencimento e valor).' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_array_elements(p -> 'parcelas') x where (x ->> 'vencimento') is null or coalesce((x ->> 'valor')::numeric, 0) <= 0) then
    raise exception 'Toda parcela precisa de vencimento e valor.' using errcode = 'P0001';
  end if;
  if abs((select sum(round((x ->> 'valor')::numeric, 2)) from jsonb_array_elements(p -> 'parcelas') x) - v_valor) > 0.01 then
    raise exception 'A soma das parcelas é diferente do valor da nota (R$ %). Ajuste as parcelas.', replace(to_char(v_valor, 'FM999999990.00'), '.', ',') using errcode = 'P0001';
  end if;
  if jsonb_array_length(coalesce(p -> 'itens', '[]')) = 0 then raise exception 'Nota sem itens.' using errcode = 'P0001'; end if;

  -- fornecedor: o do cadastro (pelo CNPJ) ou um novo, cadastrado agora
  select id, dados ->> 'nome' into v_forn, v_fnome from public.fornecedores where cancelado_em is null and dados ->> 'cnpj' = v_cnpj limit 1;
  if v_forn is null then
    v_forn := 'fx' || replace(gen_random_uuid()::text, '-', '');
    v_fnome := left(coalesce(nullif(trim(p ->> 'emitNome'), ''), 'Fornecedor ' || v_cnpj), 120);
    insert into public.fornecedores (id, dados) values (v_forn, jsonb_build_object('nome', v_fnome, 'cnpj', v_cnpj, 'categoria', 'Outros', 'prazo', '',
      'uf', left(coalesce(p ->> 'emitUF', ''), 2), 'empresas', jsonb_build_array(v_emp), 'ativo', true, 'contato', 'Cadastrado pelo XML da NF ' || (p ->> 'numero')));
  else
    update public.fornecedores set dados = jsonb_set(dados, '{empresas}', coalesce(dados -> 'empresas', '[]') || jsonb_build_array(v_emp))
     where id = v_forn and v_emp <> '' and not coalesce(dados -> 'empresas', '[]') ? v_emp;
  end if;

  -- a nota primeiro (os itens e movimentos apontam para ela); itens completos entram no fim
  insert into public.notas_entrada (id, dados) values (v_id, '{}');

  for it in select * from jsonb_array_elements(p -> 'itens') loop
    n := n + 1;
    select * into ins from public.insumos where id = (it ->> 'insumo')::uuid for update;
    if not found then raise exception 'Item % (%): escolha o insumo.', n, it ->> 'nome' using errcode = 'P0001'; end if;
    v_fator := (it ->> 'fator')::numeric;
    if v_fator is null or v_fator <= 0 then raise exception 'Item % (%): fator de embalagem precisa ser maior que zero.', n, it ->> 'nome' using errcode = 'P0001'; end if;
    v_q := round((it ->> 'qtd')::numeric * v_fator, 4);
    if v_q <= 0 then raise exception 'Item % (%): quantidade inválida.', n, it ->> 'nome' using errcode = 'P0001'; end if;
    -- custo real do item: produto − desconto + frete + seguro + outras despesas + IPI + ICMS-ST
    v_custo := round(coalesce((it ->> 'total')::numeric, 0) - coalesce((it ->> 'desc')::numeric, 0) + coalesce((it ->> 'frete')::numeric, 0)
             + coalesce((it ->> 'seg')::numeric, 0) + coalesce((it ->> 'outro')::numeric, 0) + coalesce((it ->> 'ipi')::numeric, 0) + coalesce((it ->> 'st')::numeric, 0), 2);
    if v_custo < 0 then v_custo := 0; end if;
    v_cm := ins.custo_medio;
    if ins.controla_estoque then
      select coalesce(sum(greatest((dados ->> 'saldo')::numeric, 0)), 0) into v_saldo from public.estoque where cancelado_em is null and dados ->> 'insumo' = ins.id::text;
      v_novo_cm := round((v_saldo * v_cm + v_custo) / (v_saldo + v_q), 4);
      insert into public.estoque as e (id, dados) values (ins.id::text || '@' || v_un.codigo,
        jsonb_build_object('insumo', ins.id::text, 'local', v_un.codigo, 'saldo', v_q, 'min', 0, 'consumo', 0))
      on conflict (id) do update set dados = jsonb_set(e.dados, '{saldo}', to_jsonb(round(coalesce((e.dados ->> 'saldo')::numeric, 0) + v_q, 3)))
      returning (dados ->> 'saldo')::numeric into v_saldo_local;
      v_rateio := v_rateio || jsonb_build_array(jsonb_build_array(ins.id::text, v_q));
    else
      v_novo_cm := round(v_custo / v_q, 4);   -- sem estoque (gás, limpeza): vale o último custo
      v_saldo_local := null;
    end if;
    update public.insumos set custo_medio = v_novo_cm where id = ins.id;
    insert into public.estoque_movimentos (insumo_id, local, tipo, qtd, valor, saldo_depois, custo_antes, custo_depois, nota_id, documento)
      values (ins.id, v_un.codigo, 'entrada_nf', v_q, v_custo, v_saldo_local, v_cm, v_novo_cm, v_id, left('NF ' || (p ->> 'numero') || ' · ' || coalesce(v_fnome, ''), 120));
    insert into public.nota_itens (nota_id, item, insumo_id, categoria_id, fornecedor_cnpj, emissao, unidade, codigo, ean, descricao, ncm, cfop, un, qtd, valor_unit,
        valor_produto, desconto, frete, seguro, outros, ipi, icms_st, custo_total, fator, qtd_estoque, custo_unit_estoque, controla_estoque)
      values (v_id, n, ins.id, ins.categoria_financeira_id, v_cnpj, v_emissao, v_un.codigo, coalesce(it ->> 'codigo', ''), coalesce(it ->> 'ean', ''), left(coalesce(it ->> 'nome', ''), 200),
        coalesce(it ->> 'ncm', ''), coalesce(it ->> 'cfop', ''), coalesce(it ->> 'un', ''), (it ->> 'qtd')::numeric, coalesce((it ->> 'vun')::numeric, 0),
        coalesce((it ->> 'total')::numeric, 0), coalesce((it ->> 'desc')::numeric, 0), coalesce((it ->> 'frete')::numeric, 0), coalesce((it ->> 'seg')::numeric, 0),
        coalesce((it ->> 'outro')::numeric, 0), coalesce((it ->> 'ipi')::numeric, 0), coalesce((it ->> 'st')::numeric, 0), v_custo, v_fator, v_q, round(v_custo / v_q, 4), ins.controla_estoque);
    v_cats := jsonb_set(v_cats, array[ins.categoria_financeira_id::text], to_jsonb(coalesce((v_cats ->> ins.categoria_financeira_id::text)::numeric, 0) + v_custo));
    v_itens := v_itens || jsonb_build_array(it - 'xml' || jsonb_build_object('n', n, 'custo', v_custo, 'qtdEstoque', v_q, 'insumoNome', ins.nome, 'categoria', ins.categoria_financeira_id));

    -- o código do fornecedor (e o código de barras) fica no cadastro do insumo, com o fator: a próxima nota já acha
    v_ean := case when coalesce(it ->> 'ean', '') ~ '^[0-9]{8,14}$' then it ->> 'ean' end;
    v_cod := nullif(trim(coalesce(it ->> 'codigo', '')), '');
    if v_cod is not null and v_cnpj ~ '^[0-9]{14}$' then
      update public.insumo_codigos set insumo_id = ins.id, fator = v_fator, unidade_compra = left(coalesce(nullif(it ->> 'un', ''), unidade_compra), 10)
       where ativo and fornecedor_cnpj = v_cnpj and lower(trim(codigo_fornecedor)) = lower(v_cod) and (insumo_id <> ins.id or fator <> v_fator);
      if not exists (select 1 from public.insumo_codigos where ativo and fornecedor_cnpj = v_cnpj and lower(trim(codigo_fornecedor)) = lower(v_cod)) then
        insert into public.insumo_codigos (insumo_id, fornecedor_cnpj, fornecedor_nome, codigo_barras, codigo_fornecedor, descricao, unidade_compra, fator)
        values (ins.id, v_cnpj, coalesce(v_fnome, v_cnpj), case when v_ean is not null and not exists (select 1 from public.insumo_codigos where ativo and codigo_barras = v_ean) then v_ean end,
          left(v_cod, 60), left(coalesce(it ->> 'nome', ''), 120), left(coalesce(nullif(it ->> 'un', ''), 'un'), 10), v_fator);
      end if;
    elsif v_ean is not null and not exists (select 1 from public.insumo_codigos where ativo and codigo_barras = v_ean) then
      insert into public.insumo_codigos (insumo_id, fornecedor_cnpj, fornecedor_nome, codigo_barras, descricao, unidade_compra, fator)
      values (ins.id, case when v_cnpj ~ '^[0-9]{14}$' then v_cnpj end, coalesce(v_fnome, 'Fornecedor'), v_ean, left(coalesce(it ->> 'nome', ''), 120), left(coalesce(nullif(it ->> 'un', ''), 'un'), 10), v_fator);
    end if;
  end loop;

  -- contas a pagar: uma por parcela e categoria (a categoria vem do cadastro de cada insumo), na proporção do custo dos itens;
  -- a última categoria leva a diferença dos centavos; nunca conta de R$ 0,00
  select sum(value::numeric), count(*) into v_base, v_ncat from jsonb_each_text(v_cats);
  for parc in select * from jsonb_array_elements(p -> 'parcelas') loop
    k := k + 1; v_resto := round((parc ->> 'valor')::numeric, 2); j := 0;
    for cat in select key::uuid as id, value::numeric as v from jsonb_each_text(v_cats) order by value::numeric desc loop
      j := j + 1;
      v_parte := case when j = v_ncat or v_base <= 0 then v_resto else least(v_resto, round((parc ->> 'valor')::numeric * cat.v / v_base, 2)) end;
      if v_parte > 0 then
        insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, forma, origem, chave_importacao, obs)
        values (v_un.id, cat.id, left(coalesce(v_fnome, p ->> 'emitNome', ''), 120), left('NF ' || (p ->> 'numero') || ' ' || k || '/' || v_np, 60), v_parte,
          (parc ->> 'vencimento')::date, v_forma, 'xml', 'xml|' || v_id || '|' || k || '|' || cat.id, 'Nota de entrada ' || (p ->> 'numero') || '/' || coalesce(p ->> 'serie', ''));
        v_resto := v_resto - v_parte;
      end if;
    end loop;
  end loop;

  -- compra da central: itens disponíveis para dividir entre as lojas
  if v_un.tipo = 'central' and jsonb_array_length(v_rateio) > 0 then
    insert into public.compra_itens (id, dados) values (v_id, v_rateio);
  end if;

  update public.notas_entrada set dados = (p - 'xml' - 'itens') || jsonb_build_object('id', v_id, 'fornecedor', v_forn, 'fornNome', v_fnome, 'empresa', v_emp,
      'unidade', v_un.codigo, 'valor', v_valor, 'itens', v_itens, 'situacao', 'lançada', 'lancadaEm', now())
   where id = v_id;
  if coalesce(p ->> 'xml', '') <> '' then
    insert into public.notas_entrada_xml (id, chave, xml) values (v_id, coalesce(p ->> 'chave', ''), p ->> 'xml');
  end if;
  return v_id;
end;
$$;
revoke all on function public.lancar_nota_entrada(jsonb) from public, anon;
grant execute on function public.lancar_nota_entrada(jsonb) to authenticated;

/* ---------- 5. Cancelar a nota: estorno de toda a cadeia ---------- */
create or replace function public.cancelar_nota_entrada(p_id text, p_motivo text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_nota public.notas_entrada; c public.contas_pagar; it public.nota_itens; ins public.insumos;
  v_canc int := 0; v_acertos int := 0; v_valor_acerto numeric := 0; v_saldo numeric; v_cm numeric; v_saldo_local numeric;
  v_motivo text := left(trim(coalesce(p_motivo, '')), 300);
begin
  if not public.pode_tela('notas_entrada') then
    raise exception 'Seu perfil não cancela notas de entrada.' using errcode = '42501';
  end if;
  if length(v_motivo) < 5 then raise exception 'Escreva o motivo do cancelamento.' using errcode = 'P0001'; end if;
  select * into v_nota from public.notas_entrada where id = p_id for update;
  if not found then raise exception 'Nota não encontrada.' using errcode = 'P0001'; end if;
  if v_nota.cancelado_em is not null then raise exception 'Esta nota já foi cancelada.' using errcode = 'P0001'; end if;

  -- contas: em aberto são canceladas; já paga continua paga e vira acerto visível (a receber do fornecedor)
  for c in select * from public.contas_pagar where chave_importacao like 'xml|' || p_id || '|%' and cancelado_em is null for update loop
    if c.pago_em is null then
      update public.contas_pagar set cancelado_em = now(), motivo_cancelamento = 'Nota cancelada: ' || v_motivo where id = c.id;
      v_canc := v_canc + 1;
    else
      insert into public.contas_receber (unidade_id, categoria_id, cliente, documento, forma, valor, vencimento, origem, chave_importacao, obs)
      values (c.unidade_id, c.categoria_id, c.favorecido, left('Estorno ' || c.documento, 60), c.forma, c.valor_pago, current_date, 'xml', 'estorno|' || c.id,
        left('Acerto: a nota foi cancelada (' || v_motivo || ') e esta parcela já tinha sido paga em ' || to_char(c.pago_em, 'DD/MM/YYYY') || '. Receber de volta ou abater do fornecedor.', 500));
      v_acertos := v_acertos + 1; v_valor_acerto := v_valor_acerto + c.valor_pago;
    end if;
  end loop;

  -- estoque e custo médio voltam (movimento contrário: o histórico fica)
  for it in select * from public.nota_itens where nota_id = p_id and cancelado_em is null order by item loop
    v_saldo_local := null;
    select * into ins from public.insumos where id = it.insumo_id for update;
    v_cm := ins.custo_medio;
    if it.controla_estoque then
      select coalesce(sum(greatest((dados ->> 'saldo')::numeric, 0)), 0) into v_saldo from public.estoque where cancelado_em is null and dados ->> 'insumo' = it.insumo_id::text;
      if v_saldo - it.qtd_estoque > 0 then
        update public.insumos set custo_medio = greatest(0, round((v_saldo * v_cm - it.custo_total) / (v_saldo - it.qtd_estoque), 4)) where id = it.insumo_id;
      end if;
      update public.estoque set dados = jsonb_set(dados, '{saldo}', to_jsonb(round(coalesce((dados ->> 'saldo')::numeric, 0) - it.qtd_estoque, 3)))
       where id = it.insumo_id::text || '@' || it.unidade returning (dados ->> 'saldo')::numeric into v_saldo_local;
    end if;
    insert into public.estoque_movimentos (insumo_id, local, tipo, qtd, valor, saldo_depois, custo_antes, custo_depois, nota_id, documento)
      values (it.insumo_id, it.unidade, 'estorno_nf', -it.qtd_estoque, -it.custo_total, v_saldo_local, v_cm, (select custo_medio from public.insumos where id = it.insumo_id),
        p_id, left('Cancelamento NF ' || coalesce(v_nota.dados ->> 'numero', '') || ': ' || v_motivo, 120));
    update public.nota_itens set cancelado_em = now(), motivo_cancelamento = v_motivo where id = it.id;
  end loop;

  update public.compra_itens set cancelado_em = now(), motivo_cancelamento = 'Nota cancelada' where id = p_id and cancelado_em is null;
  update public.notas_entrada set cancelado_em = now(), motivo_cancelamento = v_motivo,
         dados = dados || jsonb_build_object('situacao', 'cancelada') where id = p_id;
  return jsonb_build_object('contas_canceladas', v_canc, 'acertos', v_acertos, 'valor_acerto', v_valor_acerto);
end;
$$;
revoke all on function public.cancelar_nota_entrada(text, text) from public, anon;
grant execute on function public.cancelar_nota_entrada(text, text) to authenticated;
