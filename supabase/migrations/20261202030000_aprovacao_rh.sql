-- =====================================================================
-- Gran Sabor · aprovação do RH (pacote 1 da revisão pela Drogarema, 02/12/2026)
-- Decisão do Alexandre: quem APROVA é a Fernanda; a Michele faz o
-- administrativo do RH com apoio da Sabrina. Por isso:
--   · marca da PESSOA usuarios.aprova_rh (como a da rescisão): só quem tem
--     a marca aprova o que foge do normal (vale-transporte com diferença,
--     e as próximas telas: adiantamento, 13º, faltas não descontadas...).
--     Ligar: Supabase › Table Editor › usuarios › linha da Fernanda ›
--     aprova_rh = true. Ninguém liga pela tela.
--   · perfil novo "RH" (Michele e Sabrina): telas de Pessoas e RH, menos a
--     Rescisão (que segue só com a marca acesso_rescisao).
--   · o banco barra a aprovação de quem não tem a marca (gatilho).
-- Nenhum e-mail aqui: o repositório é público.
-- =====================================================================

alter table public.usuarios add column if not exists aprova_rh boolean not null default false;
comment on column public.usuarios.aprova_rh is 'Aprova o que foge do normal no RH (Fernanda). Vale acima de qualquer perfil; liga-se só no banco';

create or replace function public.pode_aprovar_rh()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.usuarios u where u.id = auth.uid() and u.ativo and u.aprova_rh);
$$;
revoke all on function public.pode_aprovar_rh() from public, anon;
grant execute on function public.pode_aprovar_rh() to authenticated;

-- Registro com decisão do aprovador (dados->>'gestorEm'): só quem tem a marca grava ou muda a decisão
create or replace function public.aprovacao_rh_proteger()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.pode_aprovar_rh() and (
       -- gravar ou mudar a decisão
       ((new.dados->>'gestorEm') is distinct from (case when tg_op = 'UPDATE' then old.dados->>'gestorEm' end) and (new.dados->>'gestorEm') is not null)
       -- tirar da fila de aprovação direto para lançado (sem passar pela Fernanda)
    or (tg_op = 'UPDATE' and old.dados->>'status' = 'aguardando' and new.dados->>'status' = 'lancado')) then
    raise exception 'Só quem aprova o RH (Fernanda) pode aprovar ou recusar.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger vt_mes_aprovacao before insert or update on public.vt_mes for each row execute function public.aprovacao_rh_proteger();

-- Perfil RH (Michele e Sabrina)
insert into public.perfis (codigo, nome, descricao, todas_telas, telas) values
  ('rh', 'RH', 'Pessoas e RH: cadastro, escala, faltas, lançamentos, adiantamento, vale-transporte, folha, 13º, férias e eventos (a Rescisão fica com a marca própria)', false,
    array['inicio', 'aprovacoes_rh', 'colaboradores', 'escala', 'escala_config', 'faltas_freelas', 'custo_pessoal', 'lancamentos', 'consumo_interno', 'adiantamento',
          'vale_transporte', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'eventos_folha'])
on conflict (codigo) do nothing;

-- Tela Aprovações do RH lê o vale-transporte
drop policy if exists vt_mes_ver on public.vt_mes;
create policy vt_mes_ver on public.vt_mes for select to authenticated
  using ((select public.usuario_ativo()) and (select public.pode_alguma(array['vale_transporte', 'aprovacoes_rh', 'holerites', 'custo_pessoal', 'rescisao', 'pagar'])));
