import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants, { ExecutionEnvironment } from 'expo-constants';

/**
 * Estrutura preparada para notificações (Expo Notifications).
 * Privacidade: o canal Android usa visibilidade PRIVATE na tela de bloqueio e os textos
 * enviados NÃO devem conter dados de saúde ou resultados de exames.
 */
export async function setupNotifications(): Promise<void> {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Gota de Vida',
        importance: Notifications.AndroidImportance.DEFAULT,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
        lightColor: '#C62828',
      });
    }
  } catch {
    // ambientes sem suporte (ex.: Expo Go em alguns recursos) não devem quebrar o app
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    const asked = await Notifications.requestPermissionsAsync();
    return asked.granted;
  } catch {
    return false;
  }
}

/**
 * Token de push do aparelho (serviço de push do Expo, que usa o Firebase/FCM no Android).
 * Devolve null quando não é possível: Expo Go, sem permissão, sem projectId do EAS ou emulador.
 */
export async function getPushToken(): Promise<string | null> {
  try {
    if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return null; // o Expo Go não recebe push remoto
    if (!(await requestNotificationPermission())) return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return null;
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch {
    return null;
  }
}

const reminderId = (appointmentId: string) => `appt-${appointmentId}`;

/** Cancela o lembrete local de um agendamento (se existir). */
export async function cancelAppointmentReminder(appointmentId: string): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(reminderId(appointmentId));
  } catch {
    // sem lembrete ou ambiente sem suporte: nada a cancelar
  }
}

/**
 * Cancela os lembretes de agendamentos que já não estão ativos. Cobre o caso em que o hemocentro cancelou
 * o agendamento: o lembrete mora no aparelho do doador e só ele consegue apagá-lo.
 */
export async function syncAppointmentReminders(appointments: { id: string; status: string }[]): Promise<void> {
  await Promise.all(
    appointments.filter((a) => a.status !== 'Solicitado' && a.status !== 'Confirmado').map((a) => cancelAppointmentReminder(a.id)),
  );
}

/** Lembrete local genérico (sem informações médicas). O identificador permite cancelá-lo depois. */
export async function scheduleAppointmentReminder(appointmentId: string, dateIso: string, time: string): Promise<boolean> {
  try {
    const ok = await requestNotificationPermission();
    if (!ok) return false;
    const [y, m, d] = dateIso.split('-').map(Number);
    const [hh, mm] = time.split(':').map(Number);
    const when = new Date(y, m - 1, d, hh, mm);
    when.setHours(when.getHours() - 2);
    if (when.getTime() <= Date.now()) return false;
    await Notifications.scheduleNotificationAsync({
      identifier: reminderId(appointmentId),
      content: { title: 'Lembrete Gota de Vida', body: 'Você tem um compromisso hoje. Abra o app para ver os detalhes.' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
    });
    return true;
  } catch {
    return false;
  }
}
