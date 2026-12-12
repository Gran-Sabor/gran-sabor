-- Freelancers: previsão de pagamento (Alexandre, 12/12/2026)
-- A data de execução nasce na solicitação; a previsão de pagamento é dada na CONFIRMAÇÃO
-- (quando a loja confirma que a pessoa trabalhou) e vira o vencimento da conta a pagar.
alter table public.freela_diarias
  add column if not exists previsao_pagamento date;
comment on column public.freela_diarias.previsao_pagamento is 'Previsão de pagamento dada na confirmação; vira o vencimento da conta a pagar';
