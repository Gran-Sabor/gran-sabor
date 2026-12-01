-- =====================================================================
-- Gran Sabor · contas a pagar: rateio de uma conta em várias categorias e unidades (01/12/2026)
-- Uma conta (um boleto, um pagamento, uma conciliação) pode ser dividida em partes:
--   rateio = [{"unidade_id": "...", "categoria_id": "...", "valor": 123.45}, ...]   (null = sem rateio)
-- A soma das partes é o valor da conta. categoria_id/unidade_id da conta = a MAIOR parte (filtros e telas antigas).
-- DRE, CMV e fluxo de caixa somam por parte (FIN.partes em financeiro.js).
-- Pagamento parcial: a conta paga e a conta do saldo ficam com as partes na mesma proporção.
-- =====================================================================

alter table public.contas_pagar add column if not exists rateio jsonb;
alter table public.contas_pagar drop constraint if exists contas_pagar_rateio_lista;
alter table public.contas_pagar add constraint contas_pagar_rateio_lista
  check (rateio is null or (jsonb_typeof(rateio) = 'array' and jsonb_array_length(rateio) between 2 and 30));
comment on column public.contas_pagar.rateio is 'Partes da conta: [{unidade_id, categoria_id, valor}]; soma = valor. Null = conta numa categoria e unidade só';

/* ---------- Confere as partes e acerta a proporção ---------- */
create or replace function public.conta_pagar_rateio()
returns trigger language plpgsql set search_path = '' as $$
declare
  e jsonb; soma numeric := 0; maior numeric := -1; nova jsonb := '[]'::jsonb; acum numeric := 0;
  i int := 0; n int; v numeric; un uuid; cat uuid; principal jsonb;
begin
  if new.rateio is null then return new; end if;
  n := jsonb_array_length(new.rateio);
  for e in select * from jsonb_array_elements(new.rateio) loop
    begin
      un := (e ->> 'unidade_id')::uuid; cat := (e ->> 'categoria_id')::uuid; v := round((e ->> 'valor')::numeric, 2);
    exception when others then
      raise exception 'Rateio com linha incompleta: cada parte precisa de unidade, categoria e valor.' using errcode = '23514';
    end;
    if un is null or cat is null or v is null or v <= 0 then
      raise exception 'Rateio com linha incompleta: cada parte precisa de unidade, categoria e valor maior que zero.' using errcode = '23514';
    end if;
    if not exists (select 1 from public.unidades where id = un) then
      raise exception 'Rateio: unidade não encontrada.' using errcode = '23514';
    end if;
    if not exists (select 1 from public.categorias_financeiras where id = cat and tipo = 'despesa') then
      raise exception 'Rateio: a categoria precisa ser uma categoria de despesa cadastrada.' using errcode = '23514';
    end if;
    soma := soma + v;
  end loop;
  -- soma diferente do valor (pagamento parcial, saldo): as partes acompanham na mesma proporção; a última leva os centavos
  for e in select * from jsonb_array_elements(new.rateio) loop
    i := i + 1; v := round((e ->> 'valor')::numeric, 2);
    if soma <> new.valor then
      v := case when i = n then new.valor - acum else round(v * new.valor / soma, 2) end;
    end if;
    acum := acum + v;
    e := jsonb_build_object('unidade_id', e ->> 'unidade_id', 'categoria_id', e ->> 'categoria_id', 'valor', v);
    nova := nova || jsonb_build_array(e);
    if v > maior then maior := v; principal := e; end if;
  end loop;
  new.rateio := nova;
  new.unidade_id := (principal ->> 'unidade_id')::uuid;
  new.categoria_id := (principal ->> 'categoria_id')::uuid;
  return new;
end;
$$;
revoke all on function public.conta_pagar_rateio() from public, anon, authenticated;
-- nome com "a" para rodar antes de contas_pagar_travar_baixa (ordem alfabética)
drop trigger if exists contas_pagar_a_rateio on public.contas_pagar;
create trigger contas_pagar_a_rateio before insert or update of rateio, valor, unidade_id, categoria_id on public.contas_pagar
  for each row execute function public.conta_pagar_rateio();
create index if not exists contas_pagar_rateio on public.contas_pagar using gin (rateio) where rateio is not null;

/* ---------- Conta paga não muda o rateio (só pelo estorno) ---------- */
create or replace function public.travar_conta_baixada()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('gs.estorno', true), '') = 'on' then return new; end if;
  if tg_table_name = 'contas_pagar' then
    if old.pago_em is not null and (new.valor, new.unidade_id, new.categoria_id, new.vencimento, new.pago_em, new.valor_pago, new.conta_bancaria_id, new.forma, new.juros, new.desconto, new.rateio)
       is distinct from (old.valor, old.unidade_id, old.categoria_id, old.vencimento, old.pago_em, old.valor_pago, old.conta_bancaria_id, old.forma, old.juros, old.desconto, old.rateio) then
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

/* ---------- Pagamento parcial: a conta do saldo leva o mesmo rateio ---------- */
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
    insert into public.contas_pagar (unidade_id, categoria_id, rateio, favorecido, documento, valor, vencimento, forma, obs, origem, chave_importacao)
    values (c.unidade_id, c.categoria_id, c.rateio, c.favorecido, left(coalesce(c.documento, '') || ' (saldo)', 60), v_resto, c.vencimento, c.forma,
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

/* ---------- Categoria usada no rateio também conta como usada ---------- */
create or replace function public.categoria_financeira_proteger()
returns trigger language plpgsql set search_path = '' as $$
declare usos bigint;
begin
  if new.tipo is distinct from old.tipo then
    select (select count(*) from public.contas_pagar where categoria_id = old.id)
         + (select count(*) from public.contas_receber where categoria_id = old.id)
         + (select count(*) from public.contas_pagar where rateio @> jsonb_build_array(jsonb_build_object('categoria_id', old.id::text)))
         + (select count(*) from public.produtos where categoria_financeira_id = old.id)
         + (select count(*) from public.insumos where categoria_financeira_id = old.id)
         + (select count(*) from public.eventos_folha where categoria_financeira_id = old.id)
      into usos;
    if usos > 0 then
      raise exception 'A categoria % já tem % uso(s) (contas, produtos, insumos ou eventos da folha): ela não troca de tipo (receita ↔ despesa). Crie uma categoria nova.', old.codigo, usos
        using errcode = 'P0001';
    end if;
  end if;
  if old.codigo in ('1.01', '1.02') then
    if old.ativo and not new.ativo then
      raise exception '% é a categoria padrão da venda: ela não pode ser desativada.', old.codigo using errcode = 'P0001';
    end if;
    if new.codigo <> old.codigo then
      raise exception '% é a categoria padrão da venda: ela não muda de grupo nem de código.', old.codigo using errcode = 'P0001';
    end if;
    if new.tipo <> 'receita' then
      raise exception '% é a categoria padrão da venda: ela é sempre receita.', old.codigo using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
