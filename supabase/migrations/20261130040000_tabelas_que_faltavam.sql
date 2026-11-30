-- =====================================================================
-- Gran Sabor · tabelas que faltavam (revisão de 30/11/2026, item 1.2)
-- Até aqui estes dados viviam só na memória da tela: fechou o navegador,
-- perdeu, e o outro computador não via. Agora cada um é uma tabela, no
-- mesmo formato dos lançamentos da folha e do PDV (registro inteiro em
-- "dados"), gravada com conferência pela casca (espelho-banco.js) e ao vivo
-- (Realtime) para todas as telas e computadores.
--
-- Segurança (pedido do Alexandre: o máximo possível contra invasores):
-- RLS ligado em todas; só usuário ativo lê; gravar exige uma das telas
-- que usam o dado (perfil de acesso); ninguém exclui (cancela); sem acesso
-- para quem não está logado (anon).
-- =====================================================================

create temporary table novas (tabela text primary key, comentario text, ler text[], gravar text[]);
insert into novas values
  ('fornecedores',    'Fornecedores (cadastro)',                                        null, array['fornecedores', 'notas_entrada', 'insumos', 'pagar']),
  ('clientes_pj',     'Clientes PJ (convênios de empresas)',                            null, array['clientes', 'faturamento_pj']),
  ('centros',         'Centros de custo (unidade + setor)',                             null, array['centros_custo']),
  ('consumos_pj',     'Consumo dos convênios no período aberto (vira NF-e + boleto no fechamento)', null,
                       array['caixa', 'vendas_dia', 'fechamento_cx', 'faturamento_pj', 'receber']),
  ('fechamentos_pj',  'Fechamentos dos convênios PJ (nota, boleto, pago)',              null, array['faturamento_pj', 'receber']),
  ('receber_outros',  'Outros recebíveis: cartões, repasse de delivery, acertos',
                       array['receber', 'fluxo', 'conciliacao', 'conciliacao_cartoes', 'fechamento_cx', 'faturamento_pj', 'transferencias', 'resultado', 'comparativo', 'orcamento', 'vendas_dia'],
                       array['receber', 'conciliacao_cartoes', 'fechamento_cx', 'faturamento_pj', 'transferencias']),
  ('notas_entrada',   'Notas fiscais de entrada (XML do fornecedor)',                   null, array['notas_entrada', 'transferencias', 'posicao']),
  ('compra_itens',    'Itens das compras da central (para dividir entre as lojas)',     null, array['notas_entrada', 'transferencias', 'posicao']),
  ('transferencias',  'Transferências de estoque (central → lojas e entre lojas)',      null, array['transferencias', 'posicao', 'movimentos', 'notas_entrada']),
  ('estoque',         'Saldo de estoque por insumo e local',                            null,
                       array['posicao', 'movimentos', 'transferencias', 'perdas', 'inventario', 'notas_entrada', 'producao', 'caixa', 'vendas_dia', 'fechamento_cx']),
  ('fichas',          'Fichas técnicas (receitas de produção)',                         null, array['ficha_tecnica', 'produtos']),
  ('pagamentos_13',   '13º salário: parcelas pagas por pessoa',
                       array['colaboradores', 'decimo', 'rescisao', 'holerites', 'custo_pessoal', 'pagar'], array['decimo', 'rescisao']),
  ('taxas_contrato',  'Taxas contratadas das maquininhas (por forma e bandeira)',       null, array['conciliacao_cartoes']),
  ('extrato_cartoes', 'Extrato das operadoras de cartão (conciliação)',
                       array['conciliacao_cartoes', 'receber', 'conciliacao', 'fluxo'], array['conciliacao_cartoes']),
  ('comandas',        'Comandas do PDV',                                                null, array['caixa', 'vendas_dia', 'fechamento_cx']),
  ('regra_consumo',   'Regra do consumo interno (limite em % do salário e teto)',      null, array['consumo_interno']);

do $$
declare r record;
begin
  for r in select * from novas loop
    execute format($f$
      create table public.%1$I (
        id                  text primary key check (length(id) between 1 and 120),
        dados               jsonb not null check (jsonb_typeof(dados) in ('object', 'array', 'number', 'string', 'boolean')),
        criado_em           timestamptz not null default now(),
        atualizado_em       timestamptz not null default now(),
        atualizado_por      uuid references auth.users (id) default auth.uid(),
        cancelado_em        timestamptz,
        cancelado_por       uuid references auth.users (id),
        motivo_cancelamento text check (length(motivo_cancelamento) <= 300)
      )$f$, r.tabela);
    execute format('comment on table public.%I is %L', r.tabela, r.comentario || ' · registro inteiro em dados');
    execute format('create index %I on public.%I (atualizado_em)', r.tabela || '_atualizado', r.tabela);
    -- carimbo de alteração, cancelamento (nada se exclui) e versão (ao vivo)
    execute format('create trigger %I before update on public.%I for each row execute function public.marcar_atualizacao()', r.tabela || '_atualizacao', r.tabela);
    execute format('create trigger %I before update on public.%I for each row execute function public.marcar_cancelamento()', r.tabela || '_cancelamento', r.tabela);
    execute format('create trigger %I before delete on public.%I for each row execute function public.bloquear_exclusao()', r.tabela || '_sem_exclusao', r.tabela);
    execute format('create trigger %I after insert or update on public.%I for each statement execute function public.subir_versao()', r.tabela || '_versao', r.tabela);
    insert into public.dados_versao (tabela) values (r.tabela) on conflict (tabela) do nothing;
    -- RLS: ler = usuário ativo (e, quando o dado é sensível, uma das telas que o usam); gravar = uma das telas que o gravam
    execute format('alter table public.%I enable row level security', r.tabela);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_ativo())%s)',
      r.tabela || '_ver', r.tabela, case when r.ler is null then '' else format(' and (select public.pode_alguma(%L::text[]))', r.ler) end);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.pode_alguma(%L::text[])))', r.tabela || '_incluir', r.tabela, r.gravar);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.pode_alguma(%L::text[]))) with check ((select public.pode_alguma(%L::text[])))',
      r.tabela || '_alterar', r.tabela, r.gravar, r.gravar);
    execute format('revoke all on public.%I from anon, authenticated', r.tabela);
    execute format('grant select, insert, update on public.%I to authenticated', r.tabela);
    execute format('alter publication supabase_realtime add table public.%I', r.tabela);
  end loop;
end $$;
drop table novas;
