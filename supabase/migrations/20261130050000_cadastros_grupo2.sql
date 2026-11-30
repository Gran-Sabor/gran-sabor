-- =====================================================================
-- Gran Sabor · cadastros (revisão de 30/11/2026, grupo 2)
-- 2.9  CNPJ não se repete em fornecedores nem em clientes PJ (a tela confere
--      o dígito e o repetido; o banco garante mesmo com dois computadores).
-- 2.11 Centro de custo: código único dentro da unidade.
-- 2.10 Categoria financeira já usada não troca de receita para despesa (nem
--      o contrário): o histórico mudaria de lado. As categorias padrão da
--      venda (1.01 e 1.02) não se desativam nem mudam de código.
-- 2.11 Código da categoria nova dado pelo banco com trava: duas pessoas
--      criando no mesmo grupo ao mesmo tempo não recebem o mesmo código.
-- Cancelados (nada se exclui) ficam fora das regras de "único".
-- =====================================================================

/* ---------- Únicos nos cadastros espelhados (registro em "dados") ---------- */
create unique index fornecedores_cnpj_unico on public.fornecedores ((dados ->> 'cnpj'))
  where cancelado_em is null and coalesce(dados ->> 'cnpj', '') <> '';
create unique index clientes_pj_cnpj_unico on public.clientes_pj ((dados ->> 'cnpj'))
  where cancelado_em is null and coalesce(dados ->> 'cnpj', '') <> '';
create unique index centros_codigo_unico on public.centros ((dados ->> 'unidade'), upper(dados ->> 'codigo'))
  where cancelado_em is null and coalesce(dados ->> 'codigo', '') <> '';

/* ---------- Código automático da categoria, com trava por grupo ---------- */
create or replace function public.categoria_no_grupo()
returns trigger language plpgsql set search_path = '' as $$
declare g public.grupos_financeiros; n smallint; s int;
begin
  if new.grupo_id is null then
    if coalesce(new.codigo, '') = '' then
      raise exception 'Escolha o grupo da categoria.' using errcode = 'P0001';
    end if;
    n := split_part(new.codigo, '.', 1)::smallint;
    select * into g from public.grupos_financeiros where numero = n;
    if not found then
      insert into public.grupos_financeiros (numero, nome, dre) values (n, coalesce(nullif(trim(new.grupo), ''), 'Grupo ' || n), new.dre)
      returning * into g;
    end if;
    new.grupo_id := g.id;
  else
    select * into g from public.grupos_financeiros where id = new.grupo_id;
    if not found then
      raise exception 'O grupo escolhido não existe mais. Feche e escolha de novo.' using errcode = 'P0001';
    end if;
  end if;
  new.grupo := g.nome;
  -- código automático e sequencial: sem código, ou mudou de grupo → o último do grupo + 1.
  -- A trava (por grupo, até o fim da gravação) faz a segunda pessoa esperar a primeira e pegar o próximo.
  if coalesce(new.codigo, '') = '' or split_part(new.codigo, '.', 1)::smallint <> g.numero then
    perform pg_advisory_xact_lock(hashtext('categorias_financeiras_codigo'), g.numero);
    select coalesce(max(split_part(codigo, '.', 2)::int), 0) + 1 into s
      from public.categorias_financeiras where split_part(codigo, '.', 1)::smallint = g.numero and id <> new.id;
    new.codigo := g.numero || '.' || lpad(s::text, 2, '0');
  end if;
  return new;
end;
$$;

/* ---------- Categoria usada não muda de lado; padrão da venda fica ---------- */
create or replace function public.categoria_financeira_proteger()
returns trigger language plpgsql set search_path = '' as $$
declare usos bigint;
begin
  if new.tipo is distinct from old.tipo then
    select (select count(*) from public.contas_pagar where categoria_id = old.id)
         + (select count(*) from public.contas_receber where categoria_id = old.id)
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
-- roda depois de categorias_financeiras_grupo (ordem alfabética), já com o código novo calculado
create trigger categorias_financeiras_proteger before update on public.categorias_financeiras
  for each row execute function public.categoria_financeira_proteger();

-- A conferência acima (e a contagem da tela) procuram as contas pela categoria
create index if not exists contas_pagar_categoria on public.contas_pagar (categoria_id);
create index if not exists contas_receber_categoria on public.contas_receber (categoria_id);
