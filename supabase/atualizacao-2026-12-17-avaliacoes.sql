-- Avaliações dos clientes que a dona aprovou para o portfólio (lais3d.com.br).
-- Ficam dentro das demandas (workspace.data -> projects[].avaliacao) com "site": true.
-- O site chama esta função sem login e recebe só o que foi aprovado (nome com sobrenome abreviado).
-- Pode rodar mais de uma vez.
create or replace function public.avaliacoes_portfolio()
returns table (nome text, papel text, servico text, estrelas int, texto text, quando text)
language sql stable security definer set search_path = public as $$
  select
    trim(split_part(a->>'name', ' ', 1) || case when split_part(a->>'name', ' ', 2) <> '' then ' ' || upper(left(split_part(a->>'name', ' ', array_length(regexp_split_to_array(trim(a->>'name'), '\s+'), 1)), 1)) || '.' else '' end) as nome,
    coalesce(a->>'role', '') as papel,
    coalesce(a->>'service', '') as servico,
    coalesce((a->>'stars')::int, 5) as estrelas,
    a->>'text' as texto,
    coalesce(a->>'at', '') as quando
  from public.workspace w
  join public.admins ad on ad.user_id = w.user_id
  cross join lateral jsonb_array_elements(coalesce(w.data->'projects', '[]'::jsonb)) p
  cross join lateral (select p->'avaliacao' as a) x
  where coalesce((a->>'site')::boolean, false) and coalesce((a->>'pode')::boolean, false) and coalesce(a->>'text', '') <> ''
  order by a->>'at' desc
  limit 30;
$$;
revoke execute on function public.avaliacoes_portfolio() from public;
grant execute on function public.avaliacoes_portfolio() to anon, authenticated;
