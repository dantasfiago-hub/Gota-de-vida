import { toIso, todayIso } from '@/utils/format';

/** Horários de coleta oferecidos (simulado). */
export const SLOTS = ['07:30', '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '13:00', '13:30', '14:00', '14:30', '15:00'];

const DAY_KEYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const BUSINESS = [1, 2, 3, 4, 5];

/**
 * Dias da semana (0 = domingo) em que a unidade atende, lidos do texto de horário.
 * Entende "Seg a sex, 07h às 17h", "Seg a qui, ..." e "Ter e qui, ...". Se não entender, usa seg a sex.
 */
function stripAccents(t: string): string {
  const map: Record<string, string> = { á: 'a', à: 'a', â: 'a', ã: 'a', é: 'e', ê: 'e', í: 'i', ó: 'o', ô: 'o', õ: 'o', ú: 'u', ç: 'c' };
  return t.replace(/[áàâãéêíóôõúç]/g, (c) => map[c]);
}

export function openWeekdays(hours: string): number[] {
  const head = stripAccents(hours.toLowerCase().split(',')[0]);
  const keys = DAY_KEYS.map(stripAccents);
  const range = head.match(/\b(dom|seg|ter|qua|qui|sex|sab)\w*\s+a\s+(dom|seg|ter|qua|qui|sex|sab)/);
  if (range) {
    const from = keys.indexOf(range[1]);
    const to = keys.indexOf(range[2]);
    const out: number[] = [];
    for (let d = from; ; d = (d + 1) % 7) { out.push(d); if (d === to) break; }
    return out;
  }
  const list = head.match(/\b(dom|seg|ter|qua|qui|sex|sab)\w*\s+e\s+(dom|seg|ter|qua|qui|sex|sab)/);
  if (list) return [keys.indexOf(list[1]), keys.indexOf(list[2])];
  return BUSINESS;
}

/** A unidade atende na data (AAAA-MM-DD)? */
export function isOpenOn(iso: string, hours: string): boolean {
  const [y, m, d] = iso.split('-').map(Number);
  return openWeekdays(hours).includes(new Date(y, m - 1, d).getDay());
}

/** Horários que ainda não passaram. Para datas futuras, todos; para hoje, só os que faltam mais de 1 hora. */
export function slotsFor(iso: string, now: Date = new Date()): string[] {
  if (iso !== todayIso()) return SLOTS;
  const limit = now.getHours() * 60 + now.getMinutes() + 60;
  return SLOTS.filter((s) => {
    const [h, mi] = s.split(':').map(Number);
    return h * 60 + mi >= limit;
  });
}

/** Próximo dia de atendimento da unidade a partir de amanhã, no formato AAAA-MM-DD. */
export function nextOpenDay(hours: string): string {
  const open = openWeekdays(hours);
  const d = new Date();
  for (let i = 0; i < 8; i++) {
    d.setDate(d.getDate() + 1);
    if (open.includes(d.getDay())) break;
  }
  return toIso(d);
}

/** Próximo dia útil a partir de amanhã, no formato AAAA-MM-DD. */
export function nextBusinessDay(): string {
  const d = new Date();
  do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6);
  return toIso(d);
}
