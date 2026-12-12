-- =====================================================================
-- Gran Sabor · compra com RECIBO (fornecedor que não emite nota fiscal) · 12/12/2026
-- Pedido do Alexandre: na tela Compras › Notas de entrada, um botão "Lançar recibo"
-- (fornecedor, produto, quantidade, valor unitário e total). Segue a MESMA cadeia do XML,
-- numa ação só (tudo ou nada), e pode levar a foto do recibo:
--   nota (notas_entrada, tipo 'recibo') + itens (nota_itens: histórico de preço) + estoque e
--   estoque_movimentos + custo médio do insumo + compra_itens (central) + fornecedor (cadastra se novo)
--   + UM título só em contas a pagar (é um fornecedor só): categoria de cada item vem do cadastro do
--   insumo; mais de uma categoria = a mesma conta com rateio por categoria (DRE, CMV e indicadores
--   somam por parte). Origem 'xml' e chave 'xml|<nota>|1': a conta não muda de valor em Contas a pagar,
--   a competência vem da data do recibo e o cancelamento é o mesmo da nota (cancelar_nota_entrada).
-- Foto: notas_entrada_foto (imagem reduzida, data URL), só leitura pelas telas.
-- =====================================================================

/* ---------- 1. Foto do recibo ---------- */
create table public.notas_entrada_foto (
  id              text primary key references public.notas_entrada (id),
  imagem          text not null check (imagem like 'data:image/%' and length(imagem) <= 3000000),
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid references auth.users (id) default auth.uid()
);
comment on table public.notas_entrada_foto is 'Foto do recibo de compra sem nota fiscal (imagem reduzida, data URL)';

create trigger notas_entrada_foto_atualizacao before update on public.notas_entrada_foto for each row execute function public.marcar_atualizacao();
create trigger notas_entrada_foto_sem_exclusao before delete on public.notas_entrada_foto for each row execute function public.bloquear_exclusao();
create trigger notas_entrada_foto_versao after insert or update on public.notas_entrada_foto for each statement execute function public.subir_versao();
create trigger notas_entrada_foto_auditoria after insert or update on public.notas_entrada_foto for each row execute function public.auditar();
insert into public.dados_versao (tabela) values ('notas_entrada_foto') on conflict (tabela) do nothing;
alter table public.notas_entrada_foto enable row level security;
revoke all on public.notas_entrada_foto from anon, authenticated;
create policy notas_entrada_foto_ver on public.notas_entrada_foto for select to authenticated
  using ((select public.usuario_ativo()) and (select public.pode_alguma(array['notas_entrada', 'pagar'])));
grant select on public.notas_entrada_foto to authenticated;
alter publication supabase_realtime add table public.notas_entrada_foto;

/* ---------- 2. Mesmo recibo não entra duas vezes (fornecedor + número, só os não cancelados) ---------- */
create unique index notas_entrada_recibo_unico on public.notas_entrada ((dados ->> 'fornecedor'), (dados ->> 'numero'))
  where cancelado_em is null and dados ->> 'tipo' = 'recibo' and coalesce(dados ->> 'numero', '') <> '';

/* ---------- 3. Lançar o recibo (tudo numa transação) ----------
   p: { fornecedor (id do cadastro) | fornNovo: { nome, doc }, numero, emissao, vencimento, forma, unidade (código), empresa, obs,
        repetidoOk (sem número: mesmo fornecedor, data e valor só entra com essa confirmação),
        itens: [{ insumo (uuid), nome, qtd (na unidade do insumo), vun, total }], foto (data URL, opcional) }
   Devolve o id da nota. */
create or replace function public.lancar_recibo_compra(p jsonb)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id      text := 'rc' || replace(gen_random_uuid()::text, '-', '');
  v_un      public.unidades;
  v_forn    text := nullif(trim(coalesce(p ->> 'fornecedor', '')), '');
  v_fnome   text;
  v_fdoc    text;
  v_emp     text := coalesce(p ->> 'empresa', '');
  v_num     text := left(trim(coalesce(p ->> 'numero', '')), 30);
  v_emissao date := nullif(p ->> 'emissao', '')::date;
  v_venc    date := nullif(p ->> 'vencimento', '')::date;
  v_forma   text := trim(coalesce(p ->> 'forma', ''));
  v_obs     text := left(trim(coalesce(p ->> 'obs', '')), 300);
  v_valor   numeric := 0;
  v_doc     text;
  it jsonb; ins public.insumos; n int := 0;
  v_q numeric; v_custo numeric; v_saldo numeric; v_cm numeric; v_novo_cm numeric; v_saldo_local numeric;
  v_cats jsonb := '{}'; v_itens jsonb := '[]'; v_rateio jsonb := '[]'; v_partes jsonb := '[]';
  cat record; v_maior uuid; v_ncat int;
begin
  if not public.pode_tela('notas_entrada') then
    raise exception 'Seu perfil não lança compras.' using errcode = '42501';
  end if;
  select * into v_un from public.unidades where codigo = p ->> 'unidade' and ativo;
  if not found then raise exception 'Escolha a unidade onde a mercadoria entrou.' using errcode = 'P0001'; end if;
  if v_un.tipo = 'escritorio' then raise exception 'O escritório não guarda mercadoria: escolha a central ou uma loja.' using errcode = 'P0001'; end if;
  if v_emissao is null then raise exception 'Informe a data do recibo.' using errcode = 'P0001'; end if;
  if v_emissao > current_date then raise exception 'A data do recibo não pode ser no futuro.' using errcode = 'P0001'; end if;
  if v_venc is null then raise exception 'Informe o vencimento (à vista: a data do pagamento).' using errcode = 'P0001'; end if;
  if v_forma = '' then raise exception 'Informe a forma de pagamento.' using errcode = 'P0001'; end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') = 0 then
    raise exception 'Informe ao menos um produto.' using errcode = 'P0001';
  end if;

  -- fornecedor: o do cadastro, ou um novo cadastrado agora (CPF/CNPJ opcional; mesmo documento ou mesmo nome = o que já existe)
  if v_forn is not null then
    select dados ->> 'nome', coalesce(dados ->> 'cnpj', '') into v_fnome, v_fdoc from public.fornecedores where id = v_forn and cancelado_em is null;
    if v_fnome is null then raise exception 'Fornecedor não encontrado: escolha de novo na lista.' using errcode = 'P0001'; end if;
  else
    v_fnome := left(trim(coalesce(p -> 'fornNovo' ->> 'nome', '')), 120);
    v_fdoc := regexp_replace(coalesce(p -> 'fornNovo' ->> 'doc', ''), '\D', '', 'g');
    if length(v_fnome) < 3 then raise exception 'Informe o nome do fornecedor.' using errcode = 'P0001'; end if;
    if v_fdoc <> '' and length(v_fdoc) not in (11, 14) then raise exception 'CPF/CNPJ do fornecedor incompleto.' using errcode = 'P0001'; end if;
    select id, dados ->> 'nome' into v_forn, v_fnome from public.fornecedores
     where cancelado_em is null and ((v_fdoc <> '' and dados ->> 'cnpj' = v_fdoc) or lower(trim(dados ->> 'nome')) = lower(v_fnome))
     order by (dados ->> 'cnpj' = v_fdoc) desc limit 1;
    if v_forn is null then
      v_forn := 'fx' || replace(gen_random_uuid()::text, '-', '');
      v_fnome := left(trim(p -> 'fornNovo' ->> 'nome'), 120);
      insert into public.fornecedores (id, dados) values (v_forn, jsonb_build_object('nome', v_fnome, 'cnpj', v_fdoc, 'categoria', 'Outros', 'prazo', '',
        'uf', '', 'empresas', jsonb_build_array(v_emp), 'ativo', true, 'contato', 'Cadastrado pelo recibo de compra' || coalesce(' nº ' || nullif(v_num, ''), '')));
    else
      select coalesce(dados ->> 'cnpj', '') into v_fdoc from public.fornecedores where id = v_forn;
    end if;
  end if;
  update public.fornecedores set dados = jsonb_set(dados, '{empresas}', coalesce(dados -> 'empresas', '[]') || jsonb_build_array(v_emp))
   where id = v_forn and v_emp <> '' and not coalesce(dados -> 'empresas', '[]') ? v_emp;

  select coalesce(sum(round((x ->> 'total')::numeric, 2)), 0) into v_valor from jsonb_array_elements(p -> 'itens') x;
  if v_valor <= 0 then raise exception 'O recibo está sem valor.' using errcode = 'P0001'; end if;

  -- repetido: com número, o índice único barra (também em dois computadores ao mesmo tempo); sem número, pede confirmação
  if v_num <> '' and exists (select 1 from public.notas_entrada where cancelado_em is null and dados ->> 'tipo' = 'recibo'
                             and dados ->> 'fornecedor' = v_forn and dados ->> 'numero' = v_num) then
    raise exception 'O recibo nº % deste fornecedor já foi lançado. Nada foi feito.', v_num using errcode = 'P0001';
  end if;
  if v_num = '' and not coalesce((p ->> 'repetidoOk')::boolean, false) and exists (select 1 from public.notas_entrada where cancelado_em is null
       and dados ->> 'tipo' = 'recibo' and dados ->> 'fornecedor' = v_forn and dados ->> 'emissao' = v_emissao::text and (dados ->> 'valor')::numeric = v_valor) then
    raise exception 'Já existe um recibo deste fornecedor nesta data com o mesmo valor. Se é outro recibo, marque a confirmação e lance de novo.' using errcode = 'P0002';
  end if;

  v_doc := left('Recibo ' || coalesce('nº ' || nullif(v_num, ''), to_char(v_emissao, 'DD/MM/YYYY')), 60);
  insert into public.notas_entrada (id, dados) values (v_id, '{}');

  for it in select * from jsonb_array_elements(p -> 'itens') loop
    n := n + 1;
    select * into ins from public.insumos where id = nullif(it ->> 'insumo', '')::uuid for update;
    if not found then raise exception 'Linha % (%): escolha o produto (insumo).', n, coalesce(it ->> 'nome', '') using errcode = 'P0001'; end if;
    v_q := round(coalesce((it ->> 'qtd')::numeric, 0), 4);
    v_custo := round(coalesce((it ->> 'total')::numeric, 0), 2);
    if v_q <= 0 then raise exception 'Linha % (%): informe a quantidade.', n, ins.nome using errcode = 'P0001'; end if;
    if v_custo <= 0 then raise exception 'Linha % (%): informe o valor.', n, ins.nome using errcode = 'P0001'; end if;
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
      v_novo_cm := round(v_custo / v_q, 4);
      v_saldo_local := null;
    end if;
    update public.insumos set custo_medio = v_novo_cm where id = ins.id;
    insert into public.estoque_movimentos (insumo_id, local, tipo, qtd, valor, saldo_depois, custo_antes, custo_depois, nota_id, documento)
      values (ins.id, v_un.codigo, 'entrada_nf', v_q, v_custo, v_saldo_local, v_cm, v_novo_cm, v_id, left(v_doc || ' · ' || v_fnome, 120));
    insert into public.nota_itens (nota_id, item, insumo_id, categoria_id, fornecedor_cnpj, emissao, unidade, descricao, un, qtd, valor_unit,
        valor_produto, custo_total, fator, qtd_estoque, custo_unit_estoque, controla_estoque)
      values (v_id, n, ins.id, ins.categoria_financeira_id, coalesce(v_fdoc, ''), v_emissao, v_un.codigo, left(coalesce(nullif(it ->> 'nome', ''), ins.nome), 200),
        ins.unidade, v_q, round(v_custo / v_q, 6), v_custo, v_custo, 1, v_q, round(v_custo / v_q, 4), ins.controla_estoque);
    v_cats := jsonb_set(v_cats, array[ins.categoria_financeira_id::text], to_jsonb(coalesce((v_cats ->> ins.categoria_financeira_id::text)::numeric, 0) + v_custo));
    v_itens := v_itens || jsonb_build_array(jsonb_build_object('n', n, 'nome', coalesce(nullif(it ->> 'nome', ''), ins.nome), 'insumo', ins.id, 'insumoNome', ins.nome,
      'un', ins.unidade, 'qtd', v_q, 'vun', round(v_custo / v_q, 4), 'total', v_custo, 'fator', 1, 'custo', v_custo, 'qtdEstoque', v_q, 'categoria', ins.categoria_financeira_id));
  end loop;

  -- UM título: categoria = a maior; mais de uma categoria = rateio por categoria (mesma unidade), soma = valor do recibo
  select count(*) into v_ncat from jsonb_each_text(v_cats);
  for cat in select key::uuid as id, value::numeric as v from jsonb_each_text(v_cats) order by value::numeric desc loop
    if v_maior is null then v_maior := cat.id; end if;
    v_partes := v_partes || jsonb_build_array(jsonb_build_object('unidade_id', v_un.id, 'categoria_id', cat.id, 'valor', round(cat.v, 2)));
  end loop;
  insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, forma, origem, chave_importacao, obs, rateio)
  values (v_un.id, v_maior, left(v_fnome, 120), v_doc, v_valor, v_venc, v_forma, 'xml', 'xml|' || v_id || '|1',
    left('Compra com recibo (sem nota fiscal)' || coalesce(': ' || nullif(v_obs, ''), ''), 500), case when v_ncat > 1 then v_partes end);

  if v_un.tipo = 'central' and jsonb_array_length(v_rateio) > 0 then
    insert into public.compra_itens (id, dados) values (v_id, v_rateio);
  end if;

  update public.notas_entrada set dados = jsonb_build_object('id', v_id, 'tipo', 'recibo', 'modelo', 'recibo', 'serie', 'REC', 'numero', v_num,
      'emissao', v_emissao, 'fornecedor', v_forn, 'fornNome', v_fnome, 'fornDoc', coalesce(v_fdoc, ''), 'empresa', v_emp, 'unidade', v_un.codigo,
      'valor', v_valor, 'forma', v_forma, 'parcelas', jsonb_build_array(jsonb_build_object('numero', '1', 'vencimento', v_venc, 'valor', v_valor)),
      'itens', v_itens, 'obs', v_obs, 'temFoto', coalesce(p ->> 'foto', '') <> '', 'situacao', 'lançada', 'lancadaEm', now())
   where id = v_id;
  if coalesce(p ->> 'foto', '') <> '' then
    insert into public.notas_entrada_foto (id, imagem) values (v_id, p ->> 'foto');
  end if;
  return v_id;
end;
$$;
revoke all on function public.lancar_recibo_compra(jsonb) from public, anon;
grant execute on function public.lancar_recibo_compra(jsonb) to authenticated;
