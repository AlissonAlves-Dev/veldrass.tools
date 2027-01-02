import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createECDH, createDecipheriv, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { encryptPayload, vapidHeader, publicKeyFromJwk } from './push/webpush.js';
import worker, { parseBosses, runSchedule, validSubscription } from './push/worker.js';
import { carregar } from './ferramentas/modulos.mjs';

const b64 = (buffer) => Buffer.from(buffer).toString('base64url');
const client = createECDH('prime256v1');
client.generateKeys();
const auth = randomBytes(16);
const newKey = async () => crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])).privateKey);
const bosses = parseBosses(readFileSync(new URL('./public/bosses.js', import.meta.url), 'utf8'));
const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';

// O worker lê o bosses.js como texto; o site importa o módulo. Os dois têm de ver a mesma coisa.
test('push: o worker lê do bosses.js os mesmos bosses que o site importa', async () => {
  const { bosses: doSite } = await carregar(['bosses.js'], { nomes: 'bosses' });
  const campos = doSite.map(({ id, name, location, anchorMs }) => ({ id, name, location, anchorMs }));
  assert.deepEqual(bosses, JSON.parse(JSON.stringify(campos)));
  assert.equal(bosses.length, 5);
});

// Decifra com node:crypto, do jeito que o navegador faz (RFC 8291).
function decrypt(body) {
  const data = Buffer.from(body), salt = data.subarray(0, 16), idLength = data[20];
  const serverPublic = data.subarray(21, 21 + idLength), sealed = data.subarray(21 + idLength);
  const ikm = Buffer.from(hkdfSync('sha256', client.computeSecret(serverPublic), auth,
    Buffer.concat([Buffer.from('WebPush: info\0'), client.getPublicKey(), serverPublic]), 32));
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(sealed.subarray(-16));
  const plain = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
  assert.equal(plain.at(-1), 2);
  return plain.subarray(0, -1).toString();
}

// Banco de mentira, só com o que o worker usa.
function fakeDb(rows) {
  const run = (sql, args) => {
    const at = () => rows.findIndex((row) => row.endpoint === args.at(-1));
    if (sql.startsWith('DELETE')) { if (at() >= 0) rows.splice(at(), 1); }
    else if (sql.startsWith('UPDATE')) rows[at()].fired = args[0];
    else if (sql.startsWith('INSERT')) {
      const [e, p256dh, a, b, leads] = args;
      rows.push({ endpoint: e, p256dh, auth: a, bosses: b, leads, fired: '[]' });
    }
  };
  const prepare = (sql, args = []) => ({
    bind: (...values) => prepare(sql, values),
    all: async () => ({ results: rows.map((row) => ({ ...row })) }),
    first: async () => (sql.includes('COUNT') ? { total: rows.length } : rows.find((row) => row.endpoint === args[0]) || null),
    run: async () => run(sql, args)
  });
  return { prepare };
}

test('push: o navegador consegue decifrar o aviso', async () => {
  const body = await encryptPayload('olá, boss', b64(client.getPublicKey()), b64(auth));
  assert.equal(decrypt(body), 'olá, boss');
});

test('push: assinatura VAPID válida e para o servidor certo', async () => {
  const jwk = await newKey();
  const header = await vapidHeader(endpoint, jwk, 'https://exemplo.test', 0);
  const [, head, claims, signature, key] = header.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
  assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).aud, 'https://fcm.googleapis.com');
  const publicKey = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, format: 'jwk' });
  assert.ok(verify('sha256', Buffer.from(head + '.' + claims), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
  assert.equal(key, publicKeyFromJwk(jwk));
});

test('push: lê os 5 bosses do site e envia cada aviso uma vez', async () => {
  assert.equal(bosses.length, 5);
  const rows = [{ endpoint, p256dh: b64(client.getPublicKey()), auth: b64(auth), bosses: '["darius"]', leads: '[5,0]', fired: '[]' }];
  const env = { DB: fakeDb(rows), VAPID_PRIVATE_KEY: JSON.stringify(await newKey()), SITE_ORIGIN: 'https://exemplo.test' };
  const sent = [];
  const fetcher = async (url, options) => { sent.push(JSON.parse(decrypt(options.body)).body); return { status: 201 }; };
  const opens = bosses[0].anchorMs + 3 * 490 * 60000;
  for (let now = opens - 20 * 60000; now < opens + 20 * 60000; now += 60000) await runSchedule(env, now, bosses, fetcher);
  assert.equal(sent.length, 2);
  assert.match(sent[0], /em 5 min/);
  assert.match(sent[1], /entrada aberta/);
  await runSchedule(env, opens + 485 * 60000, bosses, async () => ({ status: 410 }));
  assert.equal(rows.length, 0); // inscrição cancelada no navegador é apagada
});

test('push: só aceita inscrição de serviço de notificação e vinda do site', async () => {
  const sub = { endpoint, p256dh: b64(client.getPublicKey()), auth: b64(auth) };
  assert.ok(validSubscription(sub));
  assert.ok(!validSubscription({ ...sub, endpoint: 'https://exemplo.test/roubo' }));
  assert.ok(!validSubscription({ ...sub, endpoint: 'http://fcm.googleapis.com/x' }));
  const rows = [], env = { DB: fakeDb(rows), SITE_ORIGIN: 'https://veldrass-tools.vercel.app' };
  const post = (origin) => worker.fetch(new Request('https://w.test/subscribe', {
    method: 'POST', headers: { Origin: origin }, body: JSON.stringify({ ...sub, bosses: ['gorak', 'x'], leads: [5, 99] })
  }), env);
  assert.equal((await post('https://outro.test')).status, 403);
  assert.equal((await post(env.SITE_ORIGIN)).status, 200);
  assert.deepEqual([rows[0].bosses, rows[0].leads], ['["gorak"]', '[5]']);
});
