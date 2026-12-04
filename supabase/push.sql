-- Gota de Vida: tabela de tokens de push (notificações remotas)
-- Execute no SQL Editor depois do schema.sql.

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  updated_at timestamptz not null default now()
);

alter table public.push_tokens enable row level security;

-- Cada pessoa lê e apaga apenas os tokens dos próprios aparelhos.
-- (A Edge Function lê todos com a chave de serviço, que ignora estas regras.)
create policy push_tokens_own_read on public.push_tokens for select to authenticated using (user_id = auth.uid());
create policy push_tokens_own_delete on public.push_tokens for delete to authenticated using (user_id = auth.uid());

-- Gravar o token passa por esta função. Se o mesmo aparelho já estava ligado a outra conta
-- (ex.: a pessoa anterior saiu sem conexão), o token passa a pertencer a quem entrou agora,
-- e os avisos da conta antiga deixam de chegar neste aparelho.
create or replace function public.register_push_token(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sessão inválida.'; end if;
  insert into public.push_tokens (token, user_id, updated_at) values (p_token, auth.uid(), now())
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
end $$;
revoke all on function public.register_push_token(text) from public, anon;
grant execute on function public.register_push_token(text) to authenticated;
