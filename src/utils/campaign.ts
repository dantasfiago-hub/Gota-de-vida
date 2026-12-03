import type { Campaign } from '@/types';
import { formatDate } from '@/utils/format';

/** "10/12/2026" ou, se houver período, "10/12/2026 a 15/12/2026". */
export function formatPeriod(c: Campaign): string {
  return c.endDate && c.endDate !== c.date ? `${formatDate(c.date)} a ${formatDate(c.endDate)}` : formatDate(c.date);
}

/** Participantes = inscritos de base (demo) + interessados reais registrados no app. */
export function participantCount(c: Campaign): number {
  return (c.baseParticipants ?? 0) + c.interested.length;
}

export function progressPct(c: Campaign): number {
  return Math.min(100, Math.round((participantCount(c) / Math.max(c.goal, 1)) * 100));
}
