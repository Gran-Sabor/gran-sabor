-- =====================================================================
-- Gran Sabor · ao vivo em todas as telas (revisão de 30/11/2026, grupo 1)
-- 1. Cardápio (produtos e preços) e unidades passam a subir a versão a cada
--    gravação: mudou num computador, todas as telas de todos atualizam sozinhas.
-- 2. Linha apagada de tabela lida aos pedaços (contas a pagar e a receber,
--    caixas, vendas) fica anotada em dados_apagados: as telas abertas tiram
--    a linha na hora (antes ela continuava aparecendo até recarregar).
-- 3. Segurança: rls_auto_enable() não pode ser chamada pela internet.
-- =====================================================================

/* ---------- 1. Versão do cardápio e das unidades ---------- */
create trigger unidades_versao after insert or update or delete on public.unidades
  for each statement execute function public.subir_versao();
create trigger produtos_versao after insert or update or delete on public.produtos
  for each statement execute function public.subir_versao();
create trigger produto_precos_versao after insert or update or delete on public.produto_precos
  for each statement execute function public.subir_versao();

insert into public.dados_versao (tabela) values ('unidades'), ('produtos'), ('produto_precos')
on conflict (tabela) do nothing;

/* ---------- 2. Linhas apagadas ---------- */
create table public.dados_apagados (
  id          bigint generated always as identity primary key,
  tabela      text not null,
  linha_id    text not null,
  apagado_em  timestamptz not null default now(),
  apagado_por uuid default auth.uid()
);
comment on table public.dados_apagados is 'Linhas apagadas das tabelas lidas aos pedaços: as telas abertas tiram a linha na hora. Guardado 30 dias.';
create index dados_apagados_busca on public.dados_apagados (tabela, apagado_em);

create or replace function public.anotar_apagada()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.dados_apagados (tabela, linha_id) values (tg_table_name, old.id::text);
  delete from public.dados_apagados where apagado_em < now() - interval '30 days';
  return old;
end;
$$;
revoke all on function public.anotar_apagada() from public, anon, authenticated;

create trigger contas_pagar_apagada after delete on public.contas_pagar
  for each row execute function public.anotar_apagada();
create trigger contas_receber_apagada after delete on public.contas_receber
  for each row execute function public.anotar_apagada();
create trigger caixas_apagada after delete on public.caixas
  for each row execute function public.anotar_apagada();
create trigger vendas_apagada after delete on public.vendas
  for each row execute function public.anotar_apagada();

-- Só quem tem usuário ativo lê; ninguém grava nem apaga por fora (só o gatilho)
alter table public.dados_apagados enable row level security;
create policy dados_apagados_ver on public.dados_apagados
  for select to authenticated using (public.usuario_ativo());
revoke all on public.dados_apagados from anon, authenticated;
grant select on public.dados_apagados to authenticated;

alter publication supabase_realtime add table public.dados_apagados;

/* ---------- 3. Segurança ---------- */
-- Função interna do Supabase (liga RLS em tabela nova): não é para ser chamada pela API
do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
