-- =====================================================================
-- Freelancers em três etapas (pedido do Alexandre, 12/12/2026)
--   1. Solicitação (gerente da loja): unidade escolhida à mão, dia da
--      execução, valor e forma de pagamento (banco ou dinheiro).
--   2. Confirmação (loja): trabalhou, dia e qualidade do serviço.
--   3. Pagamento (financeiro): conta a pagar.
-- O gerente cadastra o freelancer só com nome e Pix: fica com
-- cadastro_pendente até o financeiro completar (CPF e Pix). Pagamento só
-- sai com cadastro completo, e só por quem abre Contas a pagar.
-- Tabelas já estão no ao vivo, com RLS e auditoria: aqui só colunas e a função.
-- =====================================================================

alter table public.freelancers
  add column if not exists cadastro_pendente boolean not null default false;
comment on column public.freelancers.cadastro_pendente is 'Cadastro feito na loja (só nome e Pix): o financeiro completa CPF e documentos antes de pagar';

alter table public.freela_diarias
  add column if not exists forma_pagamento text check (forma_pagamento in ('banco', 'dinheiro')),
  add column if not exists confirmado_em   timestamptz;
comment on column public.freela_diarias.forma_pagamento is 'Forma combinada na solicitação: banco (Pix) ou dinheiro';
comment on column public.freela_diarias.confirmado_em is 'Quando a loja confirmou se trabalhou (etapa 2)';

create or replace function public.gerar_pagamento_freela(
  p_diarias uuid[], p_fotos timestamptz[], p_vencimento date, p_categoria uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_n int; v_fl uuid; v_un uuid; v_total numeric(14, 2); v_conta uuid := gen_random_uuid();
  v_nome text; v_pix text; v_datas text; v_forma text; v_pend boolean;
begin
  if not public.usuario_ativo() then raise exception 'Usuário sem acesso'; end if;
  -- etapa 3 é do financeiro: só quem abre Contas a pagar
  if not public.pode_alguma(array['pagar']) then raise exception 'Só o financeiro (Contas a pagar) gera o pagamento do freelancer'; end if;
  if p_diarias is null or cardinality(p_diarias) = 0 or cardinality(p_diarias) <> cardinality(p_fotos) then
    raise exception 'Lista de diárias inválida';
  end if;
  if p_vencimento is null then raise exception 'Informe o vencimento'; end if;
  if p_categoria is null or not exists (select 1 from public.categorias_financeiras where id = p_categoria and tipo = 'despesa' and ativo) then
    raise exception 'Categoria financeira obrigatória (4.09 Freelancers)';
  end if;

  perform 1 from public.freela_diarias where id = any (p_diarias) for update;

  select count(*), min(freelancer_id::text)::uuid, min(unidade_id::text)::uuid, sum(valor)
    into v_n, v_fl, v_un, v_total
    from public.freela_diarias d
    join unnest(p_diarias, p_fotos) as f(id, foto) on f.id = d.id
   where d.atualizado_em = f.foto and d.situacao = 'trabalhou' and d.conta_pagar_id is null and d.valor > 0 and d.cancelado_em is null;
  if v_n <> cardinality(p_diarias) then
    raise exception 'DIARIA_MUDOU' using hint = 'Uma ou mais diárias mudaram em outra tela, já têm pagamento ou não estão como "trabalhou".';
  end if;
  if (select count(distinct freelancer_id) from public.freela_diarias where id = any (p_diarias)) > 1
     or (select count(distinct unidade_id) from public.freela_diarias where id = any (p_diarias)) > 1
     or (select count(distinct coalesce(forma_pagamento, '')) from public.freela_diarias where id = any (p_diarias)) > 1 then
    raise exception 'Junte só diárias do mesmo freelancer, unidade e forma de pagamento';
  end if;
  select min(forma_pagamento) into v_forma from public.freela_diarias where id = any (p_diarias);
  if v_forma is null then raise exception 'Diária sem forma de pagamento (banco ou dinheiro): corrija a solicitação'; end if;

  select nome, coalesce(pix, ''), cadastro_pendente into v_nome, v_pix, v_pend from public.freelancers where id = v_fl;
  if v_pend then raise exception 'Cadastro pendente: o financeiro completa CPF e Pix do freelancer antes de pagar'; end if;
  if v_forma = 'banco' and btrim(v_pix) = '' then raise exception 'Pagamento pelo banco sem chave Pix no cadastro do freelancer'; end if;
  select string_agg(to_char(data, 'DD/MM'), ', ' order by data) into v_datas from public.freela_diarias where id = any (p_diarias);

  insert into public.contas_pagar (id, unidade_id, categoria_id, favorecido, documento, valor, vencimento, forma, obs, origem, chave_importacao)
  values (v_conta, v_un, p_categoria, left('Freelancer · ' || v_nome, 120),
          left(case when v_n = 1 then 'Diária ' else v_n || ' diárias ' end || v_datas, 60),
          v_total, p_vencimento, case v_forma when 'dinheiro' then 'Dinheiro' else 'Pix' end,
          left(v_nome || case when v_pix <> '' then ' · Pix ' || v_pix else '' end || ' · ' || v_datas, 500),
          'freela', 'freela:' || v_conta);

  update public.freela_diarias set conta_pagar_id = v_conta where id = any (p_diarias);
  return v_conta;
end;
$$;
revoke all on function public.gerar_pagamento_freela(uuid[], timestamptz[], date, uuid) from public, anon;
grant execute on function public.gerar_pagamento_freela(uuid[], timestamptz[], date, uuid) to authenticated;
comment on function public.gerar_pagamento_freela is 'Etapa 3 (financeiro): uma conta a pagar (origem freela, categoria obrigatória, forma Pix/Dinheiro) para diárias trabalhadas do mesmo freelancer, unidade e forma; cadastro completo; tudo ou nada';
