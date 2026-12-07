import AsyncStorage from '@react-native-async-storage/async-storage';
import type { User } from '@/types';
import type { RegisterInput } from '@/utils/validators';
import { onlyDigits } from '@/utils/masks';
import { supabase } from './supabase';

const GENERIC_LOGIN_ERROR = 'E-mail/CPF ou senha incorretos.';
const PROFILE_CACHE = 'gdv_profile_cache';

interface ProfileRow {
  id: string;
  role: 'donor' | 'admin';
  name: string;
  cpf: string;
  birth_date: string | null;
  email: string;
  phone: string | null;
  city: string | null;
  state: string | null;
  blood_type: User['bloodType'];
  hemocenter_id: string | null;
  notification_prefs: User['notificationPrefs'];
}

const isoToBr = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '');
const brToIso = (br: string) => br.split('/').reverse().join('-');

export function profileToUser(r: ProfileRow): User {
  return {
    id: r.id,
    role: r.role,
    name: r.name,
    cpf: r.cpf,
    birthDate: isoToBr(r.birth_date),
    email: r.email,
    phone: r.phone ?? '',
    city: r.city ?? '',
    state: r.state ?? '',
    bloodType: r.blood_type,
    passwordHash: '', // a senha fica no Supabase Auth; o app nunca a recebe
    hemocenterId: r.hemocenter_id ?? undefined,
    notificationPrefs: r.notification_prefs ?? { campaigns: true, appointments: true, exams: true },
  };
}

async function fetchProfile(id: string): Promise<User | null> {
  const { data, error } = await supabase().from('profiles').select('*').eq('id', id).maybeSingle();
  if (error || !data) return null;
  return profileToUser(data as ProfileRow);
}

/** Visível conforme as regras de acesso: o doador vê só o próprio perfil, o hemocentro vê todos. */
export async function listUsers(): Promise<User[]> {
  const { data, error } = await supabase().from('profiles').select('*').order('name');
  if (error) throw new Error('Não foi possível carregar os usuários.');
  return (data as ProfileRow[]).map(profileToUser);
}

/**
 * Usuário da sessão salva. Sem internet na abertura do app, a leitura do perfil falha mesmo com a sessão válida;
 * nesse caso usa o último perfil conhecido desta mesma sessão (sem CPF, telefone e nascimento, para não deixar
 * dados pessoais guardados em texto puro no aparelho). Sem cache, volta para o login.
 */
export async function getSessionUser(): Promise<User | null> {
  try {
    const { data } = await supabase().auth.getSession();
    if (!data.session) return null;
    const id = data.session.user.id;
    const res = await supabase().from('profiles').select('*').eq('id', id).maybeSingle();
    if (!res.error) {
      if (!res.data) return null;
      const user = profileToUser(res.data as ProfileRow);
      const slim: User = { ...user, cpf: '', phone: '', birthDate: '' };
      AsyncStorage.setItem(PROFILE_CACHE, JSON.stringify(slim)).catch(() => undefined);
      return user;
    }
    const cached = await AsyncStorage.getItem(PROFILE_CACHE);
    if (cached) {
      const u = JSON.parse(cached) as User;
      if (u.id === id) return u;
    }
    return null;
  } catch {
    return null;
  }
}

export async function login(identifier: string, password: string): Promise<User> {
  let email = identifier.trim();
  if (!email.includes('@')) {
    const digits = onlyDigits(identifier);
    if (digits.length !== 11) throw new Error(GENERIC_LOGIN_ERROR);
    const { data } = await supabase().rpc('email_for_login', { identifier: digits });
    if (!data) throw new Error(GENERIC_LOGIN_ERROR);
    email = data as string;
  }
  const { data, error } = await supabase().auth.signInWithPassword({ email, password });
  if (error && /not confirmed/i.test(error.message)) {
    throw new Error('E-mail ainda não confirmado. Abra o e-mail enviado no cadastro e clique no link de confirmação.');
  }
  if (error && !/invalid login credentials|invalid_credentials/i.test(`${error.code ?? ''} ${error.message}`)) {
    if (/network|fetch|timeout|retryable/i.test(`${error.name} ${error.message}`)) {
      throw new Error('Sem conexão com o servidor. Verifique a internet e tente novamente.');
    }
    throw new Error(`Não foi possível entrar (${error.message}).`);
  }
  // mensagem genérica: não revela se o usuário existe
  if (error || !data.user) throw new Error(GENERIC_LOGIN_ERROR);
  const user = await fetchProfile(data.user.id);
  if (!user) throw new Error('Login feito, mas o perfil não foi carregado. Tente novamente em instantes.');
  return user;
}

export async function loginDemo(): Promise<User> {
  throw new Error('As contas de demonstração só existem no modo sem Supabase.');
}

export async function register(input: RegisterInput & { bloodType: User['bloodType'] }): Promise<User> {
  const { data, error } = await supabase().auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: {
      data: {
        name: input.name.trim(),
        cpf: input.cpf,
        birth_date: brToIso(input.birthDate),
        phone: input.phone,
        city: input.city.trim(),
        state: input.state.trim().toUpperCase(),
        blood_type: input.bloodType,
      },
    },
  });
  if (error) {
    if (/already registered/i.test(error.message)) throw new Error('Este e-mail já está cadastrado.');
    if (/database error/i.test(error.message)) throw new Error('E-mail ou CPF já cadastrado.');
    throw new Error('Não foi possível concluir o cadastro. Confira os dados e tente novamente.');
  }
  if (!data.session || !data.user) throw new Error('Cadastro criado. Confirme o e-mail enviado para você e depois entre no app.');
  const user = await fetchProfile(data.user.id);
  if (!user) throw new Error('O cadastro foi criado, mas o perfil não foi encontrado. Tente entrar novamente.');
  return user;
}

export async function logout(): Promise<void> {
  await AsyncStorage.removeItem(PROFILE_CACHE).catch(() => undefined);
  await supabase().auth.signOut();
}

export async function updateProfile(userId: string, patch: Partial<User>): Promise<User> {
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.phone !== undefined) row.phone = patch.phone;
  if (patch.city !== undefined) row.city = patch.city;
  if (patch.state !== undefined) row.state = patch.state;
  if (patch.bloodType !== undefined) row.blood_type = patch.bloodType;
  if (patch.notificationPrefs !== undefined) row.notification_prefs = patch.notificationPrefs;
  const { data, error } = await supabase().from('profiles').update(row).eq('id', userId).select('*').single();
  if (error || !data) throw new Error('Não foi possível salvar o perfil.');
  return profileToUser(data as ProfileRow);
}

export async function changePassword(_userId: string, current: string, next: string): Promise<void> {
  const { data: sess } = await supabase().auth.getSession();
  const email = sess.session?.user.email;
  if (!email) throw new Error('Sessão expirada. Entre novamente.');
  const check = await supabase().auth.signInWithPassword({ email, password: current });
  if (check.error) throw new Error('Senha atual incorreta.');
  if (next.length < 8 || !/\d/.test(next) || !/[A-Za-z]/.test(next)) {
    throw new Error('A nova senha deve ter 8+ caracteres, com letras e números.');
  }
  const { error } = await supabase().auth.updateUser({ password: next });
  if (error) throw new Error('Não foi possível alterar a senha.');
}

/** Envia o e-mail de redefinição de senha (briefing 5.1). */
export async function requestPasswordReset(email: string): Promise<void> {
  await supabase().auth.resetPasswordForEmail(email.trim());
}
