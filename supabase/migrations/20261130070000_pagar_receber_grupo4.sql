-- =====================================================================
-- Gran Sabor · contas a pagar e a receber (revisão de 30/11/2026, grupo 4)
-- 4.4  Estornar pagamento/recebimento (com motivo e histórico); cancelar conta já existe (grupo 1).
-- 4.6  Baixa pela função pagar_conta: conta bancária obrigatória, desconto separado,
--      juros/multa numa conta própria na categoria 9.05 (Juros bancários), baixa parcial
--      (o que falta vira uma conta nova "saldo", com a mesma chave + |saldo|n).
-- 4.13 Conta paga/recebida não muda (valor, data, conta bancária, categoria...) a não ser pelo estorno.
-- 4.5  Títulos do PDV (cartão, Pix, depósito), acertos e boletos do convênio PJ viram linhas de
--      contas_receber (gatilho): o dinheiro que entra fica num lugar só para saldo e fluxo de caixa.
--      Taxa descontada no recebimento vira conta paga na categoria de taxa (9.02/9.03/9.08).
-- 4.9  Saldo inicial da conta bancária: a data passa a ser obrigatória junto com o valor.
-- =====================================================================

/* ---------- 1. Colunas novas ---------- */
alter table public.contas_pagar add column if not exists juros numeric(14,2) not null default 0 check (juros >= 0);
alter table public.contas_pagar add column if not exists desconto numeric(14,2) not null default 0 check (desconto >= 0);
comment on column public.contas_pagar.juros is 'Juros/multa pagos junto (a despesa fica numa conta própria da categoria Juros bancários, chave ...|juros)';
comment on column public.contas_pagar.desconto is 'Desconto obtido na baixa (valor_pago = valor - desconto)';

alter table public.contas_pagar drop constraint if exists contas_pagar_origem_check;
alter table public.contas_pagar add constraint contas_pagar_origem_check
  check (origem in ('tela', 'fluxo', 'xml', 'folha', 'freela', 'pdv', 'pj'));

alter table public.contas_bancarias drop constraint if exists contas_bancarias_saldo_inicial_data;
alter table public.contas_bancarias add constraint contas_bancarias_saldo_inicial_data
  check (saldo_inicial is null or saldo_inicial = 0 or saldo_inicial_em is not null) not valid;

/* ---------- 2. Histórico de estornos (só leitura pelas telas) ---------- */
create table public.estornos_baixa (
  id                uuid primary key default gen_random_uuid(),
  tabela            text not null check (tabela in ('contas_pagar', 'contas_receber')),
  conta_id          uuid not null,
  data_baixa        date,
  valor_baixa       numeric(14,2),
  juros             numeric(14,2),
  desconto          numeric(14,2),
  conta_bancaria_id uuid,
  forma             text,
  motivo            text not null check (length(trim(motivo)) >= 5),
  estornado_por     uuid default auth.uid(),
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  atualizado_por    uuid
);
comment on table public.estornos_baixa is 'Cada estorno de pagamento/recebimento: o que estava gravado, quem estornou e por quê';
create index estornos_baixa_conta on public.estornos_baixa (conta_id);
create trigger estornos_baixa_atualizacao before update on public.estornos_baixa for each row execute function public.marcar_atualizacao();
create trigger estornos_baixa_sem_exclusao before delete on public.estornos_baixa for each row execute function public.bloquear_exclusao();
create trigger estornos_baixa_versao after insert or update on public.estornos_baixa for each statement execute function public.subir_versao();
insert into public.dados_versao (tabela) values ('estornos_baixa') on conflict do nothing;
alter table public.estornos_baixa enable row level security;
revoke all on public.estornos_baixa from anon, authenticated;
grant select, insert on public.estornos_baixa to authenticated;
create policy estornos_baixa_ver on public.estornos_baixa for select to authenticated
  using ((select public.usuario_ativo()) and (select public.pode_alguma(array['pagar', 'receber', 'conciliacao', 'fluxo', 'cancelados'])));
create policy estornos_baixa_incluir on public.estornos_baixa for insert to authenticated
  with check ((select public.usuario_ativo()) and (select public.pode_alguma(array['pagar', 'receber'])));
alter publication supabase_realtime add table public.estornos_baixa;

/* ---------- 3. Conta paga não muda (só pelo estorno) ---------- */
create or replace function public.travar_conta_baixada()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('gs.estorno', true), '') = 'on' then return new; end if;
  if tg_table_name = 'contas_pagar' then
    if old.pago_em is not null and (new.valor, new.unidade_id, new.categoria_id, new.vencimento, new.pago_em, new.valor_pago, new.conta_bancaria_id, new.forma, new.juros, new.desconto)
       is distinct from (old.valor, old.unidade_id, old.categoria_id, old.vencimento, old.pago_em, old.valor_pago, old.conta_bancaria_id, old.forma, old.juros, old.desconto) then
      raise exception 'Esta conta já foi paga: para mudar, estorne o pagamento antes (Contas a pagar › clicar na conta › Estornar).' using errcode = '23514';
    end if;
    -- baixa nova (fora do fluxo de caixa importado): conta bancária obrigatória
    if old.pago_em is null and new.pago_em is not null and new.conta_bancaria_id is null and new.origem <> 'fluxo' then
      raise exception 'Informe a conta bancária de saída do pagamento.' using errcode = '23514';
    end if;
  else
    if old.recebido_em is not null and (new.valor, new.unidade_id, new.categoria_id, new.vencimento, new.recebido_em, new.valor_recebido, new.conta_bancaria_id, new.forma)
       is distinct from (old.valor, old.unidade_id, old.categoria_id, old.vencimento, old.recebido_em, old.valor_recebido, old.conta_bancaria_id, old.forma) then
      raise exception 'Esta conta já foi recebida: para mudar, estorne o recebimento antes.' using errcode = '23514';
    end if;
    if old.recebido_em is null and new.recebido_em is not null and new.conta_bancaria_id is null and new.origem not in ('fluxo', 'pdv') then
      raise exception 'Informe a conta bancária onde o dinheiro entrou.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger contas_pagar_travar_baixa before update on public.contas_pagar for each row execute function public.travar_conta_baixada();
create trigger contas_receber_travar_baixa before update on public.contas_receber for each row execute function public.travar_conta_baixada();

/* ---------- 4. Pagar (baixa inteira ou parcial, juros e desconto) ----------
   p: { id, atualizado_em, data, valor (principal pago agora), juros, desconto, forma, conta }
   Roda com as regras de quem chama (RLS: perfis e rescisão continuam valendo). */
create or replace function public.pagar_conta(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  c public.contas_pagar; k public.contas_bancarias; cat_juros uuid;
  v_princ numeric := round(coalesce((p ->> 'valor')::numeric, 0), 2);
  v_juros numeric := round(coalesce((p ->> 'juros')::numeric, 0), 2);
  v_desc  numeric := round(coalesce((p ->> 'desconto')::numeric, 0), 2);
  v_resto numeric; v_saldo uuid; n int;
begin
  select * into c from public.contas_pagar where id = (p ->> 'id')::uuid for update;
  if not found then raise exception 'A conta não existe (ou seu perfil não a vê).' using errcode = 'P0001'; end if;
  if c.cancelado_em is not null then raise exception 'Esta conta foi cancelada.' using errcode = 'P0001'; end if;
  if c.pago_em is not null then raise exception 'Esta conta já foi paga em outra tela.' using errcode = 'P0001'; end if;
  if c.atualizado_em <> (p ->> 'atualizado_em')::timestamptz then
    raise exception 'Esta conta mudou enquanto a janela estava aberta. Nada foi feito: feche, confira o valor novo e pague de novo.' using errcode = 'P0001';
  end if;
  if coalesce(p ->> 'data', '') = '' then raise exception 'Informe a data do pagamento.' using errcode = 'P0001'; end if;
  select * into k from public.contas_bancarias where id = nullif(p ->> 'conta', '')::uuid and ativo;
  if not found then raise exception 'Escolha a conta bancária de saída (cadastre em Financeiro › Contas bancárias).' using errcode = 'P0001'; end if;
  if v_princ <= 0 or v_juros < 0 or v_desc < 0 then raise exception 'Confira o valor pago, os juros e o desconto.' using errcode = 'P0001'; end if;
  if v_princ + v_desc > c.valor then
    raise exception 'Valor pago (%) mais desconto passa do valor da conta (%). Juros e multa vão no campo próprio.',
      replace(to_char(v_princ, 'FM999999990.00'), '.', ','), replace(to_char(c.valor, 'FM999999990.00'), '.', ',') using errcode = 'P0001';
  end if;
  v_resto := c.valor - v_princ - v_desc;
  if v_resto > 0 then
    if c.origem not in ('tela', 'xml', 'fluxo') then
      raise exception 'Conta gerada pela folha, férias, freelancer ou rescisão não aceita pagamento parcial: pague o valor inteiro (ou ajuste na tela de origem).' using errcode = 'P0001';
    end if;
    select count(*) + 1 into n from public.contas_pagar where chave_importacao like coalesce(c.chave_importacao, 'tela|' || c.id) || '|saldo|%';
    insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, forma, obs, origem, chave_importacao)
    values (c.unidade_id, c.categoria_id, c.favorecido, left(coalesce(c.documento, '') || ' (saldo)', 60), v_resto, c.vencimento, c.forma,
            left('Saldo do pagamento parcial de ' || to_char((p ->> 'data')::date, 'DD/MM/YYYY') || '. ' || coalesce(c.obs, ''), 500),
            c.origem, coalesce(c.chave_importacao, 'tela|' || c.id) || '|saldo|' || n)
    returning id into v_saldo;
  end if;
  update public.contas_pagar set valor = v_princ + v_desc, pago_em = (p ->> 'data')::date, valor_pago = v_princ, desconto = v_desc, juros = v_juros,
    forma = left(nullif(p ->> 'forma', ''), 40), conta_bancaria_id = k.id where id = c.id;
  if v_juros > 0 then
    select id into cat_juros from public.categorias_financeiras where tipo = 'despesa' and ativo and nome ilike '%juros banc%' order by codigo = '9.05' desc, codigo limit 1;
    if cat_juros is null then raise exception 'Cadastre a categoria "Juros bancários" (9.05) para lançar juros e multa.' using errcode = 'P0001'; end if;
    insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, pago_em, valor_pago, forma, conta_bancaria_id, obs, origem, chave_importacao)
    values (c.unidade_id, cat_juros, c.favorecido, left('Juros/multa · ' || coalesce(c.documento, ''), 60), v_juros, (p ->> 'data')::date, (p ->> 'data')::date, v_juros,
            left(nullif(p ->> 'forma', ''), 40), k.id, 'Juros e multa pagos junto com a conta (atraso).', c.origem, coalesce(c.chave_importacao, 'tela|' || c.id) || '|juros');
  end if;
  return jsonb_build_object('saldo_id', v_saldo, 'saldo', v_resto);
end;
$$;
revoke all on function public.pagar_conta(jsonb) from public, anon;
grant execute on function public.pagar_conta(jsonb) to authenticated;

/* ---------- 5. Estornar pagamento / recebimento ---------- */
create or replace function public.estornar_pagamento(p_id uuid, p_motivo text)
returns void language plpgsql set search_path = '' as $$
declare c public.contas_pagar;
begin
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'Escreva o motivo do estorno (pelo menos 5 letras).' using errcode = 'P0001'; end if;
  select * into c from public.contas_pagar where id = p_id for update;
  if not found or c.pago_em is null then raise exception 'Esta conta não está paga (talvez já estornada em outra tela).' using errcode = 'P0001'; end if;
  if exists (select 1 from public.extrato_lancamentos where conta_pagar_id = c.id and cancelado_em is null) then
    raise exception 'Este pagamento está conciliado com o extrato: desfaça a conciliação antes de estornar.' using errcode = 'P0001';
  end if;
  insert into public.estornos_baixa (tabela, conta_id, data_baixa, valor_baixa, juros, desconto, conta_bancaria_id, forma, motivo)
  values ('contas_pagar', c.id, c.pago_em, c.valor_pago, c.juros, c.desconto, c.conta_bancaria_id, c.forma, trim(p_motivo));
  perform set_config('gs.estorno', 'on', true);
  update public.contas_pagar set pago_em = null, valor_pago = null, conta_bancaria_id = null, juros = 0, desconto = 0 where id = c.id;
  -- a conta dos juros (se houve) volta e é cancelada
  update public.contas_pagar set pago_em = null, valor_pago = null where chave_importacao = coalesce(c.chave_importacao, 'tela|' || c.id) || '|juros' and cancelado_em is null;
  update public.contas_pagar set cancelado_em = now(), motivo_cancelamento = left('Estorno do pagamento: ' || trim(p_motivo), 300)
   where chave_importacao = coalesce(c.chave_importacao, 'tela|' || c.id) || '|juros' and cancelado_em is null;
  perform set_config('gs.estorno', '', true);
end;
$$;
revoke all on function public.estornar_pagamento(uuid, text) from public, anon;
grant execute on function public.estornar_pagamento(uuid, text) to authenticated;

create or replace function public.estornar_recebimento(p_id uuid, p_motivo text)
returns void language plpgsql set search_path = '' as $$
declare c public.contas_receber;
begin
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'Escreva o motivo do estorno (pelo menos 5 letras).' using errcode = 'P0001'; end if;
  select * into c from public.contas_receber where id = p_id for update;
  if not found or c.recebido_em is null then raise exception 'Esta conta não está recebida (talvez já estornada em outra tela).' using errcode = 'P0001'; end if;
  if c.origem in ('pdv', 'pj') then raise exception 'Este recebimento vem de um título do caixa ou do convênio: estorne pelo título, na aba Títulos.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.extrato_lancamentos where conta_receber_id = c.id and cancelado_em is null) then
    raise exception 'Este recebimento está conciliado com o extrato: desfaça a conciliação antes de estornar.' using errcode = 'P0001';
  end if;
  insert into public.estornos_baixa (tabela, conta_id, data_baixa, valor_baixa, conta_bancaria_id, forma, motivo)
  values ('contas_receber', c.id, c.recebido_em, c.valor_recebido, c.conta_bancaria_id, c.forma, trim(p_motivo));
  perform set_config('gs.estorno', 'on', true);
  update public.contas_receber set recebido_em = null, valor_recebido = null, conta_bancaria_id = null where id = c.id;
  perform set_config('gs.estorno', '', true);
end;
$$;
revoke all on function public.estornar_recebimento(uuid, text) from public, anon;
grant execute on function public.estornar_recebimento(uuid, text) to authenticated;

/* ---------- 6. Títulos do caixa, acertos e convênio PJ → contas_receber ----------
   A tela continua gravando o título (receber_outros / fechamentos_pj, registro em "dados");
   o banco mantém a linha correspondente em contas_receber (chave 'titulo|<id>' / 'pj|<id>'). */
create or replace function public.titulo_para_receber()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  d jsonb := new.dados; v_chave text; v_un uuid; v_cat uuid; v_cat_taxa uuid; v_conta uuid;
  v_valor numeric; v_venc date; v_rec date; v_vrec numeric; v_cli text; v_forma text; v_taxa numeric; atual public.contas_receber;
begin
  if tg_table_name = 'receber_outros' then
    v_chave := 'titulo|' || new.id;
    v_valor := round((d ->> 'valor')::numeric, 2); v_venc := nullif(d ->> 'vencimento', '')::date; v_rec := nullif(d ->> 'recebidoEm', '')::date;
    v_vrec := coalesce(nullif(d ->> 'valorRecebido', '')::numeric, v_valor); v_cli := left(coalesce(d ->> 'pagador', ''), 120); v_forma := left(coalesce(d ->> 'origem', ''), 40);
    select id into v_cat from public.categorias_financeiras where tipo = 'receita' and ativo
      order by (case when d ->> 'origem' ilike 'acerto%' then nome ilike '%entre empresas%' else codigo = '1.01' end) desc, codigo = '1.01' desc, codigo limit 1;
  else
    v_chave := 'pj|' || new.id;
    if coalesce(d ->> 'etapa', '') not in ('boleto', 'pago') then return new; end if;   -- antes do boleto ainda não é título
    v_valor := round((d ->> 'valor')::numeric, 2); v_venc := nullif(d ->> 'vencimento', '')::date; v_rec := nullif(d ->> 'pagoEm', '')::date;
    v_vrec := coalesce(nullif(d ->> 'valorRecebido', '')::numeric, v_valor); v_forma := 'Boleto convênio';
    select left(coalesce(c.dados ->> 'nome', ''), 120) into v_cli from public.clientes_pj c where c.id = d ->> 'cliente';
    select id into v_cat from public.categorias_financeiras where tipo = 'receita' and ativo order by codigo = '1.02' desc, nome ilike '%conv%nio%' desc, codigo limit 1;
  end if;
  select id into v_un from public.unidades where codigo = d ->> 'unidade';
  v_conta := nullif(d ->> 'conta', '')::uuid;
  select * into atual from public.contas_receber where chave_importacao = v_chave;
  -- título cancelado (ou sem valor/data): cancela a linha se ainda não recebida
  if new.cancelado_em is not null or v_un is null or v_cat is null or v_venc is null or not (v_valor > 0) then
    if atual.id is not null and atual.recebido_em is null and atual.cancelado_em is null then
      update public.contas_receber set cancelado_em = now(), motivo_cancelamento = 'Título cancelado ou incompleto na tela de origem' where id = atual.id;
    end if;
    return new;
  end if;
  if atual.id is null then
    insert into public.contas_receber (unidade_id, categoria_id, cliente, documento, forma, valor, vencimento, recebido_em, valor_recebido, conta_bancaria_id, origem, chave_importacao)
    values (v_un, v_cat, v_cli, left(coalesce(d ->> 'nota', d ->> 'origem', ''), 60), v_forma, v_valor, v_venc, v_rec, case when v_rec is null then null else v_vrec end,
            case when v_rec is null then null else v_conta end, case when tg_table_name = 'fechamentos_pj' then 'pj' else 'pdv' end, v_chave);
  elsif atual.cancelado_em is null then
    if atual.recebido_em is not null and v_rec is null then   -- estorno feito no título: confere conciliação e guarda o histórico
      if exists (select 1 from public.extrato_lancamentos x where x.conta_receber_id = atual.id) then
        raise exception 'Este recebimento já está conciliado no extrato: desfaça a conciliação antes de estornar.' using errcode = 'P0001';
      end if;
      insert into public.estornos_baixa (tabela, conta_id, data_baixa, valor_baixa, conta_bancaria_id, forma, motivo)
      values ('contas_receber', atual.id, atual.recebido_em, atual.valor_recebido, atual.conta_bancaria_id, atual.forma,
              case when length(trim(coalesce(d ->> 'motivoEstorno', ''))) >= 5 then left(trim(d ->> 'motivoEstorno'), 300) else 'Estornado no título (sem motivo informado)' end);
      perform set_config('gs.estorno', 'on', true);
    end if;
    update public.contas_receber set unidade_id = v_un, categoria_id = v_cat, cliente = v_cli, forma = v_forma, valor = v_valor, vencimento = v_venc,
      recebido_em = v_rec, valor_recebido = case when v_rec is null then null else v_vrec end, conta_bancaria_id = case when v_rec is null then null else v_conta end
     where id = atual.id
       and (unidade_id, categoria_id, cliente, forma, valor, vencimento, recebido_em, valor_recebido, conta_bancaria_id)
           is distinct from (v_un, v_cat, v_cli, v_forma, v_valor, v_venc, v_rec, case when v_rec is null then null else v_vrec end, case when v_rec is null then null else v_conta end);
    perform set_config('gs.estorno', '', true);
  end if;
  -- recebeu menos que o título (taxa do cartão/app): a diferença vira despesa paga na categoria de taxa
  v_taxa := case when v_rec is null then 0 else round(v_valor - v_vrec, 2) end;
  if v_taxa > 0 and not exists (select 1 from public.contas_pagar where chave_importacao = v_chave || '|taxa') then
    select id into v_cat_taxa from public.categorias_financeiras where tipo = 'despesa' and ativo
      order by (case when v_forma ilike '%cr%dito%' then codigo = '9.03' when v_forma ilike '%d%bito%' then codigo = '9.02' else codigo = '9.08' end) desc,
               nome ilike '%taxa%' desc, codigo limit 1;
    if v_cat_taxa is not null then
      insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, pago_em, valor_pago, forma, conta_bancaria_id, obs, origem, chave_importacao)
      values (v_un, v_cat_taxa, v_cli, left('Taxa · ' || v_forma, 60), v_taxa, v_rec, v_rec, v_taxa, 'Desconto na fonte', v_conta,
              'Diferença entre o título e o recebido', case when tg_table_name = 'fechamentos_pj' then 'pj' else 'pdv' end, v_chave || '|taxa');
    end if;
  elsif v_rec is null then
    -- estorno do recebimento no título: a taxa também sai
    perform set_config('gs.estorno', 'on', true);
    update public.contas_pagar set pago_em = null, valor_pago = null where chave_importacao = v_chave || '|taxa' and cancelado_em is null;
    update public.contas_pagar set cancelado_em = now(), motivo_cancelamento = 'Recebimento estornado no título' where chave_importacao = v_chave || '|taxa' and cancelado_em is null;
    perform set_config('gs.estorno', '', true);
  end if;
  return new;
end;
$$;
revoke all on function public.titulo_para_receber() from public, anon, authenticated;
create trigger receber_outros_para_receber after insert or update on public.receber_outros for each row execute function public.titulo_para_receber();
create trigger fechamentos_pj_para_receber after insert or update on public.fechamentos_pj for each row execute function public.titulo_para_receber();
