# Alertas de boss com o site fechado (Cloudflare Worker)

Guarda, para quem ativar, o endereço de notificação do navegador, os bosses e os momentos escolhidos.
A cada minuto envia o que venceu. Os horários são lidos de `public/bosses.js` no site publicado.

## Instalação (uma vez)

Precisa de uma conta gratuita em https://dash.cloudflare.com/sign-up. Rode tudo dentro desta pasta (`push/`).

1. `npx wrangler login` (abre o navegador para você autorizar).
2. `npx wrangler d1 create veldrass-alertas` e copie o `database_id` mostrado para o `wrangler.toml`.
3. `npx wrangler d1 execute veldrass-alertas --remote --file=schema.sql`
4. `npx wrangler deploy` e anote o endereço `https://veldrass-alertas.<sua-conta>.workers.dev`.
5. `node gerar-chave.mjs`, copie a linha mostrada e rode `npx wrangler secret put VAPID_PRIVATE_KEY`, colando quando pedir.
6. Coloque o endereço do passo 4 em `PUSH_URL`, em `public/alerts.js`, e publique o site.

Trocar a chave invalida as inscrições: cada pessoa precisa ativar de novo.

## Limites do plano gratuito

Até 40 envios por minuto; o excedente sai no minuto seguinte. Com muitas pessoas no mesmo aviso, alguns chegam atrasados.
