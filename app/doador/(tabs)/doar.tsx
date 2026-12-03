import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CalendarPlus, MapPin } from 'lucide-react-native';
import { Screen, EmptyState, ErrorState, Loading } from '@/components/layout/Screen';
import { Badge, Card, SectionTitle } from '@/components/cards/Card';
import { Button } from '@/components/common/Button';
import { useAsync } from '@/hooks/useAsync';
import { useAuth } from '@/contexts/AuthContext';
import * as api from '@/services/dataService';
import { colors } from '@/theme';
import { formatDate, todayIso } from '@/utils/format';
import { APPOINTMENT_DISCLAIMER, appointmentTone } from '@/utils/status';

export default function Doar() {
  const router = useRouter();
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync(async () => {
    const [appts, hemos] = await Promise.all([api.listAppointments(user!.id), api.listHemocenters()]);
    return { appts, hemos };
  }, [user?.id]);

  const upcoming = (data?.appts ?? [])
    .filter((a) => a.date >= todayIso() && (a.status === 'Confirmado' || a.status === 'Solicitado'))
    .sort((a, b) => (a.date + a.time > b.date + b.time ? 1 : -1))
    .slice(0, 3);
  const hn = (id: string) => data?.hemos.find((h) => h.id === id)?.name ?? 'Hemocentro';

  return (
    <Screen title="Doar" onRefresh={reload} refreshing={loading && !!data}>
      {loading && !data ? <Loading /> : error || !data ? <ErrorState message={error ?? 'Erro'} onRetry={reload} /> : (
        <>
          <Card>
            <Text style={styles.h}>Pronto para doar?</Text>
            <Text style={styles.p}>Escolha o hemocentro, a data e o horário. A equipe de saúde avalia sua aptidão no dia da doação.</Text>
            <View style={{ marginTop: 12 }}>
              <Button title="Agendar doação" icon={<CalendarPlus size={18} color={colors.white} />} onPress={() => router.push('/doador/agendamentos/novo')} />
            </View>
          </Card>

          <SectionTitle title="Seus próximos agendamentos" action="Ver todos" onAction={() => router.push('/doador/agendamentos')} />
          {upcoming.length === 0 ? (
            <EmptyState title="Nenhum agendamento futuro" message="Agende uma doação para vê-la aqui." />
          ) : upcoming.map((a) => (
            <Card key={a.id}>
              <View style={styles.row}>
                <Text style={styles.h}>{formatDate(a.date)} às {a.time}</Text>
                <Badge text={a.status} tone={appointmentTone(a.status)} />
              </View>
              <Text style={styles.p}>{hn(a.hemocenterId)}</Text>
            </Card>
          ))}

          <SectionTitle title="Onde doar" action="Ver todos" onAction={() => router.push('/doador/hemocentros')} />
          {data.hemos.slice(0, 2).map((h) => (
            <Card key={h.id} onPress={() => router.push('/doador/hemocentros')} accessibilityLabel={h.name}>
              <View style={styles.row}>
                <MapPin size={16} color={colors.primary} />
                <Text style={[styles.h, { flex: 1 }]}>{h.name}</Text>
              </View>
              <Text style={styles.p}>{h.city} · {h.hours}</Text>
            </Card>
          ))}

          <Text style={styles.disclaimer}>{APPOINTMENT_DISCLAIMER}</Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 16, fontWeight: '700', color: colors.text },
  p: { fontSize: 14, color: colors.textMuted, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  disclaimer: { fontSize: 12, color: colors.primaryDark, backgroundColor: colors.primarySoft, padding: 10, borderRadius: 10, marginTop: 8 },
});
