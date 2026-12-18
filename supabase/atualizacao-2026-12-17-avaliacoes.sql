-- Avaliações que a dona aprovou para o portfólio (lais3d.com.br).
-- Vêm de dois lugares: das demandas (workspace.data -> projects[].avaliacao) e da central
-- (workspace.data -> avaliacoes[], link geral e depoimentos colados). Só entra o que tem "site": true e "pode": true.
-- O site chama sem login e recebe só nome com sobrenome abreviado, estrelas e a avaliação geral.
-- A sugestão de melhoria nunca sai daqui. As fixadas no topo vêm primeiro.
-- Pode rodar mais de uma vez.
create or replace function public.avaliacoes_portfolio()
returns table (nome text, papel text, servico text, estrelas int, texto text, quando text)
language sql stable security definer set search_path = public as $$
  with todas as (
    select p->'avaliacao' as a
    from public.workspace w
    join public.admins ad on ad.user_id = w.user_id
    cross join lateral jsonb_array_elements(coalesce(w.data->'projects', '[]'::jsonb)) p
    union all
    select v as a
    from public.workspace w
    join public.admins ad on ad.user_id = w.user_id
    cross join lateral jsonb_array_elements(coalesce(w.data->'avaliacoes', '[]'::jsonb)) v
  )
  select
    trim(split_part(trim(a->>'name'), ' ', 1) || case when array_length(regexp_split_to_array(trim(a->>'name'), '\s+'), 1) > 1 then ' ' || upper(left((regexp_split_to_array(trim(a->>'name'), '\s+'))[array_length(regexp_split_to_array(trim(a->>'name'), '\s+'), 1)], 1)) || '.' else '' end) as nome,
    coalesce(a->>'role', '') as papel,
    coalesce(a->>'service', '') as servico,
    least(5, greatest(1, coalesce((a->>'stars')::int, 5))) as estrelas,
    a->>'text' as texto,
    coalesce(a->>'at', '') as quando
  from todas
  where a is not null and jsonb_typeof(a) = 'object'
    and coalesce((a->>'site')::boolean, false) and coalesce((a->>'pode')::boolean, false) and coalesce(trim(a->>'text'), '') <> ''
  order by coalesce((a->>'destaque')::boolean, false) desc, a->>'at' desc
  limit 30;
$$;
revoke execute on function public.avaliacoes_portfolio() from public;
grant execute on function public.avaliacoes_portfolio() to anon, authenticated;
