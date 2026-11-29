-- Foto do produto na grade do PDV. Caminho relativo ao app (/produtos/<handle>.webp) para as fotos
-- que vêm no repositório, ou URL completa para fotos enviadas depois pelo back office.
alter table public.produtos add column if not exists imagem_url text;
