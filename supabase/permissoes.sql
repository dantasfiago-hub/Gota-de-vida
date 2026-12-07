-- Permissões de tabela para o papel "authenticated".
-- Projetos Supabase novos podem não dar acesso automático às tabelas do schema public (erro 403 na API).
-- As regras de linha (RLS) continuam valendo: este comando só libera o acesso, quem vê/edita o quê é decidido pelas policies.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
