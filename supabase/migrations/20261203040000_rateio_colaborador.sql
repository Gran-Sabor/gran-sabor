-- =====================================================================
-- Gran Sabor · rateio do colaborador entre unidades (pedido da Fernanda, 02/12/2026)
-- Quem trabalha para as três lojas (ex.: administrativo, açougueiro da central) tem no cadastro
-- a divisão por unidade em percentual: rateio = [{"unidade_id": "...", "pct": 33.34}, ...] (soma 100).
-- A conta a pagar do salário continua UMA (um pagamento só, o total vai para o fluxo); ela nasce com
-- contas_pagar.rateio na proporção do cadastro, e os relatórios (DRE, CMV, resumos, filtros por loja)
-- mostram só a parte de cada loja. Null = sem rateio (tudo na unidade do colaborador).
-- =====================================================================

alter table public.colaboradores add column if not exists rateio jsonb;
alter table public.colaboradores drop constraint if exists colaboradores_rateio_lista;
alter table public.colaboradores add constraint colaboradores_rateio_lista
  check (rateio is null or (jsonb_typeof(rateio) = 'array' and jsonb_array_length(rateio) between 2 and 10));
comment on column public.colaboradores.rateio is 'Divisão do custo entre unidades: [{unidade_id, pct}] (soma 100). Null = tudo na unidade do colaborador.';

-- Confere cada parte (unidade existente, percentual > 0, sem repetir) e a soma (100%)
create or replace function public.colaborador_rateio()
returns trigger language plpgsql set search_path = public as $$
declare e jsonb; v_soma numeric := 0; v_un uuid; v_vistas uuid[] := '{}';
begin
  if new.rateio is null then return new; end if;
  for e in select * from jsonb_array_elements(new.rateio) loop
    begin v_un := (e->>'unidade_id')::uuid; exception when others then v_un := null; end;
    if v_un is null or not exists (select 1 from public.unidades u where u.id = v_un) then
      raise exception 'Rateio do colaborador: unidade não encontrada.' using errcode = '23514';
    end if;
    if v_un = any(v_vistas) then
      raise exception 'Rateio do colaborador: a mesma unidade aparece duas vezes.' using errcode = '23514';
    end if;
    v_vistas := v_vistas || v_un;
    if coalesce((e->>'pct')::numeric, 0) <= 0 then
      raise exception 'Rateio do colaborador: cada unidade precisa de percentual maior que zero.' using errcode = '23514';
    end if;
    v_soma := v_soma + (e->>'pct')::numeric;
  end loop;
  if abs(v_soma - 100) > 0.01 then
    raise exception 'Rateio do colaborador: os percentuais precisam somar 100%% (somam %).', v_soma using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.colaborador_rateio() from public, anon, authenticated;

drop trigger if exists colaboradores_a_rateio on public.colaboradores;
create trigger colaboradores_a_rateio before insert or update of rateio on public.colaboradores
  for each row execute function public.colaborador_rateio();

-- Quem lança contas a pagar sem tela de RH (perfil Financeiro) também precisa do rateio para a conta
-- do salário já nascer dividida: o básico ganha a coluna (percentual não é dado sensível).
create or replace view public.colaboradores_basico as
  select id, matricula, nome, cargo, unidade_id, admissao, demissao, turno, situacao, criado_em, atualizado_em, rateio
  from public.colaboradores
  where public.usuario_ativo();
