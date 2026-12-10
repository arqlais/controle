-- lojas em revisão: o pedido fica pago, mas os arquivos só abrem quando a dona libera
alter table public.ape_pedidos add column if not exists aguarda_revisao boolean not null default false;
