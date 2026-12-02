/* =====================================================================
   Histórico da planilha "Fluxo de Caixa" (até 30/11/2026) — pedido do Alexandre, 02/12/2026.
   A planilha entra pela tela (Financeiro › Fluxo de caixa › "Histórico até 30/11") como títulos já
   recebidos/pagos, origem 'fluxo', SEM conta bancária (fora do saldo e da conciliação).
   Para corrigir uma importação errada, o histórico de uma loja se cancela de uma vez (nada se exclui).
   Antes: conta paga/recebida só se cancelava depois do estorno. Agora: o histórico importado
   (origem 'fluxo', sem conta bancária e sem linha do extrato ligada) cancela direto.
   ===================================================================== */
create or replace function public.marcar_cancelamento()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.cancelado_em is not null and old.cancelado_em is null then
    new.cancelado_em := now();
    new.cancelado_por := auth.uid();
    -- (IFs separados: o campo só é lido na tabela que o tem)
    if tg_table_name = 'contas_pagar' then
      if old.pago_em is not null and not (old.origem = 'fluxo' and old.conta_bancaria_id is null
         and not exists (select 1 from public.extrato_lancamentos x where x.conta_pagar_id = old.id and x.cancelado_em is null)) then
        raise exception 'Esta conta já foi paga: estorne o pagamento antes de cancelar.' using errcode = '23514';
      end if;
    end if;
    if tg_table_name = 'contas_receber' then
      if old.recebido_em is not null and not (old.origem = 'fluxo' and old.conta_bancaria_id is null
         and not exists (select 1 from public.extrato_lancamentos x where x.conta_receber_id = old.id and x.cancelado_em is null)) then
        raise exception 'Esta conta já foi recebida: estorne o recebimento antes de cancelar.' using errcode = '23514';
      end if;
    end if;
    -- a chave de importação fica livre (gerar de novo a conta da folha, por exemplo, não esbarra na cancelada)
    if tg_table_name in ('contas_pagar', 'contas_receber') then
      if new.chave_importacao is not null then
        new.chave_importacao := left(new.chave_importacao, 150) || ' [cancelada ' || to_char(now(), 'YYYYMMDDHH24MISSMS') || ']';
      end if;
    end if;
  elsif new.cancelado_em is null and old.cancelado_em is not null then
    if tg_table_name not in ('holerites_contador', 'produto_precos') then
      raise exception 'Lançamento cancelado não volta: lance de novo.' using errcode = '23514';
    end if;
    new.cancelado_por := null; new.motivo_cancelamento := null;
  elsif old.cancelado_em is not null then
    new.cancelado_em := old.cancelado_em; new.cancelado_por := old.cancelado_por;
  end if;
  return new;
end;
$$;
