-- Gota de Vida: tabela de tokens de push (notificações remotas)
-- Execute no SQL Editor depois do schema.sql.

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  updated_at timestamptz not null default now()
);

alter table public.push_tokens enable row level security;

-- Cada pessoa gerencia apenas os tokens dos próprios aparelhos.
-- (A Edge Function lê todos com a chave de serviço, que ignora estas regras.)
create policy push_tokens_own_read on public.push_tokens for select to authenticated using (user_id = auth.uid());
create policy push_tokens_own_write on public.push_tokens for insert to authenticated with check (user_id = auth.uid());
create policy push_tokens_own_update on public.push_tokens for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_tokens_own_delete on public.push_tokens for delete to authenticated using (user_id = auth.uid());
