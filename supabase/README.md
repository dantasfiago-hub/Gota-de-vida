# Configurando o Supabase

O app tem dois modos, escolhidos automaticamente:

- **Sem `.env`:** modo demonstração (dados fictícios no aparelho), como antes.
- **Com `.env`:** usa o Supabase para login, banco de dados e regras de acesso.

## Passo a passo

1. Crie uma conta e um projeto em https://supabase.com (plano gratuito basta). Anote a senha do banco.
2. No painel, abra **SQL Editor > New query**, cole o conteúdo de `supabase/schema.sql` e clique em **Run**.
   Isso cria as tabelas, as regras de segurança por linha (RLS), as funções e as quatro unidades fictícias.
3. Em **Authentication > Providers > Email**, desligue **Confirm email** durante o desenvolvimento.
   Com a confirmação ligada, o cadastro só termina depois que a pessoa clica no link do e-mail.
4. Em **Project Settings > API**, copie a **Project URL** e a chave **anon public**.
5. Na raiz do projeto, copie `.env.example` para `.env` e cole os dois valores.
6. Instale as dependências novas e reinicie limpando o cache:

   ```
   npm install --legacy-peer-deps
   npx expo start -c
   ```

## Criando o funcionário do hemocentro

Todo cadastro feito pelo app nasce como **doador**. O papel de funcionário só pode ser dado pelo banco:

1. Cadastre uma conta pelo app (ou em **Authentication > Users > Add user**).
2. No **SQL Editor**, promova a conta (troque o e-mail):

   ```sql
   update public.profiles
   set role = 'admin', hemocenter_id = '00000000-0000-0000-0000-000000000001'
   where email = 'funcionario@exemplo.com';
   ```

   O id acima é o do hemocentro de Natal. Os outros são `...0002` (Mossoró), `...0003` (Caicó) e `...0004` (Currais Novos).

## O que muda no modo Supabase

- As contas de demonstração e o aviso delas somem da tela de login.
- O login por CPF funciona por uma função do banco (`email_for_login`). Ela revela o e-mail ligado a um CPF, então é aceitável para o protótipo, mas deve ser trocada em um sistema real.
- "Esqueci minha senha" envia o e-mail de redefinição do Supabase. O link só vira uma tela de nova senha no app depois que o aplicativo tiver um endereço próprio configurado (deep link).
- O funcionário só enxerga e altera dados pelas regras do banco. Esconder telas no app deixa de ser a única proteção.
- A chave **anon** pode ficar no app, porque quem protege os dados são as regras RLS. Nunca coloque a chave `service_role` no app.

## O que ainda não está coberto

- Notificações push remotas (hoje há só o lembrete local de agendamento).
- Os resultados de exame ainda aparecem como situação e botão de download demonstrativo, sem arquivo real.
- Registro de acessos e auditoria (briefing 7.5) e criptografia adicional dos exames.
- Testes automatizados das regras de acesso.

## Já executou o schema.sql antes da revisão de código?

Execute também `supabase/correcoes-revisao.sql` no SQL Editor (uma vez). Ele aplica ao banco existente as correções
de segurança e de regras (funcionário por unidade, cancelamento, CPF único, fuso horário e token de push).
Em um projeto novo isso não é necessário: `schema.sql` e `push.sql` já incluem tudo.

## Erro 403 ao entrar ou ao carregar dados?
Projetos Supabase novos não liberam as tabelas do schema `public` automaticamente. O `schema.sql` atual já inclui os `GRANT` no final.
Se o seu projeto foi criado com uma versão anterior, execute `supabase/permissoes.sql` no SQL Editor (as regras de linha, RLS, continuam valendo).
