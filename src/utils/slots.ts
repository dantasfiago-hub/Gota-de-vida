import { toIso } from '@/utils/format';

/** Horários de coleta oferecidos (simulado). */
export const SLOTS = ['07:30', '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '13:00', '13:30', '14:00', '14:30', '15:00'];

/** Próximo dia útil a partir de amanhã, no formato AAAA-MM-DD. */
export function nextBusinessDay(): string {
  const d = new Date();
  do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6);
  return toIso(d);
}
