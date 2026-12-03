# Notificações push remotas (Firebase / FCM via Expo)

O app já registra o token do aparelho quando o Supabase está ligado. Falta configurar o envio.
Fluxo: o funcionário cria uma campanha ou envia um comunicado, o banco grava a notificação, um
Database Webhook chama a Edge Function `send-push` e o Expo entrega o push pelo Firebase (FCM).

O Expo Go **não recebe** push remoto. O teste precisa ser no APK gerado pelo EAS.

## 1. Banco
No SQL Editor, execute `supabase/push.sql` (cria a tabela `push_tokens`).

## 2. Firebase (Android)
1. Em https://console.firebase.google.com, crie um projeto.
2. Adicione um app **Android** com o nome de pacote `br.ufrn.gotadevida`.
3. Baixe o `google-services.json` e coloque na raiz do projeto.
4. No `app.json`, dentro de `"android"`, acrescente: `"googleServicesFile": "./google-services.json"`.
5. No Firebase: Configurações do projeto > Contas de serviço > **Gerar nova chave privada** (arquivo JSON).
6. No terminal: `eas credentials` > Android > escolha o perfil `preview` > **Google Service Account Key for Push Notifications (FCM V1)** e envie o JSON do passo 5.

## 3. EAS
1. `npx eas init` (grava o `projectId` no `app.json`; o app precisa dele para obter o token de push).
2. **Cadastre as variáveis do build.** O `.env` e o `google-services.json` não vão para o EAS (estão no `.gitignore`).
   Sem as variáveis abaixo, o APK abre no modo demonstração (dados locais) e nunca registra o token de push.
   O perfil `preview` usa o ambiente `preview` (ver `eas.json`):
   ```
   npx eas env:create --environment preview --name EXPO_PUBLIC_SUPABASE_URL --value https://SEU-PROJETO.supabase.co --visibility plaintext
   npx eas env:create --environment preview --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value SUA-CHAVE-ANON --visibility plaintext
   npx eas env:create --environment preview --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility secret
   ```
   (O `app.config.js` lê `GOOGLE_SERVICES_JSON`. A chave anon é pública por desenho; a segurança está nas regras RLS.)
   Para conferir: `npx eas env:list --environment preview`.
3. Gere o APK de novo: `npx eas build -p android --profile preview`.

## 4. Edge Function
Com a CLI do Supabase (`npm install -g supabase` ou `npx supabase`):

```
npx supabase login
npx supabase link --project-ref SEU-PROJECT-REF
npx supabase secrets set WEBHOOK_SECRET=uma-senha-longa-e-aleatoria
npx supabase functions deploy send-push --no-verify-jwt
```

## 5. Webhook
No painel: Database > Webhooks > **Create a new hook**.
- Tabela: `notifications`, evento: **Insert**
- Tipo: **Supabase Edge Functions**, função `send-push`
- Em HTTP Headers, adicione `x-webhook-secret` com o mesmo valor do `WEBHOOK_SECRET`.

## Como testar
1. Instale o APK em um celular e entre como doador (aceite a permissão de notificações).
2. Em **Table Editor > push_tokens**, confira que apareceu uma linha com o token.
3. Entre como funcionário (outro aparelho ou o navegador) e envie um comunicado no painel.
4. O celular do doador deve receber o aviso, mesmo com o app fechado.

Se nada chegar, veja **Edge Functions > send-push > Logs** e a aba Logs do webhook.
