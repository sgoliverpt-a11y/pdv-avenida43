-- Pesos dos volumes (composição), fotos dos produtos e controle de estoque.
-- Gerado a partir da planilha pesos-dos-volumes.xlsx preenchida em 29/11/2026. Pode rodar de novo.
-- Respostas de 29/11: melancia e abóbora japonesa só por kg (variação Unidade desativada); repolho
-- baixa por unidade (caixa = 12, meia = 6); toda caixa de tomate = 15 kg; cartela = 30 ovos = 2,5 dúzias;
-- bandeja de milho tem estoque próprio; sacos de 25 kg contam 24 kg (1 kg de quebra).

alter table public.produtos add column if not exists imagem_url text;

update public.produtos p set imagem_url = i.value
  from jsonb_each_text('{"abobora-japonesa": "/produtos/abobora-japonesa.webp", "abobrinha-kg": "/produtos/abobrinha-kg.webp", "baroa": "/produtos/baroa.webp", "batata-doce-kg": "/produtos/batata-doce-kg.webp", "beringela-kg": "/produtos/beringela-kg.webp", "beterraba-aaa-kg": "/produtos/beterraba-aaa-kg.webp", "cebola-media-kg": "/produtos/cebola-media-kg.webp", "cenoura-aaa-kg": "/produtos/cenoura-aaa-kg.webp", "chuchu-kg": "/produtos/chuchu-kg.webp", "ervilha-bdj": "/produtos/ervilha-bdj.webp", "gengibre": "/produtos/gengibre.webp", "inhame-kg": "/produtos/inhame-kg.webp", "jilo-kg": "/produtos/jilo-kg.webp", "maxixe": "/produtos/maxixe.webp", "melancia": "/produtos/melancia.webp", "milho-verde": "/produtos/milho-verde.webp", "pepino-kg": "/produtos/pepino-kg.webp", "pepino-jap-kg": "/produtos/pepino-jap-kg.webp", "pimentao-amarelo": "/produtos/pimentao-amarelo.webp", "pimentao": "/produtos/pimentao.webp", "pimentao-vermelho-kg": "/produtos/pimentao-vermelho-kg.webp", "quiabo-kg": "/produtos/quiabo-kg.webp", "repolho-unid": "/produtos/repolho-unid.webp", "repolho-roxo": "/produtos/repolho-roxo.webp", "tomate-grape-bdj": "/produtos/tomate-grape-bdj.webp", "tomate-italiano-kg": "/produtos/tomate-italiano-kg.webp", "tomate-molho-kg": "/produtos/tomate-molho-kg.webp", "tomate-picolo-bdj": "/produtos/tomate-picolo-bdj.webp", "tomate-salada": "/produtos/tomate-salada.webp", "vagem-fr-bdj": "/produtos/vagem-fr-bdj.webp", "vagem-mc-kg": "/produtos/vagem-mc-kg.webp", "vagem-mt-kg": "/produtos/vagem-mt-kg.webp"}'::jsonb) i
 where p.loyverse_handle = i.key;

-- Cada volume baixa o estoque da variação base: 1 Caixa de Cenoura AAA = 18 kg de "AAA Kg"
insert into public.composicao (variante_id, componente_id, quantidade)
select v.id, c.id, (x->>'q')::numeric
  from jsonb_array_elements('[{"v": "10019", "c": "10018", "q": 14.0}, {"v": "10013", "c": "10015", "q": 22.0}, {"v": "10096", "c": "10097", "q": 10.0}, {"v": "10100", "c": "10106", "q": 20.0}, {"v": "10103", "c": "10106", "q": 1.5}, {"v": "10099", "c": "10105", "q": 20.0}, {"v": "10102", "c": "10105", "q": 1.5}, {"v": "10101", "c": "10107", "q": 20.0}, {"v": "10104", "c": "10107", "q": 2.0}, {"v": "10118", "c": "10119", "q": 16.0}, {"v": "10049", "c": "10050", "q": 24.0}, {"v": "10022", "c": "10045", "q": 18.0}, {"v": "10051", "c": "10046", "q": 18.0}, {"v": "10133", "c": "10134", "q": 18.0}, {"v": "10029", "c": "10086", "q": 24.0}, {"v": "10052", "c": "10053", "q": 24.0}, {"v": "10088", "c": "10089", "q": 24.0}, {"v": "10021", "c": "10054", "q": 8.0}, {"v": "10020", "c": "10008", "q": 18.0}, {"v": "10048", "c": "10009", "q": 18.0}, {"v": "10113", "c": "10057", "q": 24.0}, {"v": "10056", "c": "10057", "q": 2.0}, {"v": "10011", "c": "10055", "q": 18.0}, {"v": "10010", "c": "10014", "q": 18.0}, {"v": "10040", "c": "10058", "q": 18.0}, {"v": "10028", "c": "10006", "q": 18.0}, {"v": "10059", "c": "10023", "q": 18.0}, {"v": "10060", "c": "10061", "q": 16.0}, {"v": "10127", "c": "10068", "q": 8.0}, {"v": "10012", "c": "10062", "q": 18.0}, {"v": "10063", "c": "10064", "q": 18.0}, {"v": "10038", "c": "10065", "q": 14.0}, {"v": "10024", "c": "10007", "q": 1.0}, {"v": "10047", "c": "10007", "q": 2.5}, {"v": "10037", "c": "10007", "q": 12.0}, {"v": "10091", "c": "10111", "q": 18.0}, {"v": "10093", "c": "10111", "q": 0.333}, {"v": "10090", "c": "10110", "q": 18.0}, {"v": "10092", "c": "10110", "q": 0.333}, {"v": "10094", "c": "10095", "q": 10.0}, {"v": "10132", "c": "10135", "q": 12.0}, {"v": "10066", "c": "10067", "q": 6.0}, {"v": "10123", "c": "10124", "q": 40.0}, {"v": "10136", "c": "10137", "q": 4.0}, {"v": "10032", "c": "10070", "q": 30.0}, {"v": "10114", "c": "10070", "q": 15.0}, {"v": "10042", "c": "10073", "q": 16.0}, {"v": "10025", "c": "10071", "q": 16.0}, {"v": "10041", "c": "10072", "q": 8.0}, {"v": "10002", "c": "10074", "q": 8.0}, {"v": "10001", "c": "10075", "q": 8.0}, {"v": "10004", "c": "10076", "q": 8.0}, {"v": "10005", "c": "10079", "q": 15.0}, {"v": "10003", "c": "10080", "q": 15.0}, {"v": "10081", "c": "10120", "q": 15.0}, {"v": "10082", "c": "10120", "q": 15.0}, {"v": "10087", "c": "10120", "q": 15.0}, {"v": "10000", "c": "10084", "q": 12.0}, {"v": "10030", "c": "10085", "q": 12.0}, {"v": "10027", "c": "10112", "q": 12.0}, {"v": "10125", "c": "10112", "q": 6.0}, {"v": "10036", "c": "10109", "q": 12.0}, {"v": "10026", "c": "10079", "q": 15.0}, {"v": "10069", "c": "10070", "q": 2.5}]'::jsonb) x
  join public.variantes v on v.sku = x->>'v'
  join public.variantes c on c.sku = x->>'c'
on conflict (variante_id, componente_id) do update set quantidade = excluded.quantidade;

-- Vendidas só por kg
update public.variantes set ativo = false where sku in ('10130', '10116');  -- Melancia Unidade, Abóbora Japonesa Unidade

-- Controle de estoque: liga nas variações base e desliga nos volumes (o volume baixa da base)
update public.variantes v
   set controla_estoque = not exists (select 1 from public.composicao c where c.variante_id = v.id)
 where v.sku <> '10117' and v.ativo;  -- Frete não tem estoque
update public.variantes set controla_estoque = false where sku = '10117';
update public.produtos p set composto = exists (
  select 1 from public.composicao c join public.variantes v on v.id = c.variante_id where v.produto_id = p.id);
