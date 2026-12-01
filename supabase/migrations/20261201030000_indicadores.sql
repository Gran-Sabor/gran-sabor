-- =====================================================================
-- Gran Sabor · indicadores (revisão do sistema, grupo 6) · 01/12/2026
--   · parametros (6.4): meta de CMV, imposto sobre a venda por empresa, taxa média do cartão e
--     rateio do escritório (decisão do Alexandre: PROPORCIONAL AO FATURAMENTO, editável aqui).
--     A Fernanda muda pela tela Configurações › Parâmetros; ao vivo; auditado; nada se apaga.
--   · competencia (6.7) em contas a pagar e a receber: mês a que a despesa/receita pertence (DRE).
--     Quem grava pode mandar; sem ela o banco preenche: folha/adiantamento pelo mês da folha, 13º em
--     dezembro, férias pelo início, rescisão pela saída, nota XML pela emissão, o resto pelo vencimento.
--   · vendas_resumo(de, ate) (6.6): soma as vendas por mês × unidade × tipo × categoria × produto no
--     banco (as telas carregam só 40 dias de vendas; a DRE e o CMV do ano inteiro vêm daqui).
--     Usa a categoria e o custo gravados em cada item no momento da venda (6.5).
-- Nada de dado real aqui: o repositório é público (os números abaixo são o padrão inicial, de exemplo).
-- =====================================================================

/* ---------- 6.4 · Parâmetros ---------- */
create table public.parametros (
  id              text primary key check (id ~ '^[a-z_]{2,40}$'),
  nome            text not null default '' check (length(nome) <= 80),
  valor           jsonb not null check (jsonb_typeof(valor) = 'object'),
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid references auth.users (id) default auth.uid()
);
comment on table public.parametros is 'Parâmetros dos indicadores (grupo 6): meta de CMV, imposto, cartão, rateio do escritório';
create trigger parametros_atualizacao before update on public.parametros for each row execute function public.marcar_atualizacao();
create trigger parametros_sem_exclusao before delete on public.parametros for each row execute function public.bloquear_exclusao();
create trigger parametros_versao after insert or update on public.parametros for each statement execute function public.subir_versao();
create trigger parametros_auditoria after insert or update on public.parametros for each row execute function public.auditar();
insert into public.dados_versao (tabela) values ('parametros') on conflict (tabela) do nothing;

alter table public.parametros enable row level security;
create policy parametros_ver on public.parametros for select to authenticated using ((select public.usuario_ativo()));
create policy parametros_incluir on public.parametros for insert to authenticated with check ((select public.pode_alguma(array['parametros'])));
create policy parametros_alterar on public.parametros for update to authenticated
  using ((select public.pode_alguma(array['parametros']))) with check ((select public.pode_alguma(array['parametros'])));
revoke all on public.parametros from anon, authenticated;
grant select, insert, update on public.parametros to authenticated;
alter publication supabase_realtime add table public.parametros;

insert into public.parametros (id, nome, valor) values
  ('meta_cmv',          'Meta de CMV (% do preço)',             '{"padrao": 35, "grupos": {}}'),
  ('imposto',           'Imposto sobre a venda (% por empresa)', '{"padrao": 6, "empresas": {}}'),
  ('taxa_cartao',       'Taxa média do cartão (%)',              '{"valor": 2.4}'),
  ('rateio_escritorio', 'Rateio do escritório entre as lojas',   '{"metodo": "faturamento"}')
on conflict (id) do nothing;

/* ---------- 6.7 · Competência ---------- */
alter table public.contas_pagar   add column competencia date check (competencia = date_trunc('month', competencia)::date);
alter table public.contas_receber add column competencia date check (competencia = date_trunc('month', competencia)::date);
comment on column public.contas_pagar.competencia is 'Mês a que a despesa pertence (DRE), sempre dia 1';
comment on column public.contas_receber.competencia is 'Mês a que a receita pertence (DRE), sempre dia 1';

create or replace function public.competencia_padrao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ch text := coalesce(new.chave_importacao, '');
  m text[];
  d date;
begin
  if new.competencia is not null then
    new.competencia := date_trunc('month', new.competencia)::date;
    return new;
  end if;
  m := regexp_match(ch, '^(?:folha|adiantamento):(\d{4}-\d{2})');
  if m is not null then d := (m[1] || '-01')::date; end if;
  if d is null then
    m := regexp_match(ch, '^13:(\d{4}):');
    if m is not null then d := (m[1] || '-12-01')::date; end if;
  end if;
  if d is null and tg_table_name = 'contas_pagar' then
    m := regexp_match(ch, '^ferias-[a-z]+:([^:]+)');
    if m is not null then select f.inicio into d from public.ferias f where f.id::text = m[1]; end if;
    if d is null then
      m := regexp_match(ch, '^rescisao-[a-z]+:([^:]+)');
      if m is not null then select r.data_saida into d from public.rescisoes r where r.id::text = m[1]; end if;
    end if;
    if d is null then
      m := regexp_match(ch, '^xml\|([^|]+)\|');
      if m is not null then select n.emissao into d from public.notas_entrada n where n.id::text = m[1]; end if;
    end if;
  end if;
  new.competencia := date_trunc('month', coalesce(d, new.vencimento))::date;
  return new;
end;
$$;
revoke all on function public.competencia_padrao() from public, anon, authenticated;
create trigger contas_pagar_competencia before insert or update of competencia, vencimento, chave_importacao on public.contas_pagar
  for each row when (new.competencia is null or new.competencia <> date_trunc('month', new.competencia)::date)
  execute function public.competencia_padrao();
create trigger contas_receber_competencia before insert or update of competencia, vencimento, chave_importacao on public.contas_receber
  for each row when (new.competencia is null or new.competencia <> date_trunc('month', new.competencia)::date)
  execute function public.competencia_padrao();

-- Contas que já existem: mesma regra (o gatilho de conta baixada não trava a competência). Sem auditoria
-- nesta carga: é preenchimento inicial, não alteração de alguém.
alter table public.contas_pagar disable trigger contas_pagar_auditoria;
alter table public.contas_receber disable trigger contas_receber_auditoria;
update public.contas_pagar set competencia = null where competencia is null;
update public.contas_receber set competencia = null where competencia is null;
alter table public.contas_pagar enable trigger contas_pagar_auditoria;
alter table public.contas_receber enable trigger contas_receber_auditoria;
create index contas_pagar_competencia on public.contas_pagar (competencia);
create index contas_receber_competencia on public.contas_receber (competencia);

/* ---------- 6.6 · Vendas somadas por mês no banco ---------- */
-- Uma linha por mês × unidade × tipo × categoria × produto. Valor já com o desconto da venda dividido entre os itens.
-- custo = soma do custo gravado no item (6.5); itens sem custo gravado (vendas antigas ou produto sem ficha) vêm em
-- qtd_sem_custo/valor_sem_custo para a tela estimar pela ficha de hoje ou mostrar "sem ficha".
create or replace function public.vendas_resumo(de date, ate date)
returns table (mes date, unidade text, tipo text, categoria text, produto text, un text,
               qtd numeric, valor numeric, custo numeric, qtd_sem_custo numeric, valor_sem_custo numeric, cupons bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with v as (
    select x.id, x.unidade, x.data, coalesce(x.dados->>'tipo', 'venda') as tipo, x.dados->'itens' as itens,
           coalesce((x.dados->>'desconto')::numeric, 0) as desconto
      from public.vendas x
     where x.data between de::text and ate::text
       and x.cancelado_em is null and coalesce(x.dados->>'canceladaEm', '') = ''
       and jsonb_typeof(x.dados->'itens') = 'array'
  ), i as (
    select v.id, v.unidade, v.tipo, date_trunc('month', v.data::date)::date as mes, v.desconto,
           it->>'cat' as categoria, it->>'prod' as produto, coalesce(it->>'un', 'un') as un,
           coalesce((it->>'qtd')::numeric, 0) as qtd, coalesce((it->>'qtd')::numeric, 0) * coalesce((it->>'preco')::numeric, 0) as bruto,
           (it->>'custo')::numeric as custo_un
      from v, jsonb_array_elements(v.itens) it
  ), f as (
    select i.*, case when sum(i.bruto) over (partition by i.id) > 0
                     then i.bruto * (1 - i.desconto / sum(i.bruto) over (partition by i.id)) else 0 end as liquido
      from i
  )
  select f.mes, f.unidade, f.tipo, f.categoria, f.produto, max(f.un),
         round(sum(f.qtd), 3), round(sum(f.liquido), 2),
         round(sum(case when f.custo_un is not null then f.custo_un * f.qtd else 0 end), 2),
         round(sum(case when f.custo_un is null then f.qtd else 0 end), 3),
         round(sum(case when f.custo_un is null then f.liquido else 0 end), 2),
         count(distinct f.id)
    from f
   group by f.mes, f.unidade, f.tipo, f.categoria, f.produto;
$$;
revoke all on function public.vendas_resumo(date, date) from public, anon;
grant execute on function public.vendas_resumo(date, date) to authenticated;
