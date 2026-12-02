-- =====================================================================
-- Gran Sabor · inventário (tela Estoque › Inventário)
-- A contagem de cada loja entra pela tela (planilha .xlsx/.csv, uma linha por
-- item). Uma ação só, dentro do banco (tudo ou nada): cadastra o insumo que
-- ainda não existe (código I0001… automático), põe o saldo do local igual ao
-- contado e grava a diferença em estoque_movimentos (tipo 'inventario').
-- Nada se exclui: cancelar o inventário devolve os saldos de antes com um
-- movimento contrário (o histórico fica). Ao vivo pelo Realtime.
-- =====================================================================

/* ---------- 1. Tabela (mesmo formato das telas espelhadas: registro inteiro em "dados") ---------- */
create table public.inventarios (
  id                  text primary key check (length(id) between 1 and 120),
  dados               jsonb not null check (jsonb_typeof(dados) = 'object'),
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  atualizado_por      uuid references auth.users (id) default auth.uid(),
  cancelado_em        timestamptz,
  cancelado_por       uuid references auth.users (id),
  motivo_cancelamento text check (length(motivo_cancelamento) <= 300)
);
comment on table public.inventarios is 'Inventário (contagem de estoque) por unidade e data: itens contados, saldo antes e diferença · registro inteiro em dados';
create index inventarios_atualizado on public.inventarios (atualizado_em);
-- Um inventário por unidade e data (só entre os não cancelados)
create unique index inventarios_unidade_data on public.inventarios ((dados ->> 'unidade'), (dados ->> 'data')) where cancelado_em is null;

create trigger inventarios_atualizacao before update on public.inventarios for each row execute function public.marcar_atualizacao();
create trigger inventarios_cancelamento before update on public.inventarios for each row execute function public.marcar_cancelamento();
create trigger inventarios_sem_exclusao before delete on public.inventarios for each row execute function public.bloquear_exclusao();
create trigger inventarios_versao after insert or update on public.inventarios for each statement execute function public.subir_versao();
create trigger inventarios_auditoria after insert or update on public.inventarios for each row execute function public.auditar();
insert into public.dados_versao (tabela) values ('inventarios') on conflict (tabela) do nothing;

-- RLS: lê quem abre as telas de estoque; grava SÓ pelas funções abaixo (sem insert/update direto)
alter table public.inventarios enable row level security;
create policy inventarios_ver on public.inventarios for select to authenticated
  using ((select public.usuario_ativo()) and (select public.pode_alguma(array['inventario', 'posicao', 'movimentos', 'resultado'])));
revoke all on public.inventarios from anon, authenticated;
grant select on public.inventarios to authenticated;
alter publication supabase_realtime add table public.inventarios;

-- Movimento de estoque sabe de qual inventário veio
alter table public.estoque_movimentos add column inventario_id text references public.inventarios (id);
create index estoque_movimentos_inventario on public.estoque_movimentos (inventario_id) where inventario_id is not null;

/* ---------- 2. Lançar o inventário (tudo numa transação) ----------
   p: { unidade (código), data (aaaa-mm-dd), obs, arquivo,
        itens: [{ insumo (uuid) | novo: { nome, unidade, categoria_produto_id, categoria_financeira_id },
                  qtd (≥ 0, na unidade do insumo), secao, item (texto da planilha), obs }] }
   Devolve o id do inventário. */
create or replace function public.lancar_inventario(p jsonb)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id    text := 'inv' || replace(gen_random_uuid()::text, '-', '');
  v_un    public.unidades;
  v_data  date := (p ->> 'data')::date;
  v_doc   text;
  it jsonb; nv jsonb; ins public.insumos; n int := 0; v_novos int := 0;
  v_q numeric; v_antes numeric; v_dif numeric; v_ids uuid[] := '{}';
  v_itens jsonb := '[]';
begin
  if not public.pode_tela('inventario') then
    raise exception 'Seu perfil não lança inventário.' using errcode = '42501';
  end if;
  select * into v_un from public.unidades where codigo = p ->> 'unidade' and ativo;
  if not found then raise exception 'Escolha a unidade que foi contada.' using errcode = 'P0001'; end if;
  if v_un.tipo = 'escritorio' then raise exception 'O escritório não guarda mercadoria: escolha a central ou uma loja.' using errcode = 'P0001'; end if;
  if v_data is null then raise exception 'Informe a data da contagem.' using errcode = 'P0001'; end if;
  if v_data > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data da contagem não pode ser no futuro.' using errcode = 'P0001'; end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') = 0 then
    raise exception 'Inventário sem itens.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.inventarios where cancelado_em is null and dados ->> 'unidade' = v_un.codigo and dados ->> 'data' = v_data::text) then
    raise exception 'Já existe inventário de % em %. Para lançar de novo, cancele o anterior.', v_un.nome, to_char(v_data, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  v_doc := 'Inventário ' || to_char(v_data, 'DD/MM/YYYY');

  insert into public.inventarios (id, dados) values (v_id, jsonb_build_object('unidade', v_un.codigo, 'data', v_data::text, 'itens', '[]'::jsonb));

  for it in select * from jsonb_array_elements(p -> 'itens') loop
    n := n + 1;
    v_q := round((it ->> 'qtd')::numeric, 3);
    if v_q is null or v_q < 0 then raise exception 'Linha % (%): quantidade inválida.', n, it ->> 'item' using errcode = 'P0001'; end if;
    nv := it -> 'novo';
    if nullif(it ->> 'insumo', '') is not null then
      select * into ins from public.insumos where id = (it ->> 'insumo')::uuid for update;
      if not found then raise exception 'Linha % (%): insumo não encontrado.', n, it ->> 'item' using errcode = 'P0001'; end if;
    elsif jsonb_typeof(nv) = 'object' then
      -- insumo novo: se já existe com o mesmo nome (outra tela acabou de cadastrar), usa o existente
      select * into ins from public.insumos where lower(trim(nome)) = lower(trim(nv ->> 'nome')) for update;
      if not found then
        if coalesce(trim(nv ->> 'nome'), '') = '' then raise exception 'Linha %: insumo novo sem nome.', n using errcode = 'P0001'; end if;
        if not exists (select 1 from public.categorias_produto where id = (nv ->> 'categoria_produto_id')::uuid and ativo) then
          raise exception 'Linha % (%): escolha a categoria do insumo.', n, nv ->> 'nome' using errcode = 'P0001'; end if;
        if not exists (select 1 from public.categorias_financeiras where id = (nv ->> 'categoria_financeira_id')::uuid and ativo) then
          raise exception 'Linha % (%): escolha a categoria financeira do insumo.', n, nv ->> 'nome' using errcode = 'P0001'; end if;
        insert into public.insumos (codigo, nome, categoria_produto_id, unidade, categoria_financeira_id, controla_estoque)
          values ('', left(trim(nv ->> 'nome'), 80), (nv ->> 'categoria_produto_id')::uuid, coalesce(nullif(nv ->> 'unidade', ''), 'un'),
                  (nv ->> 'categoria_financeira_id')::uuid, true)
          returning * into ins;
        v_novos := v_novos + 1;
      end if;
    else
      raise exception 'Linha % (%): escolha o insumo ou cadastre um novo.', n, it ->> 'item' using errcode = 'P0001';
    end if;
    if ins.id = any(v_ids) then raise exception 'Linha % (%): o insumo % aparece duas vezes na contagem.', n, it ->> 'item', ins.nome using errcode = 'P0001'; end if;
    v_ids := v_ids || ins.id;
    -- o que se conta passa a controlar estoque
    if not ins.controla_estoque then update public.insumos set controla_estoque = true where id = ins.id; end if;

    -- saldo do local passa a ser o contado; a diferença vira movimento
    select coalesce((dados ->> 'saldo')::numeric, 0) into v_antes from public.estoque where id = ins.id::text || '@' || v_un.codigo and cancelado_em is null for update;
    v_antes := coalesce(v_antes, 0);
    v_dif := v_q - v_antes;
    insert into public.estoque as e (id, dados) values (ins.id::text || '@' || v_un.codigo,
      jsonb_build_object('insumo', ins.id::text, 'local', v_un.codigo, 'saldo', v_q, 'min', 0, 'consumo', 0))
    on conflict (id) do update set dados = jsonb_set(e.dados, '{saldo}', to_jsonb(v_q));
    if v_dif <> 0 then
      insert into public.estoque_movimentos (insumo_id, local, tipo, qtd, valor, saldo_depois, custo_antes, custo_depois, documento, inventario_id)
        values (ins.id, v_un.codigo, 'inventario', v_dif, round(v_dif * ins.custo_medio, 2), v_q, ins.custo_medio, ins.custo_medio, v_doc, v_id);
    end if;
    v_itens := v_itens || jsonb_build_object('insumo', ins.id::text, 'codigo', ins.codigo, 'nome', ins.nome, 'un', ins.unidade,
      'secao', left(coalesce(it ->> 'secao', ''), 80), 'item', left(coalesce(it ->> 'item', ''), 120), 'obs', left(coalesce(it ->> 'obs', ''), 200),
      'qtd', v_q, 'antes', v_antes, 'dif', v_dif, 'custo', ins.custo_medio, 'novo', jsonb_typeof(nv) = 'object');
  end loop;

  update public.inventarios set dados = jsonb_build_object('unidade', v_un.codigo, 'data', v_data::text, 'obs', left(coalesce(p ->> 'obs', ''), 300),
    'arquivo', left(coalesce(p ->> 'arquivo', ''), 120), 'origem', 'planilha', 'itens', v_itens, 'novos', v_novos) where id = v_id;
  return v_id;
end;
$$;

/* ---------- 3. Cancelar o inventário: os saldos voltam ao que eram (movimento contrário) ---------- */
create or replace function public.cancelar_inventario(p_id text, p_motivo text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare inv public.inventarios; it jsonb; v_un text; v_dif numeric; v_saldo numeric;
begin
  if not public.pode_tela('inventario') then
    raise exception 'Seu perfil não cancela inventário.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'Escreva o motivo do cancelamento.' using errcode = 'P0001'; end if;
  select * into inv from public.inventarios where id = p_id for update;
  if not found or inv.cancelado_em is not null then raise exception 'Inventário não encontrado ou já cancelado.' using errcode = 'P0001'; end if;
  v_un := inv.dados ->> 'unidade';
  if exists (select 1 from public.inventarios where cancelado_em is null and id <> inv.id and dados ->> 'unidade' = v_un
             and (dados ->> 'data' > inv.dados ->> 'data' or (dados ->> 'data' = inv.dados ->> 'data' and criado_em > inv.criado_em))) then
    raise exception 'Há um inventário mais novo desta unidade: cancele primeiro o mais novo.' using errcode = 'P0001';
  end if;
  for it in select * from jsonb_array_elements(inv.dados -> 'itens') loop
    v_dif := (it ->> 'dif')::numeric;
    if v_dif is null or v_dif = 0 then continue; end if;
    update public.estoque set dados = jsonb_set(dados, '{saldo}', to_jsonb(round(coalesce((dados ->> 'saldo')::numeric, 0) - v_dif, 3)))
      where id = (it ->> 'insumo') || '@' || v_un returning (dados ->> 'saldo')::numeric into v_saldo;
    insert into public.estoque_movimentos (insumo_id, local, tipo, qtd, valor, saldo_depois, custo_antes, custo_depois, documento, inventario_id)
      select i.id, v_un, 'inventario', -v_dif, round(-v_dif * i.custo_medio, 2), v_saldo, i.custo_medio, i.custo_medio,
             left('Cancelado: inventário ' || to_char((inv.dados ->> 'data')::date, 'DD/MM/YYYY'), 120), inv.id
        from public.insumos i where i.id = (it ->> 'insumo')::uuid;
  end loop;
  update public.inventarios set cancelado_em = now(), motivo_cancelamento = left(trim(p_motivo), 300) where id = inv.id;
end;
$$;

revoke all on function public.lancar_inventario(jsonb) from public, anon;
revoke all on function public.cancelar_inventario(text, text) from public, anon;
grant execute on function public.lancar_inventario(jsonb) to authenticated;
grant execute on function public.cancelar_inventario(text, text) to authenticated;
