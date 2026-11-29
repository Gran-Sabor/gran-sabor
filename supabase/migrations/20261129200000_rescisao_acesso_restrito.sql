-- =====================================================================
-- Gran Sabor · rescisão: só quem tem "acesso à rescisão" (a Fernanda e o Alexandre)
--
-- Pedido do Alexandre (29/11/2026): a tela de Rescisão fica SOMENTE nos
-- usuários da Fernanda e do Alexandre (para ajustes), mesmo que outras
-- pessoas tenham perfil gestor ou master. Por isso a marca é da PESSOA (coluna usuarios.acesso_rescisao),
-- não do perfil, e nenhum perfil futuro passa por cima dela.
--
-- O bloqueio é no banco, não só no menu:
--   · rescisoes: só ela lê, inclui e altera;
--   · contas a pagar da rescisão (chave 'rescisao:' e 'rescisao-fgts:'):
--     só ela vê, inclui e altera (as outras contas seguem como antes);
--   · registrar_rescisao e desfazer_rescisao recusam quem não tem acesso.
--
-- Ligar o acesso: Supabase › Table Editor › usuarios › linha da Fernanda
-- e linha do Alexandre › acesso_rescisao = true. Ninguém liga pela tela (usuarios não aceita
-- alteração vinda do sistema). Nenhum e-mail aqui: o repositório é público.
-- =====================================================================

alter table public.usuarios add column if not exists acesso_rescisao boolean not null default false;
comment on column public.usuarios.acesso_rescisao is 'Pode ver e registrar rescisões (Fernanda e Alexandre). Vale acima de qualquer perfil';

-- Está ativo E tem acesso à rescisão?
create or replace function public.pode_rescisao()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.usuarios u where u.id = auth.uid() and u.ativo and u.acesso_rescisao);
$$;
revoke all on function public.pode_rescisao() from public, anon;
grant execute on function public.pode_rescisao() to authenticated;

/* ---------- rescisoes: só quem tem acesso ---------- */
drop policy if exists rescisoes_ver on public.rescisoes;
drop policy if exists rescisoes_incluir on public.rescisoes;
drop policy if exists rescisoes_alterar on public.rescisoes;
create policy rescisoes_ver on public.rescisoes for select to authenticated using (public.pode_rescisao());
create policy rescisoes_incluir on public.rescisoes for insert to authenticated with check (public.pode_rescisao());
create policy rescisoes_alterar on public.rescisoes for update to authenticated using (public.pode_rescisao()) with check (public.pode_rescisao());

/* ---------- contas a pagar: as da rescisão só para quem tem acesso ---------- */
drop policy if exists contas_pagar_ver on public.contas_pagar;
drop policy if exists contas_pagar_incluir on public.contas_pagar;
drop policy if exists contas_pagar_alterar on public.contas_pagar;
create policy contas_pagar_ver on public.contas_pagar for select to authenticated
  using (public.usuario_ativo() and (coalesce(chave_importacao, '') not like 'rescisao%' or public.pode_rescisao()));
create policy contas_pagar_incluir on public.contas_pagar for insert to authenticated
  with check (public.usuario_ativo() and (coalesce(chave_importacao, '') not like 'rescisao%' or public.pode_rescisao()));
create policy contas_pagar_alterar on public.contas_pagar for update to authenticated
  using (public.usuario_ativo() and (coalesce(chave_importacao, '') not like 'rescisao%' or public.pode_rescisao()))
  with check (public.usuario_ativo() and (coalesce(chave_importacao, '') not like 'rescisao%' or public.pode_rescisao()));

/* ---------- Registrar: mesma função, agora só para quem tem acesso ---------- */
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
  p_vencimento    date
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
begin
  if not public.pode_rescisao() then raise exception 'Rescisão é só para o usuário com acesso à rescisão.' using errcode = '42501'; end if;

  update public.colaboradores
     set situacao = 'desligado', demissao = p_data_saida
   where id = p_colaborador and atualizado_em = p_visto_em and situacao <> 'desligado'
  returning unidade_id into v_unidade;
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
    values (v_unidade, p_categoria, 'FGTS rescisório', 'Guia FGTS · rescisão', p_guia_fgts, p_vencimento,
            left('FGTS do mês, do aviso e do 13º + multa. ' || p_favorecido, 500), 'folha', 'rescisao-fgts:' || v_id)
    returning id into v_fgts;
  end if;
  update public.rescisoes set conta_pagar_id = v_conta, conta_fgts_id = v_fgts where id = v_id;
  return v_id;
end;
$$;

/* ---------- Desfazer: idem (roda como dono, então a conferência de acesso é aqui) ---------- */
create or replace function public.desfazer_rescisao(p_id uuid, p_visto_em timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare r public.rescisoes;
begin
  if not public.pode_rescisao() then raise exception 'Rescisão é só para o usuário com acesso à rescisão.' using errcode = '42501'; end if;
  select * into r from public.rescisoes where id = p_id and atualizado_em = p_visto_em for update;
  if not found then raise exception 'Esta rescisão mudou em outra tela. Nada foi desfeito: confira.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.contas_pagar where id in (r.conta_pagar_id, r.conta_fgts_id) and pago_em is not null) then
    raise exception 'Uma das contas desta rescisão já foi paga. Não dá para desfazer: a diferença vira acerto.' using errcode = 'P0001';
  end if;
  delete from public.rescisoes where id = p_id;
  delete from public.contas_pagar where id in (r.conta_pagar_id, r.conta_fgts_id);
  update public.colaboradores set situacao = 'ativo', demissao = null where id = r.colaborador_id;
end;
$$;
