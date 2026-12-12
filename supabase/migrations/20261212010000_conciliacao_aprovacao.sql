-- =====================================================================
-- Gran Sabor · conciliação com nome diferente → aprovação da Fernanda (12/12/2026)
-- Regra do Alexandre: a conciliação confronta o nome do destinatário do
-- extrato com o favorecido do título. Diferente (ex.: título do freelancer,
-- Pix para a esposa) fica bloqueado; o financeiro pode conciliar mesmo assim
-- só com justificativa, e a linha vai para a tela Financeiro › Aprovação da
-- conciliação, que só a Fernanda e o Alexandre abrem (marca da pessoa
-- usuarios.acesso_rescisao, a mesma da Rescisão e da Auditoria).
--   · aprovacao: null (nada a aprovar) | pendente | aprovada | recusada
--   · aprovar ou recusar: só quem tem a marca (gatilho; quem e quando ficam gravados)
--   · mandar para aprovação: justificativa de pelo menos 10 letras
--   · ligar a outra conta ou desfazer: a aprovação anterior deixa de valer
-- A divergência de nome é calculada na tela (assets/js/nome-extrato.js) a partir
-- do dado de agora: corrigiu o favorecido, some da fila sozinha.
-- Nenhum dado pessoal aqui: o repositório é público.
-- =====================================================================

alter table public.extrato_lancamentos
  add column if not exists aprovacao text,
  add column if not exists justificativa text,
  add column if not exists conciliado_por uuid,
  add column if not exists conciliado_em timestamptz,
  add column if not exists aprovado_por uuid,
  add column if not exists aprovado_em timestamptz,
  add column if not exists motivo_recusa text,
  add column if not exists titulo_recusado uuid;

do $$ begin
  alter table public.extrato_lancamentos add constraint extrato_aprovacao_valida check (aprovacao is null or aprovacao in ('pendente', 'aprovada', 'recusada'));
exception when duplicate_object then null; end $$;

comment on column public.extrato_lancamentos.aprovacao is 'Conciliação com nome diferente: pendente (aguarda a Fernanda), aprovada ou recusada';
comment on column public.extrato_lancamentos.titulo_recusado is 'Título (pagar ou receber) cuja ligação foi recusada na aprovação';
comment on column public.extrato_lancamentos.justificativa is 'Por que o financeiro conciliou com o nome diferente do título';

create or replace function public.extrato_conciliacao_aprovacao()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  ligou boolean := (new.conta_pagar_id, new.conta_receber_id) is distinct from (old.conta_pagar_id, old.conta_receber_id);
begin
  -- quem ligou a linha ao título, e quando
  if ligou then
    if new.conta_pagar_id is not null or new.conta_receber_id is not null then
      new.conciliado_por := auth.uid(); new.conciliado_em := now();
    elsif new.aprovacao is distinct from 'recusada' then   -- recusada: guarda quem tinha conciliado
      new.conciliado_por := null; new.conciliado_em := null;
    end if;
    -- ligou a outra conta (ou desfez) sem mandar nova aprovação: a decisão anterior não vale mais
    if new.aprovacao is not distinct from old.aprovacao and old.aprovacao in ('pendente', 'aprovada') then
      new.aprovacao := null; new.justificativa := null; new.aprovado_por := null; new.aprovado_em := null;
    end if;
  end if;

  if new.aprovacao is distinct from old.aprovacao then
    if new.aprovacao in ('aprovada', 'recusada') then
      if not public.pode_rescisao() then
        raise exception 'Só a Fernanda e o Alexandre aprovam ou recusam conciliação com diferença.' using errcode = '42501';
      end if;
      if new.aprovacao = 'recusada' and length(trim(coalesce(new.motivo_recusa, ''))) < 5 then
        raise exception 'Escreva o motivo da recusa.' using errcode = '23514';
      end if;
      new.aprovado_por := auth.uid(); new.aprovado_em := now();
    elsif new.aprovacao = 'pendente' then
      if length(trim(coalesce(new.justificativa, ''))) < 10 then
        raise exception 'Escreva a justificativa (pelo menos 10 letras) para conciliar com o nome diferente.' using errcode = '23514';
      end if;
      if new.conta_pagar_id is null and new.conta_receber_id is null then
        raise exception 'Só vai para aprovação a linha conciliada.' using errcode = '23514';
      end if;
      new.aprovado_por := null; new.aprovado_em := null; new.motivo_recusa := null;
    end if;
  elsif old.aprovacao in ('aprovada', 'recusada') and (new.aprovado_por, new.aprovado_em, new.motivo_recusa) is distinct from (old.aprovado_por, old.aprovado_em, old.motivo_recusa)
        and not public.pode_rescisao() then
    raise exception 'A decisão da aprovação não se muda.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists extrato_conciliacao_aprovacao on public.extrato_lancamentos;
create trigger extrato_conciliacao_aprovacao before update on public.extrato_lancamentos
  for each row execute function public.extrato_conciliacao_aprovacao();
