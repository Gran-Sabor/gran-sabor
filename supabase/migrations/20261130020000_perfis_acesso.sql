-- =====================================================================
-- Gran Sabor · perfis de acesso (revisão de 30/11/2026, item 1.6)
-- Perfis: Gestor (todas as telas, menos Rescisão), Financeiro, Caixa, Gerente e Compras.
-- No cadastro do usuário dá para somar telas avulsas ao perfil (telas_extra).
-- Rescisão continua só com quem tem usuarios.acesso_rescisao (Fernanda e Alexandre),
-- acima de qualquer perfil (migração 20261129200000).
--
-- O bloqueio é no BANCO, não só no menu: cada tabela ganha regras RESTRITIVAS
-- (somam-se às que já existiam) que exigem uma das telas que usam aquele dado.
-- Ex.: salário e CPF (colaboradores) só para quem tem uma tela de RH; contas a pagar
-- só para Financeiro e as telas de RH que geram conta. Quem não tem tela de RH lê só
-- o básico do colaborador (colaboradores_basico: nome, cargo, unidade, turno).
-- Usuário novo nasce SEM perfil: não vê nenhuma tela até o gestor escolher o perfil.
-- =====================================================================

/* ---------- Perfis ---------- */
create table public.perfis (
  codigo         text primary key check (codigo ~ '^[a-z_]{2,20}$'),
  nome           text not null check (length(trim(nome)) between 2 and 40),
  descricao      text,
  todas_telas    boolean not null default false,
  telas          text[] not null default '{}',
  ativo          boolean not null default true,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) default auth.uid(),
  constraint perfis_gestor_tudo check (codigo <> 'gestor' or (todas_telas and ativo))
);
comment on table public.perfis is 'Perfis de acesso: telas que cada perfil abre (o gestor abre todas, menos Rescisão)';
create trigger perfis_atualizacao before update on public.perfis for each row execute function public.marcar_atualizacao();

insert into public.perfis (codigo, nome, descricao, todas_telas, telas) values
  ('gestor', 'Gestor', 'Acesso total (a Rescisão fica só com quem tem a marca de rescisão)', true, '{}'),
  ('financeiro', 'Financeiro', 'Contas a pagar e a receber, conciliação, notas de entrada, cadastros financeiros e indicadores', false,
    array['inicio','pagar','receber','fluxo','conciliacao','conciliacao_cartoes','dividas','faturamento_pj','vendas_dia','fechamento_cx',
          'notas_entrada','fornecedores','clientes','plano_contas','grupos_financeiros','contas_bancarias','centros_custo',
          'resultado','cmv','comparativo','orcamento','notas_emitidas','pendencias_fis','conferencia']),
  ('caixa', 'Caixa', 'Frente de caixa (PDV) e abertura/fechamento do caixa', false,
    array['inicio','caixa','fechamento_cx']),
  ('gerente', 'Gerente', 'Loja: vendas, cozinha, estoque, escala e faltas', false,
    array['inicio','caixa','vendas_dia','fechamento_cx','delivery','ficha_tecnica','producao','cortes','posicao','movimentos',
          'transferencias','perdas','inventario','escala','faltas_freelas','pedidos_compra','sugestao','comparativo']),
  ('compras', 'Compras', 'Pedidos, notas de entrada (XML), estoque, insumos e fornecedores', false,
    array['inicio','pedidos_compra','notas_entrada','sugestao','posicao','movimentos','transferencias','perdas','inventario',
          'insumos','categorias_produto','fornecedores','ficha_tecnica']);

/* ---------- Usuário: perfil e telas avulsas ---------- */
alter table public.usuarios
  add column if not exists perfil text references public.perfis (codigo) on update cascade,
  add column if not exists telas_extra text[] not null default '{}',
  add column if not exists atualizado_em timestamptz not null default now(),
  add column if not exists atualizado_por uuid references auth.users (id);
comment on column public.usuarios.perfil is 'Perfil de acesso. Sem perfil = não abre nenhuma tela';
comment on column public.usuarios.telas_extra is 'Telas somadas ao perfil só para esta pessoa';

-- Quem já usa o sistema hoje (Alexandre e Fernanda) entra como gestor
update public.usuarios set perfil = 'gestor' where perfil is null;

/* ---------- O que a pessoa logada pode abrir ---------- */
-- '*' = todas (gestor). A Rescisão nunca vem daqui: é pela marca acesso_rescisao.
create or replace function public.minhas_telas()
returns text[]
language sql stable security definer
set search_path = ''
as $$
  select case
    when u.id is null or not u.ativo then '{}'::text[]
    when p.todas_telas then array['*']
    else array(select distinct x from unnest(coalesce(p.telas, '{}') || u.telas_extra || array['inicio']) x where x <> 'rescisao')
  end
  from (select 1) um
  left join public.usuarios u on u.id = auth.uid()
  left join public.perfis p on p.codigo = u.perfil and p.ativo;
$$;
revoke all on function public.minhas_telas() from public, anon;
grant execute on function public.minhas_telas() to authenticated;

create or replace function public.pode_tela(p_tela text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case when p_tela = 'rescisao' then public.pode_rescisao()
              else (select '*' = any(t) or p_tela = any(t) from (select public.minhas_telas() t) x) end;
$$;
revoke all on function public.pode_tela(text) from public, anon;
grant execute on function public.pode_tela(text) to authenticated;

create or replace function public.pode_alguma(p_telas text[])
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from unnest(p_telas) t where public.pode_tela(t));
$$;
revoke all on function public.pode_alguma(text[]) from public, anon;
grant execute on function public.pode_alguma(text[]) to authenticated;

/* ---------- Quem muda perfis e usuários: só quem abre "Usuários e acessos" ---------- */
alter table public.perfis enable row level security;
create policy perfis_ver on public.perfis for select to authenticated using (public.usuario_ativo());
create policy perfis_incluir on public.perfis for insert to authenticated with check ((select public.pode_tela('usuarios')));
create policy perfis_alterar on public.perfis for update to authenticated
  using ((select public.pode_tela('usuarios'))) with check ((select public.pode_tela('usuarios')));
revoke all on public.perfis from anon;
revoke delete, truncate on public.perfis from authenticated;   -- perfil não se apaga: inativa
grant select, insert, update on public.perfis to authenticated;

-- usuarios: o gestor muda nome, perfil, telas avulsas e ativo. A marca da rescisão e o e-mail ninguém muda pela tela.
create trigger usuarios_atualizacao before update on public.usuarios for each row execute function public.marcar_atualizacao();
create or replace function public.usuarios_proteger()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id = auth.uid() and (new.perfil is distinct from old.perfil or new.ativo is distinct from old.ativo) then
    raise exception 'Você não pode mudar o próprio perfil nem se desativar. Peça a outro gestor.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger usuarios_proteger before update on public.usuarios for each row execute function public.usuarios_proteger();

create policy usuarios_alterar on public.usuarios for update to authenticated
  using ((select public.pode_tela('usuarios'))) with check ((select public.pode_tela('usuarios')));
revoke insert, update, delete, truncate on public.usuarios from anon, authenticated;
grant update (nome, perfil, telas_extra, ativo) on public.usuarios to authenticated;

/* ---------- Colaborador básico (sem salário, CPF, Pix): para quem não tem tela de RH ---------- */
create view public.colaboradores_basico as
  select id, matricula, nome, cargo, unidade_id, admissao, demissao, turno, situacao, criado_em, atualizado_em
  from public.colaboradores
  where public.usuario_ativo();
comment on view public.colaboradores_basico is 'Nome, cargo, unidade e turno dos colaboradores, para escala, PDV e telas sem acesso ao RH';
revoke all on public.colaboradores_basico from anon, authenticated;
grant select on public.colaboradores_basico to authenticated;

/* ---------- Ao vivo: mudou perfil ou usuário, a casca refaz o menu na hora ---------- */
create trigger perfis_versao after insert or update or delete on public.perfis for each statement execute function public.subir_versao();
create trigger usuarios_versao after insert or update or delete on public.usuarios for each statement execute function public.subir_versao();
insert into public.dados_versao (tabela) values ('perfis'), ('usuarios') on conflict (tabela) do nothing;
alter publication supabase_realtime add table public.perfis;

/* ---------- Regras restritivas por tela em cada tabela ---------- */
-- Somam-se (E) às regras que já existiam. "ler" ausente = todo usuário ativo lê (cadastros de consulta).
-- colaboradores
create policy colaboradores_perfil_ler on public.colaboradores as restrictive for select to authenticated
  using ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal'])));
create policy colaboradores_perfil_incluir on public.colaboradores as restrictive for insert to authenticated with check ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal'])));
create policy colaboradores_perfil_alterar on public.colaboradores as restrictive for update to authenticated using ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal']))) with check ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal'])));
create policy colaboradores_perfil_apagar on public.colaboradores as restrictive for delete to authenticated using ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal'])));
-- lancamentos
create policy lancamentos_perfil_ler on public.lancamentos as restrictive for select to authenticated
  using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy lancamentos_perfil_incluir on public.lancamentos as restrictive for insert to authenticated with check ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy lancamentos_perfil_alterar on public.lancamentos as restrictive for update to authenticated using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao']))) with check ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy lancamentos_perfil_apagar on public.lancamentos as restrictive for delete to authenticated using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
-- adiantamentos
create policy adiantamentos_perfil_ler on public.adiantamentos as restrictive for select to authenticated
  using ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal'])));
create policy adiantamentos_perfil_incluir on public.adiantamentos as restrictive for insert to authenticated with check ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal'])));
create policy adiantamentos_perfil_alterar on public.adiantamentos as restrictive for update to authenticated using ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal']))) with check ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal'])));
create policy adiantamentos_perfil_apagar on public.adiantamentos as restrictive for delete to authenticated using ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal'])));
-- fechamentos_folha
create policy fechamentos_folha_perfil_ler on public.fechamentos_folha as restrictive for select to authenticated
  using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy fechamentos_folha_perfil_incluir on public.fechamentos_folha as restrictive for insert to authenticated with check ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal'])));
create policy fechamentos_folha_perfil_alterar on public.fechamentos_folha as restrictive for update to authenticated using ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal']))) with check ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal'])));
create policy fechamentos_folha_perfil_apagar on public.fechamentos_folha as restrictive for delete to authenticated using ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal'])));
-- holerites_contador
create policy holerites_contador_perfil_ler on public.holerites_contador as restrictive for select to authenticated
  using ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal'])));
create policy holerites_contador_perfil_incluir on public.holerites_contador as restrictive for insert to authenticated with check ((select public.pode_alguma(array['holerites_contador'])));
create policy holerites_contador_perfil_alterar on public.holerites_contador as restrictive for update to authenticated using ((select public.pode_alguma(array['holerites_contador']))) with check ((select public.pode_alguma(array['holerites_contador'])));
create policy holerites_contador_perfil_apagar on public.holerites_contador as restrictive for delete to authenticated using ((select public.pode_alguma(array['holerites_contador'])));
-- eventos_folha
create policy eventos_folha_perfil_ler on public.eventos_folha as restrictive for select to authenticated
  using ((select public.pode_alguma(array['colaboradores', 'escala_config', 'lancamentos', 'consumo_interno', 'adiantamento', 'holerites', 'holerites_contador', 'decimo', 'ferias', 'experiencia', 'rescisao', 'eventos_folha', 'custo_pessoal'])));
create policy eventos_folha_perfil_incluir on public.eventos_folha as restrictive for insert to authenticated with check ((select public.pode_alguma(array['eventos_folha', 'holerites_contador'])));
create policy eventos_folha_perfil_alterar on public.eventos_folha as restrictive for update to authenticated using ((select public.pode_alguma(array['eventos_folha', 'holerites_contador']))) with check ((select public.pode_alguma(array['eventos_folha', 'holerites_contador'])));
create policy eventos_folha_perfil_apagar on public.eventos_folha as restrictive for delete to authenticated using ((select public.pode_alguma(array['eventos_folha', 'holerites_contador'])));
-- ferias
create policy ferias_perfil_ler on public.ferias as restrictive for select to authenticated
  using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy ferias_perfil_incluir on public.ferias as restrictive for insert to authenticated with check ((select public.pode_alguma(array['ferias', 'colaboradores', 'rescisao'])));
create policy ferias_perfil_alterar on public.ferias as restrictive for update to authenticated using ((select public.pode_alguma(array['ferias', 'colaboradores', 'rescisao']))) with check ((select public.pode_alguma(array['ferias', 'colaboradores', 'rescisao'])));
create policy ferias_perfil_apagar on public.ferias as restrictive for delete to authenticated using ((select public.pode_alguma(array['ferias', 'colaboradores', 'rescisao'])));
-- contratos_experiencia
create policy contratos_experiencia_perfil_ler on public.contratos_experiencia as restrictive for select to authenticated
  using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy contratos_experiencia_perfil_incluir on public.contratos_experiencia as restrictive for insert to authenticated with check ((select public.pode_alguma(array['experiencia', 'colaboradores', 'rescisao'])));
create policy contratos_experiencia_perfil_alterar on public.contratos_experiencia as restrictive for update to authenticated using ((select public.pode_alguma(array['experiencia', 'colaboradores', 'rescisao']))) with check ((select public.pode_alguma(array['experiencia', 'colaboradores', 'rescisao'])));
create policy contratos_experiencia_perfil_apagar on public.contratos_experiencia as restrictive for delete to authenticated using ((select public.pode_alguma(array['experiencia', 'colaboradores', 'rescisao'])));
-- autorizacoes_consumo
create policy autorizacoes_consumo_perfil_incluir on public.autorizacoes_consumo as restrictive for insert to authenticated with check ((select public.pode_alguma(array['consumo_interno', 'colaboradores'])));
create policy autorizacoes_consumo_perfil_alterar on public.autorizacoes_consumo as restrictive for update to authenticated using ((select public.pode_alguma(array['consumo_interno', 'colaboradores']))) with check ((select public.pode_alguma(array['consumo_interno', 'colaboradores'])));
create policy autorizacoes_consumo_perfil_apagar on public.autorizacoes_consumo as restrictive for delete to authenticated using ((select public.pode_alguma(array['consumo_interno', 'colaboradores'])));
-- escala_turnos
create policy escala_turnos_perfil_incluir on public.escala_turnos as restrictive for insert to authenticated with check ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy escala_turnos_perfil_alterar on public.escala_turnos as restrictive for update to authenticated using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao']))) with check ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy escala_turnos_perfil_apagar on public.escala_turnos as restrictive for delete to authenticated using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
-- escala_funcionamento
create policy escala_funcionamento_perfil_incluir on public.escala_funcionamento as restrictive for insert to authenticated with check ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy escala_funcionamento_perfil_alterar on public.escala_funcionamento as restrictive for update to authenticated using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao']))) with check ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy escala_funcionamento_perfil_apagar on public.escala_funcionamento as restrictive for delete to authenticated using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
-- escala_padrao
create policy escala_padrao_perfil_incluir on public.escala_padrao as restrictive for insert to authenticated with check ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy escala_padrao_perfil_alterar on public.escala_padrao as restrictive for update to authenticated using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao']))) with check ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy escala_padrao_perfil_apagar on public.escala_padrao as restrictive for delete to authenticated using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
-- escala_dias
create policy escala_dias_perfil_incluir on public.escala_dias as restrictive for insert to authenticated with check ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy escala_dias_perfil_alterar on public.escala_dias as restrictive for update to authenticated using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao']))) with check ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy escala_dias_perfil_apagar on public.escala_dias as restrictive for delete to authenticated using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
-- feriados
create policy feriados_perfil_incluir on public.feriados as restrictive for insert to authenticated with check ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy feriados_perfil_alterar on public.feriados as restrictive for update to authenticated using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao']))) with check ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
create policy feriados_perfil_apagar on public.feriados as restrictive for delete to authenticated using ((select public.pode_alguma(array['adiantamento', 'colaboradores', 'consumo_interno', 'custo_pessoal', 'decimo', 'escala', 'escala_config', 'eventos_folha', 'experiencia', 'faltas_freelas', 'ferias', 'holerites', 'holerites_contador', 'lancamentos', 'rescisao'])));
-- freelancers
create policy freelancers_perfil_incluir on public.freelancers as restrictive for insert to authenticated with check ((select public.pode_alguma(array['escala', 'escala_config', 'faltas_freelas'])));
create policy freelancers_perfil_alterar on public.freelancers as restrictive for update to authenticated using ((select public.pode_alguma(array['escala', 'escala_config', 'faltas_freelas']))) with check ((select public.pode_alguma(array['escala', 'escala_config', 'faltas_freelas'])));
create policy freelancers_perfil_apagar on public.freelancers as restrictive for delete to authenticated using ((select public.pode_alguma(array['escala', 'escala_config', 'faltas_freelas'])));
-- freela_diarias
create policy freela_diarias_perfil_incluir on public.freela_diarias as restrictive for insert to authenticated with check ((select public.pode_alguma(array['escala', 'escala_config', 'faltas_freelas'])));
create policy freela_diarias_perfil_alterar on public.freela_diarias as restrictive for update to authenticated using ((select public.pode_alguma(array['escala', 'escala_config', 'faltas_freelas']))) with check ((select public.pode_alguma(array['escala', 'escala_config', 'faltas_freelas'])));
create policy freela_diarias_perfil_apagar on public.freela_diarias as restrictive for delete to authenticated using ((select public.pode_alguma(array['escala', 'escala_config', 'faltas_freelas'])));
-- contas_pagar
create policy contas_pagar_perfil_ler on public.contas_pagar as restrictive for select to authenticated
  using ((select public.pode_alguma(array['adiantamento', 'cmv', 'comparativo', 'conciliacao', 'conciliacao_cartoes', 'contas_bancarias', 'decimo', 'dividas', 'escala', 'faltas_freelas', 'faturamento_pj', 'fechamento_cx', 'ferias', 'fluxo', 'grupos_financeiros', 'holerites', 'notas_entrada', 'orcamento', 'pagar', 'plano_contas', 'receber', 'rescisao', 'resultado'])));
create policy contas_pagar_perfil_incluir on public.contas_pagar as restrictive for insert to authenticated with check ((select public.pode_alguma(array['adiantamento', 'cmv', 'comparativo', 'conciliacao', 'conciliacao_cartoes', 'contas_bancarias', 'decimo', 'dividas', 'escala', 'faltas_freelas', 'faturamento_pj', 'ferias', 'fluxo', 'grupos_financeiros', 'holerites', 'notas_entrada', 'orcamento', 'pagar', 'plano_contas', 'receber', 'rescisao', 'resultado'])));
create policy contas_pagar_perfil_alterar on public.contas_pagar as restrictive for update to authenticated using ((select public.pode_alguma(array['adiantamento', 'cmv', 'comparativo', 'conciliacao', 'conciliacao_cartoes', 'contas_bancarias', 'decimo', 'dividas', 'escala', 'faltas_freelas', 'faturamento_pj', 'ferias', 'fluxo', 'grupos_financeiros', 'holerites', 'notas_entrada', 'orcamento', 'pagar', 'plano_contas', 'receber', 'rescisao', 'resultado']))) with check ((select public.pode_alguma(array['adiantamento', 'cmv', 'comparativo', 'conciliacao', 'conciliacao_cartoes', 'contas_bancarias', 'decimo', 'dividas', 'escala', 'faltas_freelas', 'faturamento_pj', 'ferias', 'fluxo', 'grupos_financeiros', 'holerites', 'notas_entrada', 'orcamento', 'pagar', 'plano_contas', 'receber', 'rescisao', 'resultado'])));
create policy contas_pagar_perfil_apagar on public.contas_pagar as restrictive for delete to authenticated using ((select public.pode_alguma(array['adiantamento', 'cmv', 'comparativo', 'conciliacao', 'conciliacao_cartoes', 'contas_bancarias', 'decimo', 'dividas', 'escala', 'faltas_freelas', 'faturamento_pj', 'ferias', 'fluxo', 'grupos_financeiros', 'holerites', 'notas_entrada', 'orcamento', 'pagar', 'plano_contas', 'receber', 'rescisao', 'resultado'])));
-- contas_receber
create policy contas_receber_perfil_ler on public.contas_receber as restrictive for select to authenticated
  using ((select public.pode_alguma(array['pagar', 'receber', 'faturamento_pj', 'fluxo', 'conciliacao', 'conciliacao_cartoes', 'dividas', 'plano_contas', 'grupos_financeiros', 'contas_bancarias', 'notas_entrada', 'fechamento_cx', 'resultado', 'cmv', 'comparativo', 'orcamento'])));
create policy contas_receber_perfil_incluir on public.contas_receber as restrictive for insert to authenticated with check ((select public.pode_alguma(array['pagar', 'receber', 'faturamento_pj', 'fluxo', 'conciliacao', 'conciliacao_cartoes', 'dividas', 'plano_contas', 'grupos_financeiros', 'contas_bancarias', 'notas_entrada', 'resultado', 'cmv', 'comparativo', 'orcamento'])));
create policy contas_receber_perfil_alterar on public.contas_receber as restrictive for update to authenticated using ((select public.pode_alguma(array['pagar', 'receber', 'faturamento_pj', 'fluxo', 'conciliacao', 'conciliacao_cartoes', 'dividas', 'plano_contas', 'grupos_financeiros', 'contas_bancarias', 'notas_entrada', 'resultado', 'cmv', 'comparativo', 'orcamento']))) with check ((select public.pode_alguma(array['pagar', 'receber', 'faturamento_pj', 'fluxo', 'conciliacao', 'conciliacao_cartoes', 'dividas', 'plano_contas', 'grupos_financeiros', 'contas_bancarias', 'notas_entrada', 'resultado', 'cmv', 'comparativo', 'orcamento'])));
create policy contas_receber_perfil_apagar on public.contas_receber as restrictive for delete to authenticated using ((select public.pode_alguma(array['pagar', 'receber', 'faturamento_pj', 'fluxo', 'conciliacao', 'conciliacao_cartoes', 'dividas', 'plano_contas', 'grupos_financeiros', 'contas_bancarias', 'notas_entrada', 'resultado', 'cmv', 'comparativo', 'orcamento'])));
-- extrato_lancamentos
create policy extrato_lancamentos_perfil_ler on public.extrato_lancamentos as restrictive for select to authenticated
  using ((select public.pode_alguma(array['pagar', 'receber', 'faturamento_pj', 'fluxo', 'conciliacao', 'conciliacao_cartoes', 'dividas', 'plano_contas', 'grupos_financeiros', 'contas_bancarias', 'notas_entrada', 'fechamento_cx', 'resultado', 'cmv', 'comparativo', 'orcamento'])));
create policy extrato_lancamentos_perfil_incluir on public.extrato_lancamentos as restrictive for insert to authenticated with check ((select public.pode_alguma(array['pagar', 'receber', 'faturamento_pj', 'fluxo', 'conciliacao', 'conciliacao_cartoes', 'dividas', 'plano_contas', 'grupos_financeiros', 'contas_bancarias', 'notas_entrada', 'resultado', 'cmv', 'comparativo', 'orcamento'])));
create policy extrato_lancamentos_perfil_alterar on public.extrato_lancamentos as restrictive for update to authenticated using ((select public.pode_alguma(array['pagar', 'receber', 'faturamento_pj', 'fluxo', 'conciliacao', 'conciliacao_cartoes', 'dividas', 'plano_contas', 'grupos_financeiros', 'contas_bancarias', 'notas_entrada', 'resultado', 'cmv', 'comparativo', 'orcamento']))) with check ((select public.pode_alguma(array['pagar', 'receber', 'faturamento_pj', 'fluxo', 'conciliacao', 'conciliacao_cartoes', 'dividas', 'plano_contas', 'grupos_financeiros', 'contas_bancarias', 'notas_entrada', 'resultado', 'cmv', 'comparativo', 'orcamento'])));
create policy extrato_lancamentos_perfil_apagar on public.extrato_lancamentos as restrictive for delete to authenticated using ((select public.pode_alguma(array['pagar', 'receber', 'faturamento_pj', 'fluxo', 'conciliacao', 'conciliacao_cartoes', 'dividas', 'plano_contas', 'grupos_financeiros', 'contas_bancarias', 'notas_entrada', 'resultado', 'cmv', 'comparativo', 'orcamento'])));
-- contas_bancarias
create policy contas_bancarias_perfil_ler on public.contas_bancarias as restrictive for select to authenticated
  using ((select public.pode_alguma(array['pagar', 'receber', 'faturamento_pj', 'fluxo', 'conciliacao', 'conciliacao_cartoes', 'dividas', 'plano_contas', 'grupos_financeiros', 'contas_bancarias', 'notas_entrada', 'fechamento_cx', 'resultado', 'cmv', 'comparativo', 'orcamento'])));
create policy contas_bancarias_perfil_incluir on public.contas_bancarias as restrictive for insert to authenticated with check ((select public.pode_alguma(array['contas_bancarias'])));
create policy contas_bancarias_perfil_alterar on public.contas_bancarias as restrictive for update to authenticated using ((select public.pode_alguma(array['contas_bancarias']))) with check ((select public.pode_alguma(array['contas_bancarias'])));
create policy contas_bancarias_perfil_apagar on public.contas_bancarias as restrictive for delete to authenticated using ((select public.pode_alguma(array['contas_bancarias'])));
-- categorias_financeiras
create policy categorias_financeiras_perfil_incluir on public.categorias_financeiras as restrictive for insert to authenticated with check ((select public.pode_alguma(array['plano_contas', 'grupos_financeiros'])));
create policy categorias_financeiras_perfil_alterar on public.categorias_financeiras as restrictive for update to authenticated using ((select public.pode_alguma(array['plano_contas', 'grupos_financeiros']))) with check ((select public.pode_alguma(array['plano_contas', 'grupos_financeiros'])));
create policy categorias_financeiras_perfil_apagar on public.categorias_financeiras as restrictive for delete to authenticated using ((select public.pode_alguma(array['plano_contas', 'grupos_financeiros'])));
-- grupos_financeiros
create policy grupos_financeiros_perfil_incluir on public.grupos_financeiros as restrictive for insert to authenticated with check ((select public.pode_alguma(array['grupos_financeiros', 'plano_contas'])));
create policy grupos_financeiros_perfil_alterar on public.grupos_financeiros as restrictive for update to authenticated using ((select public.pode_alguma(array['grupos_financeiros', 'plano_contas']))) with check ((select public.pode_alguma(array['grupos_financeiros', 'plano_contas'])));
create policy grupos_financeiros_perfil_apagar on public.grupos_financeiros as restrictive for delete to authenticated using ((select public.pode_alguma(array['grupos_financeiros', 'plano_contas'])));
-- produtos
create policy produtos_perfil_incluir on public.produtos as restrictive for insert to authenticated with check ((select public.pode_alguma(array['produtos'])));
create policy produtos_perfil_alterar on public.produtos as restrictive for update to authenticated using ((select public.pode_alguma(array['produtos']))) with check ((select public.pode_alguma(array['produtos'])));
create policy produtos_perfil_apagar on public.produtos as restrictive for delete to authenticated using ((select public.pode_alguma(array['produtos'])));
-- produto_precos
create policy produto_precos_perfil_incluir on public.produto_precos as restrictive for insert to authenticated with check ((select public.pode_alguma(array['produtos'])));
create policy produto_precos_perfil_alterar on public.produto_precos as restrictive for update to authenticated using ((select public.pode_alguma(array['produtos']))) with check ((select public.pode_alguma(array['produtos'])));
create policy produto_precos_perfil_apagar on public.produto_precos as restrictive for delete to authenticated using ((select public.pode_alguma(array['produtos'])));
-- categorias_produto
create policy categorias_produto_perfil_incluir on public.categorias_produto as restrictive for insert to authenticated with check ((select public.pode_alguma(array['categorias_produto', 'produtos', 'insumos'])));
create policy categorias_produto_perfil_alterar on public.categorias_produto as restrictive for update to authenticated using ((select public.pode_alguma(array['categorias_produto', 'produtos', 'insumos']))) with check ((select public.pode_alguma(array['categorias_produto', 'produtos', 'insumos'])));
create policy categorias_produto_perfil_apagar on public.categorias_produto as restrictive for delete to authenticated using ((select public.pode_alguma(array['categorias_produto', 'produtos', 'insumos'])));
-- insumos
create policy insumos_perfil_incluir on public.insumos as restrictive for insert to authenticated with check ((select public.pode_alguma(array['insumos', 'notas_entrada', 'ficha_tecnica', 'produtos'])));
create policy insumos_perfil_alterar on public.insumos as restrictive for update to authenticated using ((select public.pode_alguma(array['insumos', 'notas_entrada', 'ficha_tecnica', 'produtos']))) with check ((select public.pode_alguma(array['insumos', 'notas_entrada', 'ficha_tecnica', 'produtos'])));
create policy insumos_perfil_apagar on public.insumos as restrictive for delete to authenticated using ((select public.pode_alguma(array['insumos', 'notas_entrada', 'ficha_tecnica', 'produtos'])));
-- insumo_codigos
create policy insumo_codigos_perfil_incluir on public.insumo_codigos as restrictive for insert to authenticated with check ((select public.pode_alguma(array['insumos', 'notas_entrada', 'ficha_tecnica', 'produtos'])));
create policy insumo_codigos_perfil_alterar on public.insumo_codigos as restrictive for update to authenticated using ((select public.pode_alguma(array['insumos', 'notas_entrada', 'ficha_tecnica', 'produtos']))) with check ((select public.pode_alguma(array['insumos', 'notas_entrada', 'ficha_tecnica', 'produtos'])));
create policy insumo_codigos_perfil_apagar on public.insumo_codigos as restrictive for delete to authenticated using ((select public.pode_alguma(array['insumos', 'notas_entrada', 'ficha_tecnica', 'produtos'])));
-- unidades
create policy unidades_perfil_incluir on public.unidades as restrictive for insert to authenticated with check ((select public.pode_alguma(array['unidades'])));
create policy unidades_perfil_alterar on public.unidades as restrictive for update to authenticated using ((select public.pode_alguma(array['unidades']))) with check ((select public.pode_alguma(array['unidades'])));
create policy unidades_perfil_apagar on public.unidades as restrictive for delete to authenticated using ((select public.pode_alguma(array['unidades'])));
-- caixas
create policy caixas_perfil_incluir on public.caixas as restrictive for insert to authenticated with check ((select public.pode_alguma(array['caixa', 'fechamento_cx', 'vendas_dia', 'faturamento_pj', 'conciliacao_cartoes'])));
create policy caixas_perfil_alterar on public.caixas as restrictive for update to authenticated using ((select public.pode_alguma(array['caixa', 'fechamento_cx', 'vendas_dia', 'faturamento_pj', 'conciliacao_cartoes']))) with check ((select public.pode_alguma(array['caixa', 'fechamento_cx', 'vendas_dia', 'faturamento_pj', 'conciliacao_cartoes'])));
create policy caixas_perfil_apagar on public.caixas as restrictive for delete to authenticated using ((select public.pode_alguma(array['caixa', 'fechamento_cx', 'vendas_dia', 'faturamento_pj', 'conciliacao_cartoes'])));
-- vendas
create policy vendas_perfil_incluir on public.vendas as restrictive for insert to authenticated with check ((select public.pode_alguma(array['caixa', 'fechamento_cx', 'vendas_dia', 'faturamento_pj', 'conciliacao_cartoes'])));
create policy vendas_perfil_alterar on public.vendas as restrictive for update to authenticated using ((select public.pode_alguma(array['caixa', 'fechamento_cx', 'vendas_dia', 'faturamento_pj', 'conciliacao_cartoes']))) with check ((select public.pode_alguma(array['caixa', 'fechamento_cx', 'vendas_dia', 'faturamento_pj', 'conciliacao_cartoes'])));
create policy vendas_perfil_apagar on public.vendas as restrictive for delete to authenticated using ((select public.pode_alguma(array['caixa', 'fechamento_cx', 'vendas_dia', 'faturamento_pj', 'conciliacao_cartoes'])));
