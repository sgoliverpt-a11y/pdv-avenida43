-- 3. Funcionários (sem PIN; o PIN é criado no celular no primeiro acesso)
insert into public.funcionarios (nome)
select n from (values ('AV43'), ('Jose Luiz'), ('Leonardo'), ('Tablet')) as f(n)
where not exists (select 1 from public.funcionarios x where x.nome = f.n);
