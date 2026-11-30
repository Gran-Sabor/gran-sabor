-- =====================================================================
-- Gran Sabor · ninguém exclui: cancela (revisão de 30/11/2026, item 1.6)
-- Regra do Alexandre: nenhum perfil exclui cadastro ou lançamento. O que
-- sai da tela é CANCELADO (fica guardado com quem e quando, para histórico
-- e auditoria) e aparece separado na tela Cancelados.
-- 1. Lançamentos ganham cancelado_em / cancelado_por / motivo_cancelamento.
--    Cancelar = gravar cancelado_em; o banco carimba hora e usuário.
-- 2. Cadastros (colaboradores, produtos, insumos, unidades...) já têm
--    "ativo"/"situação": continuam sendo inativados, nunca excluídos.
-- 3. DELETE bloqueado em todas as tabelas (sem permissão e com gatilho).
-- 4. Regras de "um por..." passam a valer só para os não cancelados
--    (cancelou o adiantamento do mês: dá para lançar outro).
-- =====================================================================

/* ---------- 1. Colunas de cancelamento ---------- */
do $$
declare t text;
begin
  foreach t in array array['contas_pagar','contas_receber','extrato_lancamentos','lancamentos','adiantamentos','fechamentos_folha',
    'autorizacoes_consumo','ferias','contratos_experiencia','rescisoes','escala_dias','escala_padrao','feriados','freela_diarias',
    'holerites_contador','caixas','vendas','produto_precos'] loop
    execute format('alter table public.%I
      add column if not exists cancelado_em timestamptz,
      add column if not exists cancelado_por uuid references auth.users (id),
      add column if not exists motivo_cancelamento text check (length(motivo_cancelamento) <= 300)', t);
    execute format('comment on column public.%I.cancelado_em is %L', t, 'Cancelado (não se exclui): fica no histórico e sai das contas e relatórios');
  end loop;
end $$;

-- Carimba quem e quando cancelou. Cancelado não volta, menos holerite do contador e preço por loja
-- (importar o PDF de novo ou voltar a vender na loja reativa a linha).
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
      if old.pago_em is not null then
        raise exception 'Esta conta já foi paga: estorne o pagamento antes de cancelar.' using errcode = '23514';
      end if;
    end if;
    if tg_table_name = 'contas_receber' then
      if old.recebido_em is not null then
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

do $$
declare t text;
begin
  foreach t in array array['contas_pagar','contas_receber','extrato_lancamentos','lancamentos','adiantamentos','fechamentos_folha',
    'autorizacoes_consumo','ferias','contratos_experiencia','rescisoes','escala_dias','escala_padrao','feriados','freela_diarias',
    'holerites_contador','caixas','vendas','produto_precos'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.marcar_cancelamento()', t || '_cancelamento', t);
  end loop;
end $$;

/* ---------- 2/3. Ninguém exclui ---------- */
create or replace function public.bloquear_exclusao()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'No sistema Gran Sabor nada se exclui: cancele (lançamento) ou inative (cadastro).' using errcode = '42501';
end;
$$;

do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r'
             and c.relname not in ('dados_versao', 'dados_apagados', 'usuarios') loop
    execute format('revoke delete, truncate on public.%I from anon, authenticated', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.bloquear_exclusao()', t || '_sem_exclusao', t);
  end loop;
end $$;
-- usuarios: sem exclusão pela API (o vínculo com o login do Supabase continua funcionando)
revoke delete, truncate on public.usuarios from anon, authenticated;

/* ---------- 4. "Um por..." só entre os não cancelados ---------- */
drop index public.adiantamentos_um_por_mes;
create unique index adiantamentos_um_por_mes on public.adiantamentos (comp, colaborador) where cancelado_em is null;
drop index public.lancamentos_uma_por_venda;
create unique index lancamentos_uma_por_venda on public.lancamentos (venda) where venda is not null and cancelado_em is null;
drop index public.fechamentos_folha_um_aberto;
create unique index fechamentos_folha_um_aberto on public.fechamentos_folha (comp) where (dados->>'reabertaEm') is null and cancelado_em is null;
drop index public.rescisoes_um_por_colaborador;
create unique index rescisoes_um_por_colaborador on public.rescisoes (colaborador_id) where cancelado_em is null;
drop index public.caixas_um_aberto_por_pdv;
create unique index caixas_um_aberto_por_pdv on public.caixas (unidade, pdv) where fechado_em is null and cancelado_em is null;
drop index public.extrato_um_pagar;
create unique index extrato_um_pagar on public.extrato_lancamentos (conta_pagar_id) where conta_pagar_id is not null and cancelado_em is null;
drop index public.extrato_um_receber;
create unique index extrato_um_receber on public.extrato_lancamentos (conta_receber_id) where conta_receber_id is not null and cancelado_em is null;
alter table public.contratos_experiencia drop constraint contratos_experiencia_colaborador_id_key;
create unique index contratos_experiencia_um_por_colaborador on public.contratos_experiencia (colaborador_id) where cancelado_em is null;
alter table public.escala_dias drop constraint escala_dias_colaborador_id_data_key;
create unique index escala_dias_um_por_dia on public.escala_dias (colaborador_id, data) where cancelado_em is null;
alter table public.escala_padrao drop constraint escala_padrao_colaborador_id_key;
create unique index escala_padrao_um_por_colaborador on public.escala_padrao (colaborador_id) where cancelado_em is null;
alter table public.feriados drop constraint feriados_data_key;
create unique index feriados_um_por_data on public.feriados (data) where cancelado_em is null;

/* ---------- Tela Cancelados no perfil Financeiro (o Gestor já abre todas) ---------- */
update public.perfis set telas = array_append(telas, 'cancelados') where codigo = 'financeiro' and not ('cancelados' = any(telas));
