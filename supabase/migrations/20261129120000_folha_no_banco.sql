-- =====================================================================
-- Gran Sabor · lançamentos da folha no banco (ao vivo)
--
-- Antes, lançamentos do mês, consumo interno, adiantamentos e o fechamento
-- da folha ficavam só na memória da tela: fechou o navegador, perdeu, e o
-- outro computador não via. Agora cada um é uma tabela, no mesmo formato do
-- caixa/vendas do PDV (registro inteiro em "dados", colunas de busca
-- calculadas). A casca (folha-banco.js) grava o que as telas mudaram, com
-- conferência (atualizado_em), e aplica o Realtime nas listas das telas.
--
-- lancamentos            horas extras, faltas, atrasos, gratificação, quebra
--                        de caixa, consumo interno (559)... um por pessoa e mês
-- adiantamentos          vale do dia 20: um por pessoa e mês (id fixo, não
--                        duplica nem gerando em dois computadores ao mesmo tempo)
-- fechamentos_folha      foto dos totais de cada fechamento e as contas geradas
-- autorizacoes_consumo   autorização assinada de desconto do consumo (CLT 462)
-- colaboradores          ganha o que a folha do contador usa: filhos para o
--                        salário-família, cargo de confiança (40%) e quebra de
--                        caixa (valor fixo do mês)
--
-- Nada de nome, salário ou dado real aqui: tudo entra pelas telas.
-- =====================================================================

create table public.lancamentos (
  id             text primary key check (length(id) between 1 and 80),
  dados          jsonb not null check (jsonb_typeof(dados) = 'object' and dados ? 'comp' and dados ? 'colab' and dados ? 'evento'),
  comp           text generated always as (dados->>'comp') stored check (comp ~ '^[0-9]{4}-[0-9]{2}$'),
  colaborador    text generated always as (dados->>'colab') stored,
  evento         text generated always as (dados->>'evento') stored,
  venda          text generated always as (dados->>'venda') stored,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) default auth.uid()
);
comment on table public.lancamentos is 'Lançamentos da folha (horas extras, faltas, consumo interno...), registro inteiro em dados';
create index lancamentos_comp on public.lancamentos (comp, colaborador);
create unique index lancamentos_uma_por_venda on public.lancamentos (venda) where venda is not null;   -- consumo do PDV não duplica

create table public.adiantamentos (
  id             text primary key check (length(id) between 1 and 80),
  dados          jsonb not null check (jsonb_typeof(dados) = 'object' and dados ? 'comp' and dados ? 'colab'),
  comp           text generated always as (dados->>'comp') stored check (comp ~ '^[0-9]{4}-[0-9]{2}$'),
  colaborador    text generated always as (dados->>'colab') stored,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) default auth.uid()
);
comment on table public.adiantamentos is 'Adiantamento salarial (vale do dia 20), um por pessoa e mês';
create unique index adiantamentos_um_por_mes on public.adiantamentos (comp, colaborador);

create table public.fechamentos_folha (
  id             text primary key check (length(id) between 1 and 80),
  dados          jsonb not null check (jsonb_typeof(dados) = 'object' and dados ? 'comp'),
  comp           text generated always as (dados->>'comp') stored check (comp ~ '^[0-9]{4}-[0-9]{2}$'),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) default auth.uid()
);
comment on table public.fechamentos_folha is 'Fechamento da folha: foto dos totais por empresa e contas a pagar geradas. Reabrir marca reabertaEm';
create unique index fechamentos_folha_um_aberto on public.fechamentos_folha (comp) where (dados->>'reabertaEm') is null;

create table public.autorizacoes_consumo (
  id             text primary key check (length(id) between 1 and 80),
  dados          jsonb not null check (jsonb_typeof(dados) = 'object' and dados ? 'colab'),
  colaborador    text generated always as (dados->>'colab') stored,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) default auth.uid()
);
comment on table public.autorizacoes_consumo is 'Autorização assinada de desconto do consumo interno em folha (CLT art. 462)';

/* ---------- Colaborador: o que a folha do contador usa ---------- */
alter table public.colaboradores
  add column filhos_salario_familia smallint not null default 0 check (filhos_salario_familia between 0 and 20),
  add column cargo_confianca boolean not null default false,
  add column quebra_caixa numeric(10, 2) not null default 0 check (quebra_caixa >= 0);

/* ---------- Eventos do contador: incidências conferidas nos holerites ----------
   A importação do PDF cria os eventos sem incidência (o PDF não diz). Para os eventos da folha
   mensal, as bases de INSS/FGTS/IRRF impressas nos holerites mostram o que incide (63 de 64
   holerites batem com a conta do sistema). Só mexe no que ainda não foi revisado. */
update public.eventos_folha e
   set inss = v.inc, fgts = v.inc, irrf = v.inc, forma = v.forma
  from (values ('001', true, 'fixo'), ('006', true, 'valor'), ('024', true, 'horas'), ('025', true, 'horas'), ('090', true, 'calculado'),
               ('173', true, 'calculado'), ('330', true, 'calculado'), ('501', true, 'dias'), ('502', true, 'horas'), ('503', true, 'calculado'),
               ('140', false, 'calculado'), ('249', false, 'calculado'), ('299', false, 'calculado'), ('510', false, 'calculado'),
               ('559', false, 'valor'), ('561', false, 'calculado'), ('600', false, 'calculado'), ('770', false, 'calculado'), ('780', false, 'calculado'))
       as v (codigo, inc, forma)
 where e.codigo = v.codigo and not e.revisado;

/* ---------- Carimbo, versão, RLS e políticas ---------- */
do $$
declare t text;
begin
  foreach t in array array['lancamentos', 'adiantamentos', 'fechamentos_folha', 'autorizacoes_consumo'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.marcar_atualizacao()', t || '_atualizacao', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each statement execute function public.subir_versao()', t || '_versao', t);
    execute format('create index %I on public.%I (atualizado_em)', t || '_atualizado', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.usuario_ativo())', t || '_ver', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.usuario_ativo())', t || '_incluir', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.usuario_ativo()) with check (public.usuario_ativo())', t || '_alterar', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    insert into public.dados_versao (tabela) values (t) on conflict (tabela) do nothing;
  end loop;
end;
$$;

-- Lançamento e consumo podem ser excluídos só enquanto a folha do mês está aberta
create policy lancamentos_apagar on public.lancamentos for delete to authenticated
  using (public.usuario_ativo() and not exists (select 1 from public.fechamentos_folha f where f.comp = lancamentos.comp and (f.dados->>'reabertaEm') is null));
-- Adiantamento retirado ("não vai receber neste mês"): só enquanto a folha do mês está aberta
create policy adiantamentos_apagar on public.adiantamentos for delete to authenticated
  using (public.usuario_ativo() and not exists (select 1 from public.fechamentos_folha f where f.comp = adiantamentos.comp and (f.dados->>'reabertaEm') is null));
grant delete on public.lancamentos, public.adiantamentos to authenticated;

-- Contas a pagar geradas pela folha (salários, INSS, FGTS, adiantamento): saem ao reabrir a folha, só se não foram pagas
create policy contas_pagar_apagar_folha on public.contas_pagar for delete to authenticated
  using (public.usuario_ativo() and pago_em is null and origem = 'folha'
         and (chave_importacao like 'folha:%' or chave_importacao like 'adiantamento:%'));

/* ---------- Realtime ---------- */
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.lancamentos, public.adiantamentos, public.fechamentos_folha, public.autorizacoes_consumo;
  end if;
end;
$$;
