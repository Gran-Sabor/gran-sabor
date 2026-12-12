-- =====================================================================
-- Freelancers: voltar a diária do pagamento para a confirmação
-- (pedido do Alexandre, 12/12/2026: "habilitar a exclusão da solicitação
-- ou voltar status"). Nada se exclui: a conta a pagar em aberto é
-- CANCELADA com motivo e todas as diárias juntas nela ficam sem conta,
-- prontas para gerar de novo. Conta já paga não volta (estornar antes).
-- Tudo ou nada; só o financeiro (tela Contas a pagar).
-- =====================================================================
create or replace function public.voltar_pagamento_freela(p_diaria uuid, p_foto timestamptz, p_motivo text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare v_conta uuid; v_pago date;
begin
  if not public.usuario_ativo() then raise exception 'Usuário sem acesso'; end if;
  if not public.pode_alguma(array['pagar']) then raise exception 'Só o financeiro (Contas a pagar) volta uma diária que já tem pagamento'; end if;
  if length(btrim(coalesce(p_motivo, ''))) < 5 then raise exception 'Diga o motivo'; end if;

  select conta_pagar_id into v_conta from public.freela_diarias
   where id = p_diaria and atualizado_em = p_foto and cancelado_em is null for update;
  if not found then raise exception 'DIARIA_MUDOU'; end if;
  if v_conta is null then raise exception 'Esta diária não tem pagamento gerado'; end if;

  perform 1 from public.freela_diarias where conta_pagar_id = v_conta for update;
  select pago_em into v_pago from public.contas_pagar where id = v_conta for update;
  if v_pago is not null then raise exception 'O pagamento já foi feito: estorne antes em Contas a pagar'; end if;

  update public.contas_pagar
     set cancelado_em = now(), motivo_cancelamento = left('Freelancer voltou para confirmação: ' || btrim(p_motivo), 200)
   where id = v_conta and cancelado_em is null;
  update public.freela_diarias set conta_pagar_id = null where conta_pagar_id = v_conta;
end;
$$;
revoke all on function public.voltar_pagamento_freela(uuid, timestamptz, text) from public, anon;
grant execute on function public.voltar_pagamento_freela(uuid, timestamptz, text) to authenticated;
comment on function public.voltar_pagamento_freela is 'Cancela a conta a pagar em aberto de uma diária de freelancer (e das juntas nela) e as devolve à etapa de pagamento; tudo ou nada';

/* ---------- Diária paga não muda mais (Alexandre, 12/12/2026) ----------
   Depois que o financeiro paga a conta, a diária fica travada: nenhum campo muda e não se cancela.
   Erro no valor se acerta em Contas a pagar (acerto visível); para desfazer, estorna-se o pagamento antes. */
create or replace function public.freela_diaria_paga_trava()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.conta_pagar_id is not null
     and exists (select 1 from public.contas_pagar where id = old.conta_pagar_id and pago_em is not null and cancelado_em is null) then
    raise exception 'Diária paga pelo financeiro não muda mais. Para corrigir, estorne o pagamento em Contas a pagar.';
  end if;
  return new;
end;
$$;
drop trigger if exists freela_diaria_paga_trava on public.freela_diarias;
create trigger freela_diaria_paga_trava before update on public.freela_diarias
  for each row execute function public.freela_diaria_paga_trava();
