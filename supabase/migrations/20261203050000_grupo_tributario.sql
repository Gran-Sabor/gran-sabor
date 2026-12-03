-- Grupo Tributário no menu (telas a construir): o perfil Financeiro já passa a enxergar.
-- O Gestor vê tudo; os demais perfis ganham pela tela Configurações › Usuários e acessos.
update public.perfis
   set telas = (select array_agg(distinct t) from unnest(telas || array[
         'regime_tributario','apuracao_impostos','guias_impostos','retencoes','obrigacoes']) t)
 where codigo = 'financeiro';
