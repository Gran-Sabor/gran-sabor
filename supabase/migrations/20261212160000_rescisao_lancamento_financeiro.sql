-- =====================================================================
-- Gran Sabor · Rescisão em duas telas (pedido do Alexandre, 12/12/2026)
--
--   · Projeção de rescisão (tela 'rescisao'): continua SÓ para quem tem a marca
--     usuarios.acesso_rescisao (Fernanda e Alexandre). Só simula, não grava.
--   · Rescisão (lançamento) (tela nova 'rescisao_lanc', perfil Financeiro):
--     lança o TRCT do contador (líquido, guia do FGTS, INSS e IRRF), dá baixa
--     no cadastro (desligado) e gera as contas a pagar, à vista ou parcelado.
--
-- O que muda no banco:
--   · rescisoes guarda os valores do TRCT lançados (liquido, guia_fgts, inss, irrf);
--   · rescisoes e as contas a pagar da rescisão (chave 'rescisao%') passam a ser
--     vistas por quem tem a marca OU a tela 'rescisao_lanc' OU Contas a pagar
--     (o financeiro paga essas contas);
--   · registrar_rescisao vira security definer (o financeiro não altera o cadastro
--     do colaborador por outra tela) e confere a marca OU a tela 'rescisao_lanc';
--   · desfazer_rescisao: mesma conferência;
--   · perfil Financeiro ganha a tela 'rescisao_lanc'.
-- Nada de dado real aqui: o repositório é público.
-- =====================================================================

/* ---------- Quem lança: marca da rescisão ou a tela de lançamento ---------- */
create or replace function public.pode_lancar_rescisao()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.pode_rescisao() or public.pode_tela('rescisao_lanc');
$$;
revoke all on function public.pode_lancar_rescisao() from public, anon;
grant execute on function public.pode_lancar_rescisao() to authenticated;

/* ---------- Valores do TRCT lançados ---------- */
alter table public.rescisoes
  add column if not exists liquido   numeric(14, 2) check (liquido >= 0),
  add column if not exists guia_fgts numeric(14, 2) check (guia_fgts >= 0),
  add column if not exists inss      numeric(14, 2) check (inss >= 0),
  add column if not exists irrf      numeric(14, 2) check (irrf >= 0);
comment on column public.rescisoes.liquido is 'Líquido do TRCT do contador, lançado na tela Rescisão (lançamento)';
comment on column public.rescisoes.guia_fgts is 'Guia do FGTS rescisório (com a multa) do TRCT do contador';

/* ---------- rescisoes: marca, tela de lançamento ou Contas a pagar ---------- */
drop policy if exists rescisoes_ver on public.rescisoes;
drop policy if exists rescisoes_incluir on public.rescisoes;
drop policy if exists rescisoes_alterar on public.rescisoes;
create policy rescisoes_ver on public.rescisoes for select to authenticated
  using ((select public.pode_rescisao()) or (select public.pode_tela('rescisao_lanc')) or (select public.pode_tela('pagar')));
create policy rescisoes_incluir on public.rescisoes for insert to authenticated
  with check ((select public.pode_rescisao()) or (select public.pode_tela('rescisao_lanc')));
create policy rescisoes_alterar on public.rescisoes for update to authenticated
  using ((select public.pode_rescisao()) or (select public.pode_tela('rescisao_lanc')))
  with check ((select public.pode_rescisao()) or (select public.pode_tela('rescisao_lanc')));

/* ---------- contas a pagar da rescisão: idem ---------- */
drop policy if exists contas_pagar_ver on public.contas_pagar;
drop policy if exists contas_pagar_incluir on public.contas_pagar;
drop policy if exists contas_pagar_alterar on public.contas_pagar;
create policy contas_pagar_ver on public.contas_pagar for select to authenticated
  using (public.usuario_ativo() and (coalesce(chave_importacao, '') not like 'rescisao%'
         or (select public.pode_rescisao()) or (select public.pode_tela('rescisao_lanc')) or (select public.pode_tela('pagar'))));
create policy contas_pagar_incluir on public.contas_pagar for insert to authenticated
  with check (public.usuario_ativo() and (coalesce(chave_importacao, '') not like 'rescisao%'
         or (select public.pode_rescisao()) or (select public.pode_tela('rescisao_lanc')) or (select public.pode_tela('pagar'))));
create policy contas_pagar_alterar on public.contas_pagar for update to authenticated
  using (public.usuario_ativo() and (coalesce(chave_importacao, '') not like 'rescisao%'
         or (select public.pode_rescisao()) or (select public.pode_tela('rescisao_lanc')) or (select public.pode_tela('pagar'))))
  with check (public.usuario_ativo() and (coalesce(chave_importacao, '') not like 'rescisao%'
         or (select public.pode_rescisao()) or (select public.pode_tela('rescisao_lanc')) or (select public.pode_tela('pagar'))));

/* ---------- Regra do perfil: a tela de lançamento lê as contas a pagar ---------- */
drop policy if exists contas_pagar_perfil_ler on public.contas_pagar;
create policy contas_pagar_perfil_ler on public.contas_pagar as restrictive for select to authenticated
  using ((select public.pode_alguma(array['adiantamento', 'cmv', 'comparativo', 'conciliacao', 'conciliacao_cartoes', 'contas_bancarias', 'decimo', 'vale_transporte',
    'dividas', 'escala', 'faltas_freelas', 'freelancers', 'faturamento_pj', 'fechamento_cx', 'ferias', 'fluxo', 'grupos_financeiros', 'holerites', 'notas_entrada',
    'orcamento', 'pagar', 'plano_contas', 'receber', 'rescisao', 'rescisao_lanc', 'resultado'])));

/* ---------- Lançar: os valores vêm do TRCT do contador (digitados na tela) ---------- */
create or replace function public.registrar_rescisao(
  p_colaborador   uuid,
  p_visto_em      timestamptz,
  p_tipo          text,
  p_aviso         text,
  p_data_aviso    date,
  p_data_saida    date,
  p_saldo_fgts    numeric,
  p_obs           text,
  p_liquido       numeric,
  p_guia_fgts     numeric,
  p_categoria     uuid,
  p_favorecido    text,
  p_vencimento    date,
  p_inss          numeric default 0,
  p_irrf          numeric default 0,
  p_cat_fgts      uuid default null,
  p_cat_inss      uuid default null,
  p_cat_irrf      uuid default null,
  p_parcelas      jsonb default null       -- [{ "vencimento": "aaaa-mm-dd", "valor": 0.00, "forma": "Pix|Boleto|FGTS" }]
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unidade uuid;
  v_id uuid := gen_random_uuid();
  v_conta uuid;
  v_fgts uuid;
  v_guia date := (date_trunc('month', p_data_saida) + interval '1 month 19 days')::date;   -- dia 20 do mês seguinte
  v_n int;
  v_soma numeric;
  v_p jsonb;
  v_i int := 0;
  v_id_parc uuid;
begin
  if not public.pode_lancar_rescisao() then
    raise exception 'Lançar rescisão é só para quem tem a tela Rescisão (lançamento).' using errcode = '42501';
  end if;
  if coalesce(p_liquido, -1) < 0 or coalesce(p_guia_fgts, -1) < 0 or coalesce(p_inss, 0) < 0 or coalesce(p_irrf, 0) < 0 then
    raise exception 'Informe os valores do TRCT (zero quando não houver).' using errcode = '23514';
  end if;
  if p_vencimento is null then raise exception 'Informe o vencimento.' using errcode = '23514'; end if;
  if (p_liquido > 0 and not exists (select 1 from public.categorias_financeiras where id = p_categoria and tipo = 'despesa' and ativo))
     or (p_guia_fgts > 0 and not exists (select 1 from public.categorias_financeiras where id = coalesce(p_cat_fgts, p_categoria) and tipo = 'despesa' and ativo)) then
    raise exception 'Cadastre a categoria financeira da rescisão: toda conta a pagar precisa de categoria.' using errcode = '23514';
  end if;
  if (p_inss > 0 and not exists (select 1 from public.categorias_financeiras where id = p_cat_inss and tipo = 'despesa' and ativo))
     or (p_irrf > 0 and not exists (select 1 from public.categorias_financeiras where id = p_cat_irrf and tipo = 'despesa' and ativo)) then
    raise exception 'Cadastre as categorias financeiras de INSS (4.05) e de tributos federais (2.04): toda conta a pagar precisa de categoria.' using errcode = '23514';
  end if;

  -- Parcelas: conferidas antes de gravar qualquer coisa
  v_n := coalesce(jsonb_array_length(p_parcelas), 0);
  if v_n > 0 then
    if v_n > 24 then raise exception 'No máximo 24 parcelas.' using errcode = '23514'; end if;
    select sum((x ->> 'valor')::numeric) into v_soma from jsonb_array_elements(p_parcelas) x;
    if abs(coalesce(v_soma, 0) - p_liquido) > 0.009 then
      raise exception 'As parcelas somam % e o líquido da rescisão é %: ajuste os valores.', v_soma, p_liquido using errcode = '23514';
    end if;
    if exists (select 1 from jsonb_array_elements(p_parcelas) x
                where (x ->> 'vencimento') is null or coalesce((x ->> 'valor')::numeric, 0) <= 0
                   or coalesce(x ->> 'forma', '') not in ('Pix', 'Boleto', 'FGTS')) then
      raise exception 'Cada parcela precisa de vencimento, valor maior que zero e forma (Pix, Boleto ou FGTS).' using errcode = '23514';
    end if;
  end if;

  perform set_config('gs.rescisao', 'on', true);
  update public.colaboradores
     set situacao = 'desligado', demissao = p_data_saida
   where id = p_colaborador and atualizado_em = p_visto_em and situacao <> 'desligado'
  returning unidade_id into v_unidade;
  perform set_config('gs.rescisao', '', true);
  if v_unidade is null then
    raise exception 'O cadastro deste colaborador mudou em outra tela (ou ele já foi desligado). Nada foi gravado: confira e tente de novo.'
      using errcode = 'P0001';
  end if;

  insert into public.rescisoes (id, colaborador_id, tipo, aviso, data_aviso, data_saida, saldo_fgts, obs, liquido, guia_fgts, inss, irrf)
  values (v_id, p_colaborador, p_tipo, p_aviso, p_data_aviso, p_data_saida, p_saldo_fgts, coalesce(p_obs, ''),
          round(p_liquido, 2), round(p_guia_fgts, 2), round(coalesce(p_inss, 0), 2), round(coalesce(p_irrf, 0), 2));

  if p_liquido > 0 and v_n <= 1 then
    insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, forma, obs, origem, chave_importacao)
    values (v_unidade, p_categoria, left(p_favorecido, 120), 'Rescisão (TRCT)', p_liquido,
            coalesce((p_parcelas -> 0 ->> 'vencimento')::date, p_vencimento), coalesce(p_parcelas -> 0 ->> 'forma', ''),
            'Líquido do TRCT. Lançado na tela Rescisão (lançamento).', 'folha', 'rescisao:' || v_id)
    returning id into v_conta;
  elsif p_liquido > 0 then
    for v_p in select x from jsonb_array_elements(p_parcelas) x order by (x ->> 'vencimento')::date loop
      v_i := v_i + 1;
      insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, forma, obs, origem, chave_importacao)
      values (v_unidade, p_categoria, left(p_favorecido, 120), left('Rescisão (TRCT) ' || v_i || '/' || v_n, 60), round((v_p ->> 'valor')::numeric, 2),
              (v_p ->> 'vencimento')::date, v_p ->> 'forma',
              left('Rescisão parcelada, parcela ' || v_i || ' de ' || v_n || ' (' || (v_p ->> 'forma') || '). Lançado na tela Rescisão (lançamento).', 500),
              'folha', 'rescisao-parc:' || v_id || ':' || v_i)
      returning id into v_id_parc;
      if v_i = 1 then v_conta := v_id_parc; end if;
    end loop;
  end if;
  if p_guia_fgts > 0 then
    insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, forma, obs, origem, chave_importacao)
    values (v_unidade, coalesce(p_cat_fgts, p_categoria), 'FGTS rescisório', 'Guia FGTS · rescisão', p_guia_fgts, p_vencimento, 'FGTS',
            left('FGTS do mês, do aviso e do 13º + multa. ' || p_favorecido, 500), 'folha', 'rescisao-fgts:' || v_id)
    returning id into v_fgts;
  end if;
  if p_inss > 0 then
    insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, forma, obs, origem, chave_importacao)
    values (v_unidade, p_cat_inss, 'Receita Federal (INSS)', 'INSS · rescisão', round(p_inss, 2), v_guia, 'Guia',
            left('INSS descontado na rescisão (mês e 13º). ' || p_favorecido, 500), 'folha', 'rescisao-inss:' || v_id);
  end if;
  if p_irrf > 0 then
    insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, forma, obs, origem, chave_importacao)
    values (v_unidade, p_cat_irrf, 'Receita Federal (IRRF)', 'IRRF · rescisão (DARF)', round(p_irrf, 2), v_guia, 'DARF',
            left('IRRF retido na rescisão (mês e 13º). ' || p_favorecido, 500), 'folha', 'rescisao-irrf:' || v_id);
  end if;
  update public.rescisoes set conta_pagar_id = v_conta, conta_fgts_id = v_fgts where id = v_id;
  return v_id;
end;
$$;
revoke all on function public.registrar_rescisao(uuid, timestamptz, text, text, date, date, numeric, text, numeric, numeric, uuid, text, date, numeric, numeric, uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function public.registrar_rescisao(uuid, timestamptz, text, text, date, date, numeric, text, numeric, numeric, uuid, text, date, numeric, numeric, uuid, uuid, uuid, jsonb) to authenticated;

/* ---------- Desfazer: mesma conferência (nada pago; cancela, nada se exclui) ---------- */
create or replace function public.desfazer_rescisao(p_id uuid, p_visto_em timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare r public.rescisoes;
begin
  if not public.pode_lancar_rescisao() then
    raise exception 'Desfazer rescisão é só para quem tem a tela Rescisão (lançamento).' using errcode = '42501';
  end if;
  select * into r from public.rescisoes where id = p_id and atualizado_em = p_visto_em and cancelado_em is null for update;
  if not found then raise exception 'Esta rescisão mudou em outra tela. Nada foi desfeito: confira.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.contas_pagar where cancelado_em is null and pago_em is not null
              and (id in (r.conta_pagar_id, r.conta_fgts_id)
                   or chave_importacao in ('rescisao-inss:' || r.id, 'rescisao-irrf:' || r.id)
                   or chave_importacao like 'rescisao-parc:' || r.id || ':%')) then
    raise exception 'Uma das contas desta rescisão já foi paga. Não dá para desfazer: a diferença vira acerto.' using errcode = 'P0001';
  end if;
  update public.contas_pagar set cancelado_em = now(), motivo_cancelamento = 'Rescisão desfeita'
   where cancelado_em is null and (id in (r.conta_pagar_id, r.conta_fgts_id)
                                   or chave_importacao in ('rescisao-inss:' || r.id, 'rescisao-irrf:' || r.id)
                                   or chave_importacao like 'rescisao-parc:' || r.id || ':%');
  update public.rescisoes set cancelado_em = now(), motivo_cancelamento = 'Rescisão desfeita' where id = p_id;
  perform set_config('gs.rescisao', 'on', true);
  update public.colaboradores set situacao = 'ativo', demissao = null where id = r.colaborador_id;
  perform set_config('gs.rescisao', '', true);
end;
$$;
revoke all on function public.desfazer_rescisao(uuid, timestamptz) from public, anon;
grant execute on function public.desfazer_rescisao(uuid, timestamptz) to authenticated;

/* ---------- Perfil Financeiro: tela de lançamento da rescisão ---------- */
update public.perfis set telas = array_append(telas, 'rescisao_lanc')
 where codigo = 'financeiro' and not ('rescisao_lanc' = any(telas));
