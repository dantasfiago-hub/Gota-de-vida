import type { Appointment, AppNotification, BloodNeeds, BloodType, Campaign, Donation, Exam, Hemocenter, NeedLevel, NeedsByHemocenter } from '@/types';
import { BLOOD_TYPES } from '@/types';
import { todayIso } from '@/utils/format';
import { applyExpiry } from '@/utils/campaign';
import { supabase } from './supabase';
import { listUsers } from './authService.supabase';

/* eslint-disable @typescript-eslint/no-explicit-any */

function check<T>(res: { data: T | null; error: { message: string } | null }, message: string): T {
  if (res.error || res.data === null) throw new Error(message);
  return res.data;
}

// ---------- Mapeamento linha do banco -> tipos do app ----------
const toHemocenter = (r: any): Hemocenter => ({
  id: r.id, name: r.name, address: r.address ?? '', city: r.city, phone: r.phone ?? '', hours: r.hours ?? '', email: r.email ?? '', lat: r.lat ?? NaN, lng: r.lng ?? NaN,
});
const toCampaign = (r: any): Campaign => applyExpiry({
  id: r.id,
  title: r.title,
  hemocenterId: r.hemocenter_id,
  city: r.city,
  location: r.location,
  date: r.date,
  endDate: r.end_date ?? undefined,
  time: r.time,
  description: r.description,
  status: r.status,
  goal: r.goal,
  interested: (r.campaign_interests ?? []).map((i: any) => i.user_id),
  group: r.group_name ?? undefined,
  baseParticipants: r.base_participants ?? 0,
});
const toAppointment = (r: any): Appointment => ({
  id: r.id, userId: r.user_id, userName: r.user_name, hemocenterId: r.hemocenter_id, campaignId: r.campaign_id ?? undefined,
  date: r.date, time: r.time, status: r.status, createdAt: r.created_at,
});
const toDonation = (r: any): Donation => ({
  id: r.id, userId: r.user_id, date: r.date, hemocenterId: r.hemocenter_id, type: r.type, status: r.status,
});
const toExam = (r: any): Exam => ({
  id: r.id, userId: r.user_id, userName: r.user_name, recordCode: r.record_code, donationId: r.donation_id, doneAt: r.done_at,
  validated: r.validated, released: r.released, releasedAt: r.released_at ?? undefined, processed: r.processed,
});
const toNotification = (r: any): AppNotification => ({
  id: r.id, userId: r.user_id, kind: r.kind, title: r.title, body: r.body, createdAt: r.created_at, read: r.read,
});

// ---------- Hemocentros ----------
export async function listHemocenters(): Promise<Hemocenter[]> {
  const res = await supabase().from('hemocenters').select('*').order('name');
  return check(res, 'Não foi possível carregar os hemocentros.').map(toHemocenter);
}
export async function getHemocenter(id: string): Promise<Hemocenter | undefined> {
  const { data } = await supabase().from('hemocenters').select('*').eq('id', id).maybeSingle();
  return data ? toHemocenter(data) : undefined;
}

// ---------- Campanhas ----------
const CAMPAIGN_SELECT = '*, campaign_interests(user_id)';
export async function listCampaigns(): Promise<Campaign[]> {
  const res = await supabase().from('campaigns').select(CAMPAIGN_SELECT).order('created_at', { ascending: false });
  return check(res, 'Não foi possível carregar as campanhas.').map(toCampaign);
}
export async function getCampaign(id: string): Promise<Campaign | undefined> {
  const { data } = await supabase().from('campaigns').select(CAMPAIGN_SELECT).eq('id', id).maybeSingle();
  return data ? toCampaign(data) : undefined;
}
export async function saveCampaign(input: Omit<Campaign, 'id' | 'interested' | 'baseParticipants'> & { id?: string }): Promise<Campaign> {
  const row = {
    title: input.title,
    hemocenter_id: input.hemocenterId,
    city: input.city,
    location: input.location,
    date: input.date,
    end_date: input.endDate ?? null,
    time: input.time,
    description: input.description,
    status: input.status,
    goal: input.goal,
    group_name: input.group ?? null,
  };
  if (input.id) {
    const res = await supabase().from('campaigns').update(row).eq('id', input.id).select(CAMPAIGN_SELECT).single();
    return toCampaign(check(res, 'Não foi possível salvar a campanha.'));
  }
  const res = await supabase().from('campaigns').insert(row).select(CAMPAIGN_SELECT).single();
  const created = toCampaign(check(res, 'Não foi possível criar a campanha.'));
  if (created.status !== 'Encerrada') {
    // o aviso é secundário: se falhar, a campanha já criada não pode aparecer como erro (senão o retry duplica)
    await notifyNewCampaign(created).catch(() => undefined);
  }
  return created;
}
export async function deleteCampaign(id: string): Promise<void> {
  const { error } = await supabase().from('campaigns').delete().eq('id', id);
  if (error) throw new Error('Não foi possível excluir a campanha.');
}
export async function toggleInterest(campaignId: string, userId: string): Promise<Campaign> {
  const { data: existing } = await supabase().from('campaign_interests').select('user_id').eq('campaign_id', campaignId).eq('user_id', userId).maybeSingle();
  const op = existing
    ? await supabase().from('campaign_interests').delete().eq('campaign_id', campaignId).eq('user_id', userId)
    : await supabase().from('campaign_interests').insert({ campaign_id: campaignId, user_id: userId });
  if (op.error) throw new Error('Não foi possível atualizar seu interesse.');
  const c = await getCampaign(campaignId);
  if (!c) throw new Error('Campanha não encontrada.');
  return c;
}
export async function listInterestedNames(campaignId: string): Promise<string[]> {
  const { data } = await supabase().from('campaign_interests').select('user_id').eq('campaign_id', campaignId);
  const ids = (data ?? []).map((r: any) => r.user_id);
  if (!ids.length) return [];
  const users = await listUsers();
  return ids.map((id) => users.find((u) => u.id === id)?.name ?? 'Usuário');
}

// ---------- Agendamentos ----------
export async function listAppointments(userId?: string): Promise<Appointment[]> {
  let q = supabase().from('appointments').select('*').order('date', { ascending: false }).order('time', { ascending: false });
  if (userId) q = q.eq('user_id', userId);
  return check(await q, 'Não foi possível carregar os agendamentos.').map(toAppointment);
}
export async function createAppointment(input: Omit<Appointment, 'id' | 'status' | 'createdAt'>): Promise<Appointment> {
  const res = await supabase()
    .from('appointments')
    .insert({
      user_id: input.userId,
      user_name: input.userName,
      hemocenter_id: input.hemocenterId,
      campaign_id: input.campaignId ?? null,
      date: input.date,
      time: input.time,
      status: 'Solicitado',
    })
    .select('*')
    .single();
  if (res.error) {
    // as duas regras de conflito são índices únicos no banco
    if (/appointments_one_per_user_day/.test(res.error.message)) throw new Error('Você já possui um agendamento nesta data.');
    if (/appointments_slot_unique/.test(res.error.message)) throw new Error('Este horário acabou de ser ocupado. Escolha outro.');
    throw new Error('Não foi possível criar o agendamento.');
  }
  return toAppointment(res.data);
}
export async function updateAppointmentStatus(id: string, status: Appointment['status']): Promise<void> {
  const { data, error } = await supabase().from('appointments').update({ status }).eq('id', id).select('id');
  if (error) throw new Error('Não foi possível atualizar o agendamento.');
  if (!data || data.length === 0) throw new Error('Agendamento não encontrado ou sem permissão.');
}
export async function takenSlots(hemocenterId: string, date: string): Promise<string[]> {
  const { data } = await supabase().rpc('taken_slots', { p_hemocenter: hemocenterId, p_date: date });
  return (data ?? []) as string[];
}

// ---------- Doações ----------
export async function listDonations(userId?: string): Promise<Donation[]> {
  let q = supabase().from('donations').select('*').order('date', { ascending: false });
  if (userId) q = q.eq('user_id', userId);
  return check(await q, 'Não foi possível carregar as doações.').map(toDonation);
}
/** Conclui o agendamento, cria a doação e abre o exame, tudo de uma vez no banco (função register_donation). */
export async function registerDonation(appointmentId: string): Promise<Donation> {
  const { data, error } = await supabase().rpc('register_donation', { p_appointment: appointmentId });
  if (error || !data) throw new Error(error?.message || 'Não foi possível registrar a doação.');
  return toDonation(Array.isArray(data) ? data[0] : data);
}

// ---------- Exames ----------
export async function listExams(userId?: string): Promise<Exam[]> {
  let q = supabase().from('exams').select('*').order('done_at', { ascending: false });
  if (userId) q = q.eq('user_id', userId);
  return check(await q, 'Não foi possível carregar os exames.').map(toExam);
}
async function getExam(id: string): Promise<Exam> {
  const { data } = await supabase().from('exams').select('*').eq('id', id).maybeSingle();
  if (!data) throw new Error('Exame não encontrado.');
  return toExam(data);
}
export async function setExamRelease(id: string, released: boolean): Promise<void> {
  const e = await getExam(id);
  if (released && !e.validated) throw new Error('Valide o exame antes de liberar.');
  const { error } = await supabase().from('exams').update({ released, released_at: released ? todayIso() : null }).eq('id', id);
  if (error) throw new Error('Não foi possível atualizar o exame.');
  if (released) {
    // notificação genérica: sem dados de saúde no texto
    await addNotification({ userId: e.userId, kind: 'exame', title: 'Há uma atualização disponível', body: 'Abra o app para ver novidades.' });
  }
}
export async function setExamValidation(id: string, validated: boolean): Promise<void> {
  const patch: Record<string, unknown> = { validated };
  if (!validated) { patch.released = false; patch.released_at = null; }
  const { error } = await supabase().from('exams').update(patch).eq('id', id);
  if (error) throw new Error('Não foi possível atualizar o exame.');
}
export async function setExamProcessed(id: string): Promise<void> {
  const { error } = await supabase().from('exams').update({ processed: true }).eq('id', id);
  if (error) throw new Error('Não foi possível atualizar o exame.');
}

// ---------- Notificações ----------
export async function listNotifications(userId: string): Promise<AppNotification[]> {
  const res = await supabase().from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false });
  return check(res, 'Não foi possível carregar as notificações.').map(toNotification);
}

const PREF_BY_KIND: Partial<Record<AppNotification['kind'], 'campaigns' | 'appointments' | 'exams'>> = {
  campanha: 'campaigns',
  agendamento: 'appointments',
  exame: 'exams',
};

/** Cria o aviso, a menos que o doador tenha desligado esse tipo de notificação no perfil. */
export async function addNotification(n: Omit<AppNotification, 'id' | 'createdAt' | 'read'>): Promise<void> {
  const pref = PREF_BY_KIND[n.kind];
  if (pref) {
    const { data } = await supabase().from('profiles').select('notification_prefs').eq('id', n.userId).maybeSingle();
    if (data && (data as any).notification_prefs?.[pref] === false) return;
  }
  // o aviso é secundário: uma falha aqui não deve desfazer nem acusar erro na ação que o gerou
  await supabase().from('notifications').insert({ user_id: n.userId, kind: n.kind, title: n.title, body: n.body });
}

async function notifyNewCampaign(c: Campaign): Promise<void> {
  const donors = (await listUsers()).filter((u) => u.role === 'donor' && u.notificationPrefs.campaigns !== false);
  if (!donors.length) return;
  await supabase().from('notifications').insert(
    donors.map((d) => ({ user_id: d.id, kind: 'campanha', title: 'Nova campanha', body: `${c.title} em ${c.city}. Abra o app para ver os detalhes.` })),
  );
}

export async function markNotificationRead(id: string): Promise<void> {
  await supabase().from('notifications').update({ read: true }).eq('id', id);
}
export async function markAllRead(userId: string): Promise<void> {
  await supabase().from('notifications').update({ read: true }).eq('user_id', userId).eq('read', false);
}

// ---------- Necessidades de sangue (por hemocentro) ----------
type T = Exclude<BloodType, 'Não sei'>;
const TYPES = BLOOD_TYPES.filter((t) => t !== 'Não sei') as T[];
const allStable = (): BloodNeeds => Object.fromEntries(TYPES.map((t) => [t, 'Estável'])) as BloodNeeds;

export async function getAllNeeds(): Promise<NeedsByHemocenter> {
  const [hemos, rows] = await Promise.all([listHemocenters(), supabase().from('blood_needs').select('*')]);
  // sem este teste, uma falha de leitura apareceria como "tudo Estável", o que seria informação errada
  if (rows.error) throw new Error('Não foi possível carregar o estoque de sangue.');
  const out: NeedsByHemocenter = {};
  hemos.forEach((h) => { out[h.id] = allStable(); });
  ((rows.data ?? []) as any[]).forEach((r) => { if (out[r.hemocenter_id]) out[r.hemocenter_id][r.blood_type as T] = r.level; });
  return out;
}
export async function getNeeds(hemocenterId: string): Promise<BloodNeeds> {
  return (await getAllNeeds())[hemocenterId] ?? allStable();
}
export async function setNeed(hemocenterId: string, type: T, level: NeedLevel): Promise<BloodNeeds> {
  const { error } = await supabase().from('blood_needs').upsert({ hemocenter_id: hemocenterId, blood_type: type, level }, { onConflict: 'hemocenter_id,blood_type' });
  if (error) throw new Error('Não foi possível salvar o nível de estoque.');
  return getNeeds(hemocenterId);
}

// ---------- Comunicados ----------
export interface Announcement { id: string; title: string; body: string; createdAt: string }
export async function listAnnouncements(): Promise<Announcement[]> {
  const res = await supabase().from('announcements').select('*').order('created_at', { ascending: false });
  return check(res, 'Não foi possível carregar os comunicados.').map((r: any) => ({ id: r.id, title: r.title, body: r.body, createdAt: r.created_at }));
}
/** Envia o comunicado como notificação para todos os doadores (genérico, sem dados de saúde). */
export async function broadcastAnnouncement(title: string, body: string): Promise<number> {
  const ins = await supabase().from('announcements').insert({ title, body });
  if (ins.error) throw new Error('Não foi possível publicar o comunicado.');
  const donors = (await listUsers()).filter((u) => u.role === 'donor');
  if (donors.length) {
    const res = await supabase().from('notifications').insert(donors.map((d) => ({ user_id: d.id, kind: 'comunicado', title, body })));
    if (res.error) throw new Error('O comunicado foi salvo, mas o envio aos doadores falhou.');
  }
  return donors.length;
}

// ---------- Push remoto ----------
/** Guarda o token do aparelho. Uma Edge Function lê esta tabela e envia o push a cada notificação nova. */
export async function savePushToken(_userId: string, token: string): Promise<void> {
  // função no banco: o aparelho passa a pertencer à conta que entrou agora (ver supabase/push.sql)
  const { error } = await supabase().rpc('register_push_token', { p_token: token });
  if (error) throw new Error('Não foi possível registrar o aparelho para notificações.');
}
export async function removePushToken(token: string): Promise<void> {
  await supabase().from('push_tokens').delete().eq('token', token);
}
