-- =====================================================================
-- Gran Sabor · vale-transporte (tela Pessoas e RH › Vale-transporte)
-- Estrutura da tela da Drogarema: um registro por pessoa × mês de uso
-- (recebe, valor/dia, dias pela escala, desconto na folha com justificativa,
-- aprovação do gestor quando muda além de 1 dia) e a conta a pagar de cada
-- unidade (categoria 4.03 Vale-transporte), paga no último dia útil do mês anterior. Mesmo formato das telas espelhadas
-- (registro inteiro em "dados", espelho-banco.js), ao vivo pelo Realtime.
-- Nada se exclui: tirar o vale de alguém marca "não recebe" (o registro fica).
-- =====================================================================

create table public.vt_mes (
  id                  text primary key check (length(id) between 1 and 120),
  dados               jsonb not null check (jsonb_typeof(dados) = 'object'),
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  atualizado_por      uuid references auth.users (id) default auth.uid(),
  cancelado_em        timestamptz,
  cancelado_por       uuid references auth.users (id),
  motivo_cancelamento text check (length(motivo_cancelamento) <= 300)
);
comment on table public.vt_mes is 'Vale-transporte por pessoa e mês de uso (valor/dia, dias, desconto, aprovação, conta a pagar da unidade) · registro inteiro em dados';
create index vt_mes_atualizado on public.vt_mes (atualizado_em);
-- Um registro por pessoa e mês (só entre os não cancelados)
create unique index vt_mes_pessoa_mes on public.vt_mes ((dados->>'comp'), (dados->>'colab')) where cancelado_em is null;

create trigger vt_mes_atualizacao before update on public.vt_mes for each row execute function public.marcar_atualizacao();
create trigger vt_mes_cancelamento before update on public.vt_mes for each row execute function public.marcar_cancelamento();
create trigger vt_mes_sem_exclusao before delete on public.vt_mes for each row execute function public.bloquear_exclusao();
create trigger vt_mes_versao after insert or update on public.vt_mes for each statement execute function public.subir_versao();
create trigger vt_mes_auditoria after insert or update on public.vt_mes for each row execute function public.auditar();
insert into public.dados_versao (tabela) values ('vt_mes') on conflict (tabela) do nothing;

-- RLS: lê e grava só quem abre telas da folha que usam o VT
alter table public.vt_mes enable row level security;
create policy vt_mes_ver on public.vt_mes for select to authenticated
  using ((select public.usuario_ativo()) and (select public.pode_alguma(array['vale_transporte', 'holerites', 'custo_pessoal', 'rescisao', 'pagar'])));
create policy vt_mes_incluir on public.vt_mes for insert to authenticated with check ((select public.pode_alguma(array['vale_transporte'])));
create policy vt_mes_alterar on public.vt_mes for update to authenticated
  using ((select public.pode_alguma(array['vale_transporte']))) with check ((select public.pode_alguma(array['vale_transporte'])));
revoke all on public.vt_mes from anon, authenticated;
grant select, insert, update on public.vt_mes to authenticated;
alter publication supabase_realtime add table public.vt_mes;

-- A tela nova lê o que a folha lê (colaboradores com salário, escala, férias, feriados, eventos)
-- e grava contas a pagar: soma 'vale_transporte' nas regras restritivas que já liberam o 13º.
do $$
declare r record; q text; w text;
begin
  for r in select tablename, policyname, cmd, qual, with_check from pg_policies
           where schemaname = 'public' and policyname like '%\_perfil\_%'
             and (qual like '%''decimo''::text%' or with_check like '%''decimo''::text%')
             and (cmd = 'SELECT' or tablename = 'contas_pagar') and cmd <> 'DELETE'
  loop
    q := replace(r.qual, '''decimo''::text', '''decimo''::text, ''vale_transporte''::text');
    w := replace(r.with_check, '''decimo''::text', '''decimo''::text, ''vale_transporte''::text');
    if r.qual is not null and r.with_check is not null then
      execute format('alter policy %I on public.%I using (%s) with check (%s)', r.policyname, r.tablename, q, w);
    elsif r.qual is not null then
      execute format('alter policy %I on public.%I using (%s)', r.policyname, r.tablename, q);
    else
      execute format('alter policy %I on public.%I with check (%s)', r.policyname, r.tablename, w);
    end if;
  end loop;
end $$;
