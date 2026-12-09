// Cloudflare Worker: guarda quem quer aviso e, a cada minuto, envia o que venceu.
// Passo a passo de instalação em push/README.md.
import { sendPush, publicKeyFromJwk } from "./webpush.js";

const MINUTE = 60000;
const CYCLE = 490 * MINUTE;
const ENTRY = 10 * MINUTE;
const LEADS = [30, 15, 10, 5, 1, 0];
// O plano gratuito permite 50 chamadas externas por execução; o que sobrar vai no minuto seguinte.
const MAX_SENDS = 40;
const MAX_SUBSCRIPTIONS = 5000;
// Só aceitamos endereços dos serviços de notificação dos navegadores.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

// Os horários vêm do mesmo bosses.js do site, para só haver um lugar a corrigir.
export function parseBosses(source) {
  const pattern = /id:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*level:\s*\d+,\s*location:\s*"([^"]+)",\s*anchor:\s*"([^"]+)"/g;
  return [...source.matchAll(pattern)].map(([, id, name, location, anchor]) => ({ id, name, location, anchorMs: Date.parse(anchor) }));
}

// Mesma regra do site (public/alerts.js): um aviso por boss, com as antecedências já vencidas.
export function dueMessages(sub, bosses, nowMs, fired) {
  const out = [];
  for (const boss of bosses) {
    if (!sub.bosses.includes(boss.id)) continue;
    const elapsed = (((nowMs - boss.anchorMs) % CYCLE) + CYCLE) % CYCLE;
    for (const opensAt of [nowMs - elapsed, nowMs - elapsed + CYCLE]) {
      const keys = sub.leads
        .filter((lead) => nowMs >= opensAt - lead * MINUTE && nowMs < opensAt + (lead === 0 ? ENTRY : 0))
        .map((lead) => boss.id + ":" + opensAt + ":" + lead);
      if (!keys.some((key) => !fired.has(key))) continue;
      const minutes = Math.ceil((opensAt - nowMs) / MINUTE);
      const body = minutes > 0
        ? `${boss.name} abre a entrada em ${minutes} min (${boss.location}).`
        : `${boss.name} está com a entrada aberta (${boss.location}).`;
      out.push({ keys, ttl: (opensAt + ENTRY - nowMs) / 1000, message: { title: "Boss Watch", body, tag: "boss-" + boss.id } });
    }
  }
  return out;
}

export function validSubscription(data) {
  try {
    const url = new URL(data.endpoint);
    return url.protocol === "https:" && data.endpoint.length < 1000 && PUSH_HOSTS.some((host) => host.test(url.hostname))
      && /^[A-Za-z0-9_-]{80,100}$/.test(data.p256dh) && /^[A-Za-z0-9_-]{16,32}$/.test(data.auth);
  } catch {
    return false;
  }
}

const list = (value, allowed) => (Array.isArray(value) ? allowed.filter((item) => value.includes(item)) : []);

async function loadBosses(env) {
  const response = await fetch(env.SITE_ORIGIN + "/bosses.js", { cf: { cacheTtl: 300 } });
  if (!response.ok) throw new Error("bosses.js indisponível: " + response.status);
  return parseBosses(await response.text());
}

export async function runSchedule(env, nowMs, bosses, fetcher = fetch) {
  const jwk = JSON.parse(env.VAPID_PRIVATE_KEY);
  const { results } = await env.DB.prepare("SELECT * FROM subscriptions").all();
  let sends = 0;
  for (const row of results) {
    if (sends >= MAX_SENDS) break;
    const sub = { ...row, bosses: JSON.parse(row.bosses), leads: JSON.parse(row.leads) };
    const fired = new Set(JSON.parse(row.fired));
    const due = dueMessages(sub, bosses, nowMs, fired);
    if (!due.length) continue;
    let gone = false;
    for (const item of due) {
      if (sends >= MAX_SENDS || gone) break;
      sends += 1;
      try {
        const status = await sendPush(sub, item.message, { jwk, subject: env.SITE_ORIGIN, ttl: item.ttl, nowMs, fetcher });
        // 404/410: o navegador cancelou a inscrição.
        if (status === 404 || status === 410) gone = true;
        else if (status < 300) item.keys.forEach((key) => fired.add(key));
      } catch (error) {
        console.error("Falha ao enviar:", error);
      }
    }
    if (gone) await env.DB.prepare("DELETE FROM subscriptions WHERE endpoint = ?").bind(row.endpoint).run();
    else await env.DB.prepare("UPDATE subscriptions SET fired = ? WHERE endpoint = ?").bind(JSON.stringify([...fired].slice(-60)), row.endpoint).run();
  }
  return sends;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = origin === env.SITE_ORIGIN || origin === "http://localhost:3000";
    const headers = {
      "Access-Control-Allow-Origin": allowed ? origin : env.SITE_ORIGIN,
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "GET, POST",
      "Content-Type": "application/json"
    };
    const reply = (status, data) => new Response(JSON.stringify(data), { status, headers });
    const { pathname } = new URL(request.url);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method === "GET" && pathname === "/key") return reply(200, { key: publicKeyFromJwk(JSON.parse(env.VAPID_PRIVATE_KEY)) });
    if (request.method !== "POST" || !allowed) return reply(403, { error: "não permitido" });

    let data;
    try {
      const text = await request.text();
      if (text.length > 4000) return reply(413, { error: "grande demais" });
      data = JSON.parse(text);
    } catch {
      return reply(400, { error: "pedido inválido" });
    }

    if (pathname === "/unsubscribe") {
      await env.DB.prepare("DELETE FROM subscriptions WHERE endpoint = ?").bind(String(data.endpoint)).run();
      return reply(200, { ok: true });
    }
    if (pathname !== "/subscribe" || !validSubscription(data)) return reply(400, { error: "inscrição inválida" });

    const existing = await env.DB.prepare("SELECT endpoint FROM subscriptions WHERE endpoint = ?").bind(data.endpoint).first();
    if (!existing) {
      const { total } = await env.DB.prepare("SELECT COUNT(*) AS total FROM subscriptions").first();
      if (total >= MAX_SUBSCRIPTIONS) return reply(503, { error: "limite de inscrições atingido" });
    }
    const bosses = list(data.bosses, ["darius", "gorak", "varkhan", "morvanna", "azrakar"]);
    await env.DB.prepare(
      "INSERT INTO subscriptions (endpoint, p256dh, auth, bosses, leads, fired) VALUES (?, ?, ?, ?, ?, '[]') " +
      "ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, bosses = excluded.bosses, leads = excluded.leads"
    ).bind(data.endpoint, data.p256dh, data.auth, JSON.stringify(bosses), JSON.stringify(list(data.leads, LEADS))).run();
    return reply(200, { ok: true });
  },

  async scheduled(event, env, context) {
    context.waitUntil(loadBosses(env).then((bosses) => runSchedule(env, Date.now(), bosses)));
  }
};
