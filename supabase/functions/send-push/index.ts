// Edge Function: envia um push (serviço do Expo, que usa o FCM do Firebase no Android)
// sempre que uma linha nova entra na tabela "notifications".
// Chamada por um Database Webhook (INSERT em notifications), com o cabeçalho x-webhook-secret.
//
// Privacidade: o texto enviado é o da própria notificação, que já é genérico (sem dados de saúde).
// As preferências do doador já foram respeitadas, porque a notificação só é criada se ele permitiu.
import { createClient } from 'jsr:@supabase/supabase-js@2';

Deno.serve(async (req) => {
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) {
    return new Response('unauthorized', { status: 401 });
  }

  const payload = await req.json();
  const n = payload?.record;
  if (!n?.user_id || !n?.title) return new Response('ignored');

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: tokens } = await admin.from('push_tokens').select('token').eq('user_id', n.user_id);
  if (!tokens?.length) return new Response('sem aparelhos registrados');

  const messages = tokens.map((t: { token: string }) => ({
    to: t.token,
    title: n.title,
    body: n.body,
    sound: 'default',
    channelId: 'default',
    data: { kind: n.kind },
  }));

  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(messages),
  });
  const result = await res.json().catch(() => ({}));

  // remove tokens de aparelhos que desinstalaram o app
  const dead: string[] = [];
  (result?.data ?? []).forEach((r: { status: string; details?: { error?: string } }, i: number) => {
    if (r.status === 'error' && r.details?.error === 'DeviceNotRegistered') dead.push(tokens[i].token);
  });
  if (dead.length) await admin.from('push_tokens').delete().in('token', dead);

  return new Response(JSON.stringify(result), { status: res.status, headers: { 'Content-Type': 'application/json' } });
});
