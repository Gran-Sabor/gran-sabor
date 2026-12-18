-- =====================================================================
-- Colaborador básico com as regras de acesso de quem consulta (18/12/2026)
-- O aviso de segurança do Supabase (16/12) apontou que a view colaboradores_basico
-- rodava com o dono da view (security definer) e passava por cima das regras (RLS).
-- Agora a view roda com o usuário que consulta (security_invoker). O recorte
-- "só nome, cargo, unidade, turno e rateio, sem salário/CPF/Pix" fica numa função
-- num esquema que a internet não enxerga (privado), que só entrega linhas a
-- usuário ativo. Para as telas nada muda: mesmo nome, mesmas colunas, mesmo ao vivo
-- (a versão continua vindo de colaboradores pelo dados_versao).
-- =====================================================================

create schema if not exists privado;
revoke all on schema privado from public, anon;
grant usage on schema privado to authenticated;

create or replace function privado.colaboradores_basico()
returns table (
  id uuid, matricula text, nome text, cargo text, unidade_id uuid, admissao date, demissao date,
  turno text, situacao text, criado_em timestamptz, atualizado_em timestamptz, rateio jsonb
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.matricula, c.nome, c.cargo, c.unidade_id, c.admissao, c.demissao,
         c.turno, c.situacao, c.criado_em, c.atualizado_em, c.rateio
  from public.colaboradores c
  where public.usuario_ativo();
$$;
revoke all on function privado.colaboradores_basico() from public, anon;
grant execute on function privado.colaboradores_basico() to authenticated;

create or replace view public.colaboradores_basico
with (security_invoker = true) as
  select id, matricula, nome, cargo, unidade_id, admissao, demissao, turno, situacao, criado_em, atualizado_em, rateio
  from privado.colaboradores_basico();
comment on view public.colaboradores_basico is 'Nome, cargo, unidade, turno e rateio dos colaboradores (sem salário, CPF, Pix), para escala, PDV e telas sem acesso ao RH. Roda com o usuário que consulta; o recorte vem de privado.colaboradores_basico().';
revoke all on public.colaboradores_basico from anon, authenticated;
grant select on public.colaboradores_basico to authenticated;
