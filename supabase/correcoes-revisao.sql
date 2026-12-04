-- Gota de Vida: correções da revisão de código.
-- Use SOMENTE se você já executou o schema.sql e o push.sql antes. Em um projeto novo, os dois arquivos
-- já trazem estas correções. Execute no SQL Editor (New query > Run). Pode ser repetido sem problema.

-- 1. Funcionário por unidade (quem não tem unidade cadastrada continua atuando em todas)
create or replace function public.is_staff_of(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and (p.hemocenter_id is null or p.hemocenter_id = h)
  );
$$;

drop policy if exists campaigns_write on public.campaigns;
create policy campaigns_write on public.campaigns for all to authenticated using (public.is_staff_of(hemocenter_id)) with check (public.is_staff_of(hemocenter_id));

drop policy if exists needs_write on public.blood_needs;
create policy needs_write on public.blood_needs for all to authenticated using (public.is_staff_of(hemocenter_id)) with check (public.is_staff_of(hemocenter_id));

drop policy if exists appts_admin on public.appointments;
create policy appts_admin on public.appointments for update to authenticated using (public.is_staff_of(hemocenter_id)) with check (public.is_staff_of(hemocenter_id));

-- 2. O doador só cancela agendamento ainda em aberto
drop policy if exists appts_cancel on public.appointments;
create policy appts_cancel on public.appointments for update to authenticated
  using (user_id = auth.uid() and status in ('Solicitado', 'Confirmado'))
  with check (user_id = auth.uid() and status = 'Cancelado');

-- 3. Registro da doação: confere a unidade e usa o fuso de Natal (e não UTC) para a data
create or replace function public.register_donation(p_appointment uuid) returns public.donations
language plpgsql security definer set search_path = public as $$
declare
  a public.appointments;
  d public.donations;
begin
  if not public.is_admin() then
    raise exception 'Apenas funcionários do hemocentro podem registrar doações.';
  end if;
  select * into a from public.appointments where id = p_appointment for update;
  if not found then raise exception 'Agendamento não encontrado.'; end if;
  if not public.is_staff_of(a.hemocenter_id) then
    raise exception 'Este agendamento pertence a outra unidade.';
  end if;
  if a.status <> 'Confirmado' then
    raise exception 'Só é possível registrar a doação de um agendamento confirmado.';
  end if;
  update public.appointments set status = 'Concluído' where id = a.id;
  insert into public.donations (user_id, date, hemocenter_id, type, status)
    values (a.user_id, (now() at time zone 'America/Fortaleza')::date, a.hemocenter_id, 'Sangue total', 'Registrada') returning * into d;
  insert into public.exams (user_id, user_name, record_code, donation_id, done_at)
    values (a.user_id, a.user_name, 'REG-' || lpad(nextval('public.exam_code_seq')::text, 4, '0'), d.id, (now() at time zone 'America/Fortaleza')::date);
  insert into public.notifications (user_id, kind, title, body)
    values (a.user_id, 'doacao', 'Doação registrada', 'Obrigado por doar! Abra o app para ver seu histórico.');
  return d;
end $$;
grant execute on function public.register_donation(uuid) to authenticated;

-- 4. CPF único pelos dígitos. Se der erro aqui, existem dois cadastros com o mesmo CPF escrito de formas diferentes:
--    corrija um deles em Table Editor > profiles e execute este bloco de novo.
create unique index if not exists profiles_cpf_digits_unique on public.profiles ((regexp_replace(cpf, '\D', '', 'g'))) where cpf <> '';

-- 5. Token de push: o aparelho passa a pertencer a quem entrou por último
drop policy if exists push_tokens_own_write on public.push_tokens;
drop policy if exists push_tokens_own_update on public.push_tokens;

create or replace function public.register_push_token(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sessão inválida.'; end if;
  insert into public.push_tokens (token, user_id, updated_at) values (p_token, auth.uid(), now())
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
end $$;
revoke all on function public.register_push_token(text) from public, anon;
grant execute on function public.register_push_token(text) to authenticated;
