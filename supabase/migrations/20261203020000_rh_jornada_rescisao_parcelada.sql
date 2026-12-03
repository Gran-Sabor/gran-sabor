-- =====================================================================
-- Gran Sabor · RH: datas do contrato, jornada, rescisão parcelada · 02/12/2026
--   · Colaborador: data de ENTRADA (começou a trabalhar). A data de REGISTRO é a
--     admissão (carteira) que já existe: férias, 13º e experiência (45 + 45) contam
--     dela. A data de SAÍDA é a demissão, que só vem da Rescisão.
--   · Jornada (escala_padrao): além de entrada e saída, o almoço (início e fim).
--     As folgas continuam no mesmo lugar (escala_padrao.folgas / domingo).
--   · Rescisão: o líquido pode ser pago à vista ou parcelado, cada parcela com
--     vencimento, valor e forma (Pix, boleto ou FGTS). Cada parcela vira uma conta
--     a pagar da rescisão (categoria da rescisão, chave rescisao-parc:<id>:<n>).
--     A guia do FGTS sai com forma "FGTS". Desfazer cancela todas (nada se exclui).
--   · Indicador "Dias trabalhados no mês" lê lançamentos e férias: regra de leitura.
-- Nada de dado real aqui: o repositório é público.
-- =====================================================================

/* ---------- Colaborador: data de entrada ---------- */
alter table public.colaboradores add column if not exists data_entrada date;
comment on column public.colaboradores.data_entrada is 'Data em que começou a trabalhar (pode ser antes do registro). Registro = admissao; saída = demissao (pela Rescisão)';
alter table public.colaboradores drop constraint if exists colaboradores_data_entrada_check;
alter table public.colaboradores add constraint colaboradores_data_entrada_check
  check (data_entrada is null or demissao is null or data_entrada <= demissao);

/* ---------- Jornada: almoço ---------- */
alter table public.escala_padrao add column if not exists almoco_inicio time, add column if not exists almoco_fim time;
comment on column public.escala_padrao.almoco_inicio is 'Saída para o almoço (horário próprio do colaborador)';
comment on column public.escala_padrao.almoco_fim is 'Volta do almoço';
alter table public.escala_padrao drop constraint if exists escala_padrao_almoco_check;
alter table public.escala_padrao add constraint escala_padrao_almoco_check
  check ((almoco_inicio is null) = (almoco_fim is null) and (almoco_inicio is null or almoco_inicio < almoco_fim));

/* ---------- Rescisão: pagamento à vista ou parcelado ---------- */
drop function if exists public.registrar_rescisao(uuid, timestamptz, text, text, date, date, numeric, text, numeric, numeric, uuid, text, date, numeric, numeric, uuid, uuid, uuid);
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
security invoker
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
  if not public.pode_rescisao() then raise exception 'Rescisão é só para o usuário com acesso à rescisão.' using errcode = '42501'; end if;
  if p_categoria is null and p_liquido > 0 then
    raise exception 'Cadastre a categoria financeira da rescisão: toda conta a pagar precisa de categoria.' using errcode = '23514';
  end if;
  if (p_inss > 0 and p_cat_inss is null) or (p_irrf > 0 and p_cat_irrf is null) then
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

  insert into public.rescisoes (id, colaborador_id, tipo, aviso, data_aviso, data_saida, saldo_fgts, obs)
  values (v_id, p_colaborador, p_tipo, p_aviso, p_data_aviso, p_data_saida, p_saldo_fgts, coalesce(p_obs, ''));

  if p_liquido > 0 and v_n <= 1 then
    -- À vista (uma conta só, como antes); a forma vem da parcela única, se houver
    insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, forma, obs, origem, chave_importacao)
    values (v_unidade, p_categoria, left(p_favorecido, 120), 'Rescisão (TRCT)', p_liquido,
            coalesce((p_parcelas -> 0 ->> 'vencimento')::date, p_vencimento), coalesce(p_parcelas -> 0 ->> 'forma', ''),
            'Líquido da rescisão. Gerado pela tela Rescisão.', 'folha', 'rescisao:' || v_id)
    returning id into v_conta;
  elsif p_liquido > 0 then
    for v_p in select x from jsonb_array_elements(p_parcelas) x order by (x ->> 'vencimento')::date loop
      v_i := v_i + 1;
      insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, forma, obs, origem, chave_importacao)
      values (v_unidade, p_categoria, left(p_favorecido, 120), left('Rescisão (TRCT) ' || v_i || '/' || v_n, 60), round((v_p ->> 'valor')::numeric, 2),
              (v_p ->> 'vencimento')::date, v_p ->> 'forma',
              left('Rescisão parcelada, parcela ' || v_i || ' de ' || v_n || ' (' || (v_p ->> 'forma') || '). Gerado pela tela Rescisão.', 500),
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

-- Desfazer: também as parcelas (rescisao-parc:<id>:<n>). Nada se exclui: cancela.
create or replace function public.desfazer_rescisao(p_id uuid, p_visto_em timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare r public.rescisoes;
begin
  if not public.pode_rescisao() then raise exception 'Rescisão é só para o usuário com acesso à rescisão.' using errcode = '42501'; end if;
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

/* ---------- Indicador "Dias trabalhados no mês": lê lançamentos (faltas) e férias ---------- */
drop policy if exists lancamentos_perfil_ler on public.lancamentos;
create policy lancamentos_perfil_ler on public.lancamentos as restrictive for select to authenticated
  using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao', 'dias_trabalhados'])));
drop policy if exists ferias_perfil_ler on public.ferias;
create policy ferias_perfil_ler on public.ferias as restrictive for select to authenticated
  using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao', 'dias_trabalhados'])));
