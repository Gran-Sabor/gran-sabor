-- =====================================================================
-- Gran Sabor · revisão do sistema, grupo 5 (Pessoas e RH) · 01/12/2026
--   · Colaborador: PIS, CBO, nascimento e dados bancários (5.12). "Desligado" só pela
--     rescisão: a situação não vira (nem deixa de ser) desligado por edição comum.
--   · Rescisão (5.8): INSS e IRRF da rescisão viram contas próprias (guia e DARF),
--     o FGTS rescisório vai na categoria do FGTS. Desfazer CANCELA as contas (nada se
--     exclui) e devolve o colaborador.
--   · Lançamento da folha (5.14): o banco não aceita incluir nem alterar lançamento
--     de competência com a folha fechada (antes só a tela conferia).
-- Nada de dado real aqui: o repositório é público.
-- =====================================================================

/* ---------- Colaborador: campos da folha ---------- */
alter table public.colaboradores
  add column if not exists pis        text check (pis ~ '^[0-9]{11}$'),
  add column if not exists cbo        text check (cbo ~ '^[0-9]{4}-?[0-9]{2}$'),
  add column if not exists nascimento date,
  add column if not exists banco      text not null default '' check (length(banco) <= 120);
comment on column public.colaboradores.pis is 'PIS/NIS (11 números): sai no holerite';
comment on column public.colaboradores.cbo is 'CBO da função (ex.: 5134-05): sai no holerite';
comment on column public.colaboradores.banco is 'Banco, agência e conta para pagamento (quando não é Pix)';

-- "Desligado" só pela rescisão (registrar_rescisao/desfazer_rescisao ligam gs.rescisao)
create or replace function public.colaborador_desligar_so_rescisao()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('gs.rescisao', true), '') = 'on' then return new; end if;
  if tg_op = 'INSERT' and new.situacao = 'desligado' then
    raise exception 'Colaborador novo não entra como desligado.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and (new.situacao = 'desligado') is distinct from (old.situacao = 'desligado') then
    raise exception 'Desligar (ou religar) um colaborador só pela tela Rescisão.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and new.demissao is distinct from old.demissao then
    raise exception 'A data de demissão vem da rescisão.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists colaboradores_desligar_so_rescisao on public.colaboradores;
create trigger colaboradores_desligar_so_rescisao before insert or update on public.colaboradores
  for each row execute function public.colaborador_desligar_so_rescisao();

/* ---------- Rescisão: guias de INSS e IRRF, FGTS na categoria do FGTS ---------- */
drop function if exists public.registrar_rescisao(uuid, timestamptz, text, text, date, date, numeric, text, numeric, numeric, uuid, text, date);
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
  p_cat_irrf      uuid default null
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
begin
  if not public.pode_rescisao() then raise exception 'Rescisão é só para o usuário com acesso à rescisão.' using errcode = '42501'; end if;
  if (p_inss > 0 and p_cat_inss is null) or (p_irrf > 0 and p_cat_irrf is null) then
    raise exception 'Cadastre as categorias financeiras de INSS (4.05) e de tributos federais (2.04): toda conta a pagar precisa de categoria.' using errcode = '23514';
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

  if p_liquido > 0 then
    insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, obs, origem, chave_importacao)
    values (v_unidade, p_categoria, left(p_favorecido, 120), 'Rescisão (TRCT)', p_liquido, p_vencimento,
            'Líquido da rescisão. Gerado pela tela Rescisão.', 'folha', 'rescisao:' || v_id)
    returning id into v_conta;
  end if;
  if p_guia_fgts > 0 then
    insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, obs, origem, chave_importacao)
    values (v_unidade, coalesce(p_cat_fgts, p_categoria), 'FGTS rescisório', 'Guia FGTS · rescisão', p_guia_fgts, p_vencimento,
            left('FGTS do mês, do aviso e do 13º + multa. ' || p_favorecido, 500), 'folha', 'rescisao-fgts:' || v_id)
    returning id into v_fgts;
  end if;
  if p_inss > 0 then
    insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, obs, origem, chave_importacao)
    values (v_unidade, p_cat_inss, 'Receita Federal (INSS)', 'INSS · rescisão', round(p_inss, 2), v_guia,
            left('INSS descontado na rescisão (mês e 13º). ' || p_favorecido, 500), 'folha', 'rescisao-inss:' || v_id);
  end if;
  if p_irrf > 0 then
    insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, obs, origem, chave_importacao)
    values (v_unidade, p_cat_irrf, 'Receita Federal (IRRF)', 'IRRF · rescisão (DARF)', round(p_irrf, 2), v_guia,
            left('IRRF retido na rescisão (mês e 13º). ' || p_favorecido, 500), 'folha', 'rescisao-irrf:' || v_id);
  end if;
  update public.rescisoes set conta_pagar_id = v_conta, conta_fgts_id = v_fgts where id = v_id;
  return v_id;
end;
$$;
revoke all on function public.registrar_rescisao(uuid, timestamptz, text, text, date, date, numeric, text, numeric, numeric, uuid, text, date, numeric, numeric, uuid, uuid, uuid) from public, anon;
grant execute on function public.registrar_rescisao(uuid, timestamptz, text, text, date, date, numeric, text, numeric, numeric, uuid, text, date, numeric, numeric, uuid, uuid, uuid) to authenticated;

-- Desfazer: nada se exclui. Cancela a rescisão e as contas (se nenhuma foi paga) e religa o colaborador.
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
              and (id in (r.conta_pagar_id, r.conta_fgts_id) or chave_importacao in ('rescisao-inss:' || r.id, 'rescisao-irrf:' || r.id))) then
    raise exception 'Uma das contas desta rescisão já foi paga. Não dá para desfazer: a diferença vira acerto.' using errcode = 'P0001';
  end if;
  update public.contas_pagar set cancelado_em = now(), motivo_cancelamento = 'Rescisão desfeita'
   where cancelado_em is null and (id in (r.conta_pagar_id, r.conta_fgts_id) or chave_importacao in ('rescisao-inss:' || r.id, 'rescisao-irrf:' || r.id));
  update public.rescisoes set cancelado_em = now(), motivo_cancelamento = 'Rescisão desfeita' where id = p_id;
  perform set_config('gs.rescisao', 'on', true);
  update public.colaboradores set situacao = 'ativo', demissao = null where id = r.colaborador_id;
  perform set_config('gs.rescisao', '', true);
end;
$$;
revoke all on function public.desfazer_rescisao(uuid, timestamptz) from public, anon;
grant execute on function public.desfazer_rescisao(uuid, timestamptz) to authenticated;

/* ---------- Lançamento em mês fechado: o banco barra (comp lido de dados: coluna gerada ainda é nula no BEFORE) ---------- */
create or replace function public.lancamento_mes_aberto()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.fechamentos_folha f
              where f.comp in (new.dados ->> 'comp', case when tg_op = 'UPDATE' then old.dados ->> 'comp' end)
                and (f.dados ->> 'reabertaEm') is null and f.cancelado_em is null) then
    raise exception 'A folha de % está fechada: lance na próxima competência (acerto) ou reabra a folha.', new.dados ->> 'comp' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists lancamentos_mes_aberto on public.lancamentos;
create trigger lancamentos_mes_aberto before insert or update on public.lancamentos
  for each row execute function public.lancamento_mes_aberto();
