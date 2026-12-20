# Barbearia App

Web app (Next.js + Supabase, tema escuro/âmbar, responsiva) com 3 níveis:

| Rota | Quem | O que faz |
|---|---|---|
| `/` | Clientes (público) | Serviços/preços, promoções, marcação passo a passo, consultar/cancelar marcações, cartão de fidelidade |
| `/barbeiro` | Barbeiros (login) | A sua agenda do dia, Concluído/Faltou, encaixes, faturação e comissão |
| `/dono` | Dono (login) | Agenda geral + bloqueios, serviços, equipa/comissões, finanças, clientes, promoções, relatórios |
| `/entrar` | Equipa | Login / criar conta |

## Configuração
1. No Supabase › **SQL Editor**, cola e executa `supabase_setup.sql` (pode ser repetido).
2. Abre `/entrar` e **cria conta**: a primeira conta torna-se o **Dono**. Para cada barbeiro, em *Painel do Dono › Equipa* clica **Convidar** e envia o link/código por WhatsApp: quem criar conta com o código fica logo ligado ao barbeiro (sem código, a conta fica pendente e o dono associa-a à mão).
3. Se o Supabase exigir confirmação de email, confirma-o (ou desativa em Authentication › Providers › Email).

A ligação ao Supabase tem fallback no código (`lib/supabase.ts`); podes sobrepor com `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` (ver `.env.example`).

## Desenvolvimento
```bash
npm install
npm run dev     # http://localhost:3000
npm run build
```

## Avisos de nova marcação (push)
O dono e o barbeiro carregam em **Ativar avisos** (barra lateral do dono / topo do barbeiro) e passam a receber uma notificação por cada marcação nova do cliente.
Para funcionar, define na Vercel a variável **`VAPID_PRIVATE_KEY`** (a chave pública já está no código) e volta a publicar. No iPhone a app tem de estar instalada no ecrã principal.
Com a agenda aberta, o aviso aparece também dentro da app (mensagem + som + vibração).

## Contas de cliente
Para marcar, o cliente tem de entrar: **email e palavra-passe** ou **Google** (o Google só funciona depois de ativado em Supabase › Authentication › Providers). As marcações, o cartão de fidelidade e o perfil ficam ligados à conta. Contas novas são "cliente" por defeito; a equipa regista-se em `/entrar` (primeira conta = dono, depois convite por código).
Em Supabase › Authentication › URL Configuration, define o *Site URL* com o endereço da app e acrescenta-o aos *Redirect URLs* (necessário para o Google e para recuperar a palavra-passe).
