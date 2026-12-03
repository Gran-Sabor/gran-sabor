-- Gravação exige a tela (pedido do Alexandre, 03/12/2026).
--
-- Uma análise externa apontou que em vendas e caixas (e em outras tabelas do mesmo jeito) a regra
-- PERMISSIVA de incluir/alterar/apagar só confere usuario_ativo(). Conferido no banco em 03/12/2026:
-- hoje NÃO há buraco, porque cada uma dessas tabelas tem também a regra RESTRITIVA <tabela>_perfil_*
-- com pode_alguma(telas), e regra restritiva sempre soma com E (perfil Compras/RH tentou alterar caixa:
-- 0 linhas; incluir venda: barrado pelo RLS).
--
-- Mesmo assim a segurança ficava pendurada numa regra só: se um dia a restritiva for apagada ou trocada
-- por engano, qualquer usuário ativo voltaria a gravar. Aqui a permissão da tela entra também na regra
-- permissiva (as duas passam a exigir a tela) e o fim da migração confere o banco inteiro: se sobrar
-- regra de gravação que não exige tela, a migração para.
--
-- Leitura (select) não muda. Exclusão continua bloqueada pelo gatilho bloquear_exclusao (nada se exclui).
-- Rescisão continua só com pode_rescisao() (Fernanda e Alexandre).

do $$
declare
  p record;
  r_usando text;
  r_conferir text;
  novo_usando text;
  novo_conferir text;
begin
  for p in
    select pol.tablename, pol.policyname, pol.cmd, pol.qual, pol.with_check
    from pg_policies pol
    where pol.schemaname = 'public'
      and pol.permissive = 'PERMISSIVE'
      and pol.cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
      and coalesce(pol.qual, '') !~ 'pode_(alguma|tela|rescisao|aprovar_rh)'
      and coalesce(pol.with_check, '') !~ 'pode_(alguma|tela|rescisao|aprovar_rh)'
  loop
    -- a regra da tela que já existe como restritiva para o mesmo comando
    select string_agg('(' || coalesce(r.qual, r.with_check) || ')', ' and '),
           string_agg('(' || coalesce(r.with_check, r.qual) || ')', ' and ')
      into r_usando, r_conferir
    from pg_policies r
    where r.schemaname = 'public' and r.tablename = p.tablename
      and r.permissive = 'RESTRICTIVE' and r.cmd = p.cmd;

    if r_usando is null then
      raise exception 'Regra % em % (%) grava só com usuário ativo e não tem regra de tela: crie a regra <tabela>_perfil_* antes.',
        p.policyname, p.tablename, p.cmd;
    end if;

    if p.qual is not null then novo_usando := '(' || p.qual || ') and ' || r_usando; end if;
    if p.with_check is not null then novo_conferir := '(' || p.with_check || ') and ' || r_conferir; end if;

    if p.cmd = 'INSERT' then
      execute format('alter policy %I on public.%I with check (%s)', p.policyname, p.tablename, novo_conferir);
    elsif p.cmd = 'DELETE' then
      execute format('alter policy %I on public.%I using (%s)', p.policyname, p.tablename, novo_usando);
    elsif p.with_check is null then
      execute format('alter policy %I on public.%I using (%s)', p.policyname, p.tablename, novo_usando);
    else
      execute format('alter policy %I on public.%I using (%s) with check (%s)', p.policyname, p.tablename, novo_usando, novo_conferir);
    end if;
    novo_usando := null; novo_conferir := null;
  end loop;
end $$;

-- Conferência que fica no banco: lista toda regra que deixaria gravar sem exigir tela.
-- Vazia = tudo certo. Rodar depois de criar tabela nova: select * from public.regras_gravacao_sem_tela();
create or replace function public.regras_gravacao_sem_tela()
returns table (tabela text, regra text, comando text)
language sql stable security invoker set search_path = '' as $$
  select pol.tablename::text, pol.policyname::text, pol.cmd::text
  from pg_policies pol
  where pol.schemaname = 'public'
    and pol.permissive = 'PERMISSIVE'
    and pol.cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
    and coalesce(pol.qual, '') !~ 'pode_(alguma|tela|rescisao|aprovar_rh)'
    and coalesce(pol.with_check, '') !~ 'pode_(alguma|tela|rescisao|aprovar_rh)'
  order by 1, 2;
$$;
revoke all on function public.regras_gravacao_sem_tela() from public, anon;
grant execute on function public.regras_gravacao_sem_tela() to authenticated;

-- E toda tabela do public precisa de RLS ligado.
do $$
declare faltam text;
begin
  select string_agg(tabela || ' (' || regra || ')', ', ') into faltam from public.regras_gravacao_sem_tela();
  if faltam is not null then
    raise exception 'Ainda há regra de gravação sem tela: %', faltam;
  end if;

  select string_agg(c.relname, ', ') into faltam
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity;
  if faltam is not null then
    raise exception 'Tabela sem RLS: %', faltam;
  end if;
end $$;
