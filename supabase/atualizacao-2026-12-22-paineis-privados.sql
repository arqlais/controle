-- Painel do cliente em pasta privada: o arquivo só sai pela função "avisos" (tipo painel),
-- que confere a dona logada, o aparelho confirmado ou o código enviado ao e-mail.
-- Pode rodar mais de uma vez. Não apaga nem altera dados.
insert into storage.buckets (id, name, public) values ('paineis', 'paineis', false) on conflict (id) do update set public = false;
drop policy if exists "paineis: dona vê" on storage.objects;
drop policy if exists "paineis: dona cria" on storage.objects;
drop policy if exists "paineis: dona altera" on storage.objects;
drop policy if exists "paineis: dona apaga" on storage.objects;
create policy "paineis: dona vê" on storage.objects for select to authenticated using (bucket_id = 'paineis' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "paineis: dona cria" on storage.objects for insert to authenticated with check (bucket_id = 'paineis' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "paineis: dona altera" on storage.objects for update to authenticated using (bucket_id = 'paineis' and (storage.foldername(name))[1] = auth.uid()::text) with check (bucket_id = 'paineis' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "paineis: dona apaga" on storage.objects for delete to authenticated using (bucket_id = 'paineis' and (storage.foldername(name))[1] = auth.uid()::text);
select 'paineis privados ok' as resultado;
