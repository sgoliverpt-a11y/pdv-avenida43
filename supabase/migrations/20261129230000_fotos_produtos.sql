-- Back office: fotos dos produtos no Supabase Storage.
-- Bucket público para leitura (o celular mostra a foto sem login e guarda no cache para vender offline);
-- só a conta da loja (autenticada) envia, troca ou apaga fotos.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('produtos', 'produtos', true, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "loja lista fotos" on storage.objects;
drop policy if exists "loja envia fotos" on storage.objects;
drop policy if exists "loja troca fotos" on storage.objects;
drop policy if exists "loja apaga fotos" on storage.objects;

create policy "loja lista fotos" on storage.objects for select to authenticated
  using (bucket_id = 'produtos');
create policy "loja envia fotos" on storage.objects for insert to authenticated
  with check (bucket_id = 'produtos');
create policy "loja troca fotos" on storage.objects for update to authenticated
  using (bucket_id = 'produtos') with check (bucket_id = 'produtos');
create policy "loja apaga fotos" on storage.objects for delete to authenticated
  using (bucket_id = 'produtos');
