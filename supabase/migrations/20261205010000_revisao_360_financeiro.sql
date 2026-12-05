-- =====================================================================
-- Revisão 360° da rotina financeira (05/12/2026)
-- 1) competencia_padrao: nota XML lia n.emissao (coluna que não existe) e TODA nota parava com erro.
--    Agora a emissão vem de nota_itens (gravados antes das contas); VT pelo mês de uso; freelancer pelo dia da diária.
-- 2) pagar_conta: o saldo do pagamento parcial leva a competência da conta original;
--    conta bancária de outra empresa (raiz do CNPJ) não paga conta da unidade (Conciliação e Contas a pagar).
-- 3) titulo_para_receber: a taxa descontada na fonte (cartão/app/convênio) é conta paga SEM conta bancária.
--    O banco depositou o líquido; com a conta ligada, o saldo e o fluxo descontavam a taxa duas vezes.
-- 4) estornar_pagamento / estornar_recebimento: não estornam o histórico até 30/11 (origem fluxo sem conta),
--    nem juros/taxa sozinhos; estorno de pagamento confere atualizado_em (janela aberta com dado velho).
-- 5) Realtime: todas as tabelas na publicação supabase_realtime (regra do CLAUDE.md).
-- =====================================================================

create or replace function public.competencia_padrao()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  ch text := coalesce(new.chave_importacao, '');
  m text[];
  d date;
begin
  if new.competencia is not null then
    new.competencia := date_trunc('month', new.competencia)::date;
    return new;
  end if;
  m := regexp_match(ch, '^(?:folha|adiantamento|vt):(\d{4}-\d{2})');   -- vt = mês de uso (o 510 sai na folha desse mês)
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
      m := regexp_match(ch, '^freela:([^:|]+)');
      if m is not null then select x.data into d from public.freela_diarias x where x.id::text = m[1]; end if;
    end if;
    if d is null then
      m := regexp_match(ch, '^xml\|([^|]+)\|');
      if m is not null then
        select min(i.emissao) into d from public.nota_itens i where i.nota_id = m[1];
        if d is null then select nullif(n.dados ->> 'emissao', '')::date into d from public.notas_entrada n where n.id::text = m[1]; end if;
      end if;
    end if;
  end if;
  new.competencia := date_trunc('month', coalesce(d, new.vencimento))::date;
  return new;
end;
$function$;

create or replace function public.pagar_conta(p jsonb)
 returns jsonb
 language plpgsql
 set search_path to ''
as $function$
declare
  c public.contas_pagar; k public.contas_bancarias; cat_juros uuid;
  v_princ numeric := round(coalesce((p ->> 'valor')::numeric, 0), 2);
  v_juros numeric := round(coalesce((p ->> 'juros')::numeric, 0), 2);
  v_desc  numeric := round(coalesce((p ->> 'desconto')::numeric, 0), 2);
  v_resto numeric; v_saldo uuid; n int; raiz_k text; raiz_c text;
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
  -- conta bancária de uma unidade só paga conta da mesma empresa (raiz do CNPJ); conta do grupo (sem unidade) paga qualquer uma
  if k.unidade_id is not null and k.unidade_id is distinct from c.unidade_id then
    select upper(left(regexp_replace(coalesce(u.cnpj, ''), '[^0-9A-Za-z]', '', 'g'), 8)) into raiz_k from public.unidades u where u.id = k.unidade_id;
    select upper(left(regexp_replace(coalesce(u.cnpj, ''), '[^0-9A-Za-z]', '', 'g'), 8)) into raiz_c from public.unidades u where u.id = c.unidade_id;
    if coalesce(raiz_k, '') is distinct from coalesce(raiz_c, '') then
      raise exception 'A conta bancária "%" é de outra empresa: escolha uma conta da mesma empresa da conta a pagar (ou a conta do grupo).', k.apelido using errcode = 'P0001';
    end if;
  end if;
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
    -- o saldo fica na MESMA competência da conta original (não muda de mês na DRE)
    insert into public.contas_pagar (unidade_id, categoria_id, rateio, favorecido, documento, valor, vencimento, competencia, forma, obs, origem, chave_importacao)
    values (c.unidade_id, c.categoria_id, c.rateio, c.favorecido, left(coalesce(c.documento, '') || ' (saldo)', 60), v_resto, c.vencimento, c.competencia, c.forma,
            left('Saldo do pagamento parcial de ' || to_char((p ->> 'data')::date, 'DD/MM/YYYY') || '. ' || coalesce(c.obs, ''), 500),
            c.origem, coalesce(c.chave_importacao, 'tela|' || c.id) || '|saldo|' || n)
    returning id into v_saldo;
  end if;
  update public.contas_pagar set valor = v_princ + v_desc, pago_em = (p ->> 'data')::date, valor_pago = v_princ, desconto = v_desc, juros = v_juros,
    forma = left(nullif(p ->> 'forma', ''), 40), conta_bancaria_id = k.id where id = c.id;
  if v_juros > 0 then
    select id into cat_juros from public.categorias_financeiras where tipo = 'despesa' and ativo and nome ilike '%juros banc%' order by codigo = '9.05' desc, codigo limit 1;
    if cat_juros is null then
      select id into cat_juros from public.categorias_financeiras where tipo = 'despesa' and ativo and codigo = '9.05';
    end if;
    if cat_juros is null then raise exception 'Cadastre a categoria "Juros bancários" (9.05) para lançar juros e multa.' using errcode = 'P0001'; end if;
    insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, pago_em, valor_pago, forma, conta_bancaria_id, obs, origem, chave_importacao)
    values (c.unidade_id, cat_juros, c.favorecido, left('Juros/multa · ' || coalesce(c.documento, ''), 60), v_juros, (p ->> 'data')::date, (p ->> 'data')::date, v_juros,
            left(nullif(p ->> 'forma', ''), 40), k.id, 'Juros e multa pagos junto com a conta (atraso).', c.origem, coalesce(c.chave_importacao, 'tela|' || c.id) || '|juros');
  end if;
  return jsonb_build_object('saldo_id', v_saldo, 'saldo', v_resto);
end;
$function$;

-- Taxa descontada na fonte: sem conta bancária (o dinheiro nunca passou pelo banco; o extrato mostra só o líquido)
create or replace function public.titulo_para_receber()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
    if coalesce(d ->> 'etapa', '') not in ('boleto', 'pago') then return new; end if;
    v_valor := round((d ->> 'valor')::numeric, 2); v_venc := nullif(d ->> 'vencimento', '')::date; v_rec := nullif(d ->> 'pagoEm', '')::date;
    v_vrec := coalesce(nullif(d ->> 'valorRecebido', '')::numeric, v_valor); v_forma := 'Boleto convênio';
    select left(coalesce(c.dados ->> 'nome', ''), 120) into v_cli from public.clientes_pj c where c.id = d ->> 'cliente';
    select id into v_cat from public.categorias_financeiras where tipo = 'receita' and ativo order by codigo = '1.02' desc, nome ilike '%conv%nio%' desc, codigo limit 1;
  end if;
  select id into v_un from public.unidades where codigo = d ->> 'unidade';
  v_conta := nullif(d ->> 'conta', '')::uuid;
  select * into atual from public.contas_receber where chave_importacao = v_chave;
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
    if atual.recebido_em is not null and v_rec is null then
      if exists (select 1 from public.extrato_lancamentos x where x.conta_receber_id = atual.id and x.cancelado_em is null) then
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
  v_taxa := case when v_rec is null then 0 else round(v_valor - v_vrec, 2) end;
  if v_taxa > 0 and not exists (select 1 from public.contas_pagar where chave_importacao = v_chave || '|taxa') then
    select id into v_cat_taxa from public.categorias_financeiras where tipo = 'despesa' and ativo
      order by (case when v_forma ilike '%cr%dito%' then codigo = '9.03' when v_forma ilike '%d%bito%' then codigo = '9.02' else codigo = '9.08' end) desc,
               nome ilike '%taxa%' desc, codigo limit 1;
    if v_cat_taxa is not null then
      -- conta_bancaria_id NULO: a taxa não sai do banco (fica fora do saldo, do fluxo e da Conciliação; entra no Resultado)
      insert into public.contas_pagar (unidade_id, categoria_id, favorecido, documento, valor, vencimento, pago_em, valor_pago, forma, conta_bancaria_id, obs, origem, chave_importacao)
      values (v_un, v_cat_taxa, v_cli, left('Taxa · ' || v_forma, 60), v_taxa, v_rec, v_rec, v_taxa, 'Desconto na fonte', null,
              'Diferença entre o título e o recebido (descontada na fonte, não passa pelo banco)', case when tg_table_name = 'fechamentos_pj' then 'pj' else 'pdv' end, v_chave || '|taxa');
    end if;
  elsif v_rec is null then
    perform set_config('gs.estorno', 'on', true);
    update public.contas_pagar set pago_em = null, valor_pago = null where chave_importacao = v_chave || '|taxa' and cancelado_em is null;
    update public.contas_pagar set cancelado_em = now(), motivo_cancelamento = 'Recebimento estornado no título' where chave_importacao = v_chave || '|taxa' and cancelado_em is null;
    perform set_config('gs.estorno', '', true);
  end if;
  return new;
end;
$function$;

-- Taxa já gravada COM conta bancária (antes desta correção): passa a ficar sem conta (só as não conciliadas)
do $$
begin
  perform set_config('gs.estorno', 'on', true);
  update public.contas_pagar c set conta_bancaria_id = null
   where c.chave_importacao like '%|taxa' and c.forma = 'Desconto na fonte' and c.conta_bancaria_id is not null and c.cancelado_em is null
     and not exists (select 1 from public.extrato_lancamentos x where x.conta_pagar_id = c.id and x.cancelado_em is null);
  perform set_config('gs.estorno', '', true);
end $$;

drop function if exists public.estornar_pagamento(uuid, text);
create function public.estornar_pagamento(p_id uuid, p_motivo text, p_atualizado_em timestamptz default null)
 returns void
 language plpgsql
 set search_path to ''
as $function$
declare c public.contas_pagar;
begin
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'Escreva o motivo do estorno (pelo menos 5 letras).' using errcode = 'P0001'; end if;
  select * into c from public.contas_pagar where id = p_id for update;
  if not found or c.pago_em is null then raise exception 'Esta conta não está paga (talvez já estornada em outra tela).' using errcode = 'P0001'; end if;
  if p_atualizado_em is not null and c.atualizado_em <> p_atualizado_em then
    raise exception 'Este pagamento mudou enquanto a janela estava aberta. Nada foi feito: feche e confira de novo.' using errcode = 'P0001';
  end if;
  if c.origem = 'fluxo' and c.conta_bancaria_id is null then
    raise exception 'Lançamento do histórico até 30/11 (planilha): não se estorna. Para corrigir, cancele o histórico da loja e importe de novo.' using errcode = 'P0001';
  end if;
  if coalesce(c.chave_importacao, '') ~ '\|(juros|taxa)$' then
    raise exception 'Juros e taxa acompanham a conta principal: estorne a conta (ou o título) de origem.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.extrato_lancamentos where conta_pagar_id = c.id and cancelado_em is null) then
    raise exception 'Este pagamento está conciliado com o extrato: desfaça a conciliação antes de estornar.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.extrato_lancamentos x join public.contas_pagar j on j.id = x.conta_pagar_id
              where x.cancelado_em is null and j.chave_importacao = coalesce(c.chave_importacao, 'tela|' || c.id) || '|juros' and j.cancelado_em is null) then
    raise exception 'Os juros deste pagamento estão conciliados com o extrato: desfaça essa conciliação antes de estornar.' using errcode = 'P0001';
  end if;
  insert into public.estornos_baixa (tabela, conta_id, data_baixa, valor_baixa, juros, desconto, conta_bancaria_id, forma, motivo)
  values ('contas_pagar', c.id, c.pago_em, c.valor_pago, c.juros, c.desconto, c.conta_bancaria_id, c.forma, trim(p_motivo));
  perform set_config('gs.estorno', 'on', true);
  update public.contas_pagar set pago_em = null, valor_pago = null, conta_bancaria_id = null, juros = 0, desconto = 0 where id = c.id;
  update public.contas_pagar set pago_em = null, valor_pago = null where chave_importacao = coalesce(c.chave_importacao, 'tela|' || c.id) || '|juros' and cancelado_em is null;
  update public.contas_pagar set cancelado_em = now(), motivo_cancelamento = left('Estorno do pagamento: ' || trim(p_motivo), 300)
   where chave_importacao = coalesce(c.chave_importacao, 'tela|' || c.id) || '|juros' and cancelado_em is null;
  perform set_config('gs.estorno', '', true);
end;
$function$;
revoke all on function public.estornar_pagamento(uuid, text, timestamptz) from public, anon;
grant execute on function public.estornar_pagamento(uuid, text, timestamptz) to authenticated;

create or replace function public.estornar_recebimento(p_id uuid, p_motivo text)
 returns void
 language plpgsql
 set search_path to ''
as $function$
declare c public.contas_receber;
begin
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'Escreva o motivo do estorno (pelo menos 5 letras).' using errcode = 'P0001'; end if;
  select * into c from public.contas_receber where id = p_id for update;
  if not found or c.recebido_em is null then raise exception 'Esta conta não está recebida (talvez já estornada em outra tela).' using errcode = 'P0001'; end if;
  if c.origem in ('pdv', 'pj') then raise exception 'Este recebimento vem de um título do caixa ou do convênio: estorne pelo título, na aba Títulos.' using errcode = 'P0001'; end if;
  if c.origem = 'fluxo' and c.conta_bancaria_id is null and coalesce(c.chave_importacao, '') like 'hist|%' then
    raise exception 'Lançamento do histórico até 30/11 (planilha): não se estorna. Para corrigir, cancele o histórico da loja e importe de novo.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.extrato_lancamentos where conta_receber_id = c.id and cancelado_em is null) then
    raise exception 'Este recebimento está conciliado com o extrato: desfaça a conciliação antes de estornar.' using errcode = 'P0001';
  end if;
  insert into public.estornos_baixa (tabela, conta_id, data_baixa, valor_baixa, conta_bancaria_id, forma, motivo)
  values ('contas_receber', c.id, c.recebido_em, c.valor_recebido, c.conta_bancaria_id, c.forma, trim(p_motivo));
  perform set_config('gs.estorno', 'on', true);
  update public.contas_receber set recebido_em = null, valor_recebido = null, conta_bancaria_id = null where id = c.id;
  perform set_config('gs.estorno', '', true);
end;
$function$;

-- Realtime: toda tabela na publicação (a casca escuta dados_versao; a regra pede todas)
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r'
              and c.relname not in (select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public')
  loop
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end $$;
