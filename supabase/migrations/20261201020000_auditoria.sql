-- =====================================================================
-- Gran Sabor · auditoria (revisão do sistema, grupo 8) · 01/12/2026
--   · Tabela auditoria: cada inclusão e alteração em QUALQUER tabela grava quem, quando,
--     a tabela, o registro, a ação (incluiu, alterou, cancelou, pagou, recebeu, estornou,
--     inativou) e só os campos que mudaram (de → para). Exclusão já é bloqueada no banco.
--   · Ninguém altera nem apaga a auditoria (nem pela tela, nem pela API).
--   · Ver: só quem tem a marca acesso_rescisao (Alexandre e Fernanda), como a rescisão.
--   · Ao vivo: dados_versao 'auditoria' (a tela relê quando a versão sobe).
-- Tabela nova daqui em diante: criar também o gatilho <tabela>_auditoria.
-- Nada de dado real aqui: o repositório é público.
-- =====================================================================

create table public.auditoria (
  id            bigint generated always as identity primary key,
  em            timestamptz not null default now(),
  usuario       uuid,
  usuario_nome  text not null default '',
  tabela        text not null,
  registro      text not null default '',
  acao          text not null check (acao in ('incluiu', 'alterou', 'cancelou', 'pagou', 'recebeu', 'estornou', 'inativou', 'reativou')),
  rotulo        text not null default '',
  mudancas      jsonb   -- { campo: [de, para] }
);
comment on table public.auditoria is 'Quem alterou o quê (grupo 8). Gravada só pelo gatilho; ninguém altera nem apaga';
create index auditoria_em on public.auditoria (em desc);
create index auditoria_registro on public.auditoria (tabela, registro, em desc);
create index auditoria_usuario on public.auditoria (usuario, em desc);

alter table public.auditoria enable row level security;
create policy auditoria_ver on public.auditoria for select to authenticated using ((select public.pode_rescisao()));
revoke all on public.auditoria from anon, authenticated;
grant select on public.auditoria to authenticated;

-- Ninguém altera nem apaga (nem o dono do banco por engano pela API)
create or replace function public.auditoria_imutavel()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'A auditoria não se altera nem se apaga.' using errcode = '42501';
end;
$$;
create trigger auditoria_imutavel before update or delete on public.auditoria
  for each row execute function public.auditoria_imutavel();
create trigger auditoria_sem_truncar before truncate on public.auditoria
  for each statement execute function public.auditoria_imutavel();

-- Valor grande (lista de itens de uma venda, PDF...) não entra inteiro: só o aviso de que mudou
create or replace function public.auditoria_curto(v jsonb)
returns jsonb
language sql immutable
set search_path = ''
as $$
  select case when v is null then null
              when length(v::text) > 240 then to_jsonb('(' || case jsonb_typeof(v) when 'array' then 'lista' when 'object' then 'detalhe' else 'texto' end || ' alterado)')
              else v end;
$$;

create or replace function public.auditar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n jsonb := to_jsonb(new);
  o jsonb;
  m jsonb := '{}';
  k text;
  acao text;
  quem text := '';
  ign constant text[] := array['atualizado_em', 'atualizado_por', 'criado_em', 'cancelado_por', 'versao'];
  resumo constant text[] := array['valor', 'vencimento', 'salario', 'situacao', 'preco', 'documento', 'competencia', 'tipo', 'comp', 'colab', 'evento', 'qtd', 'data', 'inicio', 'dias'];
begin
  if tg_op = 'INSERT' then
    acao := 'incluiu';
    -- só um resumo do que entrou (o registro inteiro fica na própria tabela)
    foreach k in array resumo loop
      if n ? k and n->k is not null and jsonb_typeof(n->k) <> 'object' then m := m || jsonb_build_object(k, jsonb_build_array(null, public.auditoria_curto(n->k)));
      elsif jsonb_typeof(n->'dados') = 'object' and (n->'dados') ? k then m := m || jsonb_build_object(k, jsonb_build_array(null, public.auditoria_curto(n->'dados'->k)));
      end if;
    end loop;
  else
    o := to_jsonb(old);
    for k in select jsonb_object_keys(n) loop
      continue when k = any(ign);
      if k = 'dados' and jsonb_typeof(n->k) = 'object' and jsonb_typeof(o->k) = 'object' then
        -- espelho (registro inteiro em "dados"): compara campo a campo dentro dele
        m := m || coalesce((select jsonb_object_agg(d.c, jsonb_build_array(public.auditoria_curto(o->'dados'->d.c), public.auditoria_curto(n->'dados'->d.c)))
                              from (select jsonb_object_keys(n->'dados') c union select jsonb_object_keys(o->'dados')) d
                             where d.c <> all(ign) and (n->'dados'->d.c) is distinct from (o->'dados'->d.c)), '{}');
      elsif (n->k) is distinct from (o->k) then
        m := m || jsonb_build_object(k, jsonb_build_array(public.auditoria_curto(o->k), public.auditoria_curto(n->k)));
      end if;
    end loop;
    if m = '{}' then return null; end if;   -- nada mudou de verdade (só carimbo de hora)
    acao := case
      when n ? 'cancelado_em' and o->>'cancelado_em' is null and n->>'cancelado_em' is not null then 'cancelou'
      when n ? 'pago_em' and o->>'pago_em' is null and n->>'pago_em' is not null then 'pagou'
      when n ? 'recebido_em' and o->>'recebido_em' is null and n->>'recebido_em' is not null then 'recebeu'
      when (n ? 'pago_em' and o->>'pago_em' is not null and n->>'pago_em' is null)
        or (n ? 'recebido_em' and o->>'recebido_em' is not null and n->>'recebido_em' is null) then 'estornou'
      when n ? 'ativo' and (o->>'ativo')::boolean is true and (n->>'ativo')::boolean is false then 'inativou'
      when n ? 'ativo' and (o->>'ativo')::boolean is false and (n->>'ativo')::boolean is true then 'reativou'
      else 'alterou' end;
  end if;
  select coalesce(nullif(u.nome, ''), u.email, '') into quem from public.usuarios u where u.id = auth.uid();
  insert into public.auditoria (usuario, usuario_nome, tabela, registro, acao, rotulo, mudancas)
  values (auth.uid(), coalesce(quem, ''), tg_table_name,
          coalesce(n->>'id', n->>'codigo', n->>'tabela', ''), acao,
          left(coalesce(n->>'nome', n->>'favorecido', n->>'descricao', n->>'apelido', n->'dados'->>'nome', n->'dados'->>'razao',
                        n->'dados'->>'descricao', n->>'documento', n->>'codigo', n->>'email', ''), 120),
          nullif(m, '{}'));
  return null;
end;
$$;
revoke all on function public.auditar() from public, anon, authenticated;

-- Gatilho em todas as tabelas (menos as de controle)
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r'
             and c.relname not in ('auditoria', 'dados_versao', 'dados_apagados') loop
    execute format('drop trigger if exists %I on public.%I', t || '_auditoria', t);
    execute format('create trigger %I after insert or update on public.%I for each row execute function public.auditar()', t || '_auditoria', t);
  end loop;
end $$;

-- Ao vivo: a tela de auditoria aberta relê quando a versão sobe
create trigger auditoria_versao after insert on public.auditoria
  for each statement execute function public.subir_versao();
insert into public.dados_versao (tabela) values ('auditoria') on conflict (tabela) do nothing;
alter publication supabase_realtime add table public.auditoria;
