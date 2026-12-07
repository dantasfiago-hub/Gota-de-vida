-- Gota de Vida: esquema do banco (Supabase / PostgreSQL)
-- Como usar: Supabase > SQL Editor > cole este arquivo inteiro e execute (New query > Run).
-- Pode ser executado de novo em um projeto vazio. Em projeto com dados, execute por partes.

-- =====================================================================
-- 1. Tabelas
-- =====================================================================
create table public.hemocenters (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  city text not null,
  phone text,
  hours text,
  email text,
  lat double precision,
  lng double precision
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'donor' check (role in ('donor', 'admin')),
  name text not null,
  cpf text not null unique,
  birth_date date,
  email text not null,
  phone text,
  city text,
  state text,
  blood_type text not null default 'Não sei'
    check (blood_type in ('A+','A-','B+','B-','AB+','AB-','O+','O-','Não sei')),
  hemocenter_id uuid references public.hemocenters(id),
  notification_prefs jsonb not null default '{"campaigns": true, "appointments": true, "exams": true}',
  created_at timestamptz not null default now()
);

-- O CPF é único pelos dígitos, mesmo que alguém envie com ou sem pontuação.
create unique index profiles_cpf_digits_unique on public.profiles ((regexp_replace(cpf, '\D', '', 'g'))) where cpf <> '';

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  hemocenter_id uuid not null references public.hemocenters(id),
  city text not null,
  location text not null,
  date date not null,
  end_date date,
  time text not null,
  description text not null,
  status text not null default 'Aberta' check (status in ('Aberta', 'Em andamento', 'Encerrada')),
  goal integer not null check (goal > 0),
  group_name text,
  base_participants integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.campaign_interests (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (campaign_id, user_id)
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_name text not null,
  hemocenter_id uuid not null references public.hemocenters(id),
  campaign_id uuid references public.campaigns(id) on delete set null,
  date date not null,
  time text not null,
  status text not null default 'Solicitado' check (status in ('Solicitado', 'Confirmado', 'Cancelado', 'Concluído')),
  created_at timestamptz not null default now()
);
-- Regras de conflito aplicadas no banco (valem mesmo se duas pessoas agendarem ao mesmo tempo)
create unique index appointments_one_per_user_day on public.appointments (user_id, date) where status <> 'Cancelado';
create unique index appointments_slot_unique on public.appointments (hemocenter_id, date, time) where status <> 'Cancelado';

create table public.donations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  date date not null,
  hemocenter_id uuid not null references public.hemocenters(id),
  type text not null default 'Sangue total',
  status text not null default 'Registrada' check (status in ('Registrada', 'Em validação'))
);

create sequence public.exam_code_seq;

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_name text not null,
  record_code text not null unique,
  donation_id uuid references public.donations(id) on delete cascade,
  done_at date not null,
  processed boolean not null default false,
  validated boolean not null default false,
  released boolean not null default false,
  released_at date,
  -- a regra "só libera o que foi validado" também vale no banco
  constraint exams_release_requires_validation check (not released or validated)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('campanha', 'comunicado', 'agendamento', 'doacao', 'exame')),
  title text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.blood_needs (
  hemocenter_id uuid not null references public.hemocenters(id) on delete cascade,
  blood_type text not null check (blood_type in ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  level text not null check (level in ('Estável', 'Atenção', 'Crítico')),
  primary key (hemocenter_id, blood_type)
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- 2. Funções auxiliares
-- =====================================================================
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- Funcionário da unidade informada. Quem não tem unidade cadastrada (hemocenter_id nulo) atua em todas.
create or replace function public.is_staff_of(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and (p.hemocenter_id is null or p.hemocenter_id = h)
  );
$$;

-- Cria o perfil quando alguém se cadastra. O perfil nasce SEMPRE como doador:
-- o papel nunca vem dos dados enviados pelo app.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, role, name, cpf, birth_date, email, phone, city, state, blood_type)
  values (
    new.id, 'donor',
    coalesce(new.raw_user_meta_data->>'name', ''),
    coalesce(new.raw_user_meta_data->>'cpf', ''),
    nullif(new.raw_user_meta_data->>'birth_date', '')::date,
    new.email,
    new.raw_user_meta_data->>'phone',
    new.raw_user_meta_data->>'city',
    new.raw_user_meta_data->>'state',
    coalesce(nullif(new.raw_user_meta_data->>'blood_type', ''), 'Não sei')
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Quem não é funcionário não pode mudar papel, unidade, CPF nem e-mail do próprio perfil.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.role := old.role;
    new.hemocenter_id := old.hemocenter_id;
    new.cpf := old.cpf;
    new.email := old.email;
  end if;
  return new;
end $$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Login por CPF: devolve o e-mail da conta. Aceita só 11 dígitos.
-- Atenção: quem chama consegue descobrir o e-mail ligado a um CPF. Para um sistema real,
-- troque por login só com e-mail ou por uma Edge Function com limite de tentativas.
create or replace function public.email_for_login(identifier text) returns text
language sql stable security definer set search_path = public as $$
  select email from public.profiles
  where length(identifier) = 11 and regexp_replace(cpf, '\D', '', 'g') = identifier
  limit 1;
$$;
grant execute on function public.email_for_login(text) to anon, authenticated;

-- Horários ocupados de uma unidade em um dia (o doador não enxerga agendamentos de outros).
create or replace function public.taken_slots(p_hemocenter uuid, p_date date) returns setof text
language sql stable security definer set search_path = public as $$
  select time from public.appointments
  where hemocenter_id = p_hemocenter and date = p_date and status <> 'Cancelado';
$$;
grant execute on function public.taken_slots(uuid, date) to authenticated;

-- Registro da doação (só funcionário): conclui o agendamento, cria a doação e abre o exame.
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

-- =====================================================================
-- 3. Segurança por linha (RLS): cada pessoa só acessa o que pode
-- =====================================================================
alter table public.hemocenters enable row level security;
alter table public.profiles enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_interests enable row level security;
alter table public.appointments enable row level security;
alter table public.donations enable row level security;
alter table public.exams enable row level security;
alter table public.notifications enable row level security;
alter table public.blood_needs enable row level security;
alter table public.announcements enable row level security;

-- Hemocentros, campanhas, estoque e comunicados: leitura para quem está logado; escrita só do funcionário.
create policy hemocenters_read on public.hemocenters for select to authenticated using (true);
create policy campaigns_read on public.campaigns for select to authenticated using (true);
create policy campaigns_write on public.campaigns for all to authenticated using (public.is_staff_of(hemocenter_id)) with check (public.is_staff_of(hemocenter_id));
create policy needs_read on public.blood_needs for select to authenticated using (true);
create policy needs_write on public.blood_needs for all to authenticated using (public.is_staff_of(hemocenter_id)) with check (public.is_staff_of(hemocenter_id));
create policy announcements_read on public.announcements for select to authenticated using (true);
create policy announcements_insert on public.announcements for insert to authenticated with check (public.is_admin());

-- Perfis: o doador vê e edita o próprio; o funcionário vê todos.
create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Interesse em campanhas: todos veem (para contar participantes), cada um altera só o seu.
create policy interests_read on public.campaign_interests for select to authenticated using (true);
create policy interests_insert on public.campaign_interests for insert to authenticated with check (user_id = auth.uid());
create policy interests_delete on public.campaign_interests for delete to authenticated using (user_id = auth.uid());

-- Agendamentos: o doador vê os seus, cria como "Solicitado" e só pode cancelar; o funcionário gerencia todos.
create policy appts_read on public.appointments for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy appts_insert on public.appointments for insert to authenticated with check (user_id = auth.uid() and status = 'Solicitado');
-- o doador só cancela o que ainda está em aberto (não mexe em agendamento já concluído)
create policy appts_cancel on public.appointments for update to authenticated using (user_id = auth.uid() and status in ('Solicitado', 'Confirmado')) with check (user_id = auth.uid() and status = 'Cancelado');
create policy appts_admin on public.appointments for update to authenticated using (public.is_staff_of(hemocenter_id)) with check (public.is_staff_of(hemocenter_id));

-- Doações e exames: o doador só lê os seus; só funcionário altera (a criação passa por register_donation).
create policy donations_read on public.donations for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy donations_admin on public.donations for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy exams_read on public.exams for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy exams_admin on public.exams for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Notificações: cada pessoa lê e marca como lidas as suas; criar: para si ou, se funcionário, para qualquer doador.
create policy notifs_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifs_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifs_insert on public.notifications for insert to authenticated with check (user_id = auth.uid() or public.is_admin());

-- =====================================================================
-- 4. Dados iniciais (fictícios, os mesmos do modo demonstração)
-- =====================================================================
insert into public.hemocenters (id, name, address, city, phone, hours, email, lat, lng) values
  ('00000000-0000-0000-0000-000000000001', 'Hemocentro Modelo – Natal (demonstrativo)', 'Rua Exemplo, 100 – endereço fictício', 'Natal', '(84) 0000-0001', 'Seg a sex, 07h às 17h', 'contato.natal@exemplo.invalid', -5.7945, -35.211),
  ('00000000-0000-0000-0000-000000000002', 'Unidade de Coleta Modelo – Mossoró (demonstrativo)', 'Avenida Exemplo, 200 – endereço fictício', 'Mossoró', '(84) 0000-0002', 'Seg a sex, 07h às 16h', 'contato.mossoro@exemplo.invalid', -5.1875, -37.3441),
  ('00000000-0000-0000-0000-000000000003', 'Unidade de Coleta Modelo – Caicó (demonstrativo)', 'Praça Exemplo, 300 – endereço fictício', 'Caicó', '(84) 0000-0003', 'Seg a qui, 08h às 15h', 'contato.caico@exemplo.invalid', -6.4587, -37.0977),
  ('00000000-0000-0000-0000-000000000004', 'Unidade de Coleta Modelo – Currais Novos (demonstrativo)', 'Travessa Exemplo, 400 – endereço fictício', 'Currais Novos', '(84) 0000-0004', 'Ter e qui, 08h às 14h', 'contato.curraisnovos@exemplo.invalid', -6.2606, -36.5174);

insert into public.blood_needs (hemocenter_id, blood_type, level) values
  ('00000000-0000-0000-0000-000000000001', 'A-', 'Atenção'),
  ('00000000-0000-0000-0000-000000000001', 'B-', 'Atenção'),
  ('00000000-0000-0000-0000-000000000001', 'AB-', 'Atenção'),
  ('00000000-0000-0000-0000-000000000001', 'O+', 'Atenção'),
  ('00000000-0000-0000-0000-000000000001', 'O-', 'Crítico'),
  ('00000000-0000-0000-0000-000000000002', 'O-', 'Atenção'),
  ('00000000-0000-0000-0000-000000000002', 'B+', 'Atenção'),
  ('00000000-0000-0000-0000-000000000003', 'O+', 'Crítico'),
  ('00000000-0000-0000-0000-000000000003', 'A+', 'Atenção'),
  ('00000000-0000-0000-0000-000000000003', 'O-', 'Atenção');

-- Permissões de tabela (ver permissoes.sql)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
