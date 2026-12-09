import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./public/alerts.js', import.meta.url), 'utf8');
const { dueAlerts, alertText } = runInNewContext(source.slice(0, source.indexOf('// ---------- tela')) + ';({ dueAlerts, alertText });');

const MIN = 60000;
const opensAt = 1000 * 490 * MIN;
const boss = { id: 'gorak', name: 'Gorak', location: 'Ironhaven' };
const prefs = { on: true, bosses: ['gorak'], leads: [15, 5, 0] };
// nextSpawn como o getBossState devolve: a próxima abertura depois de agora.
const states = (nowMs) => [{ boss, state: { nextSpawn: nowMs < opensAt ? opensAt : opensAt + 490 * MIN } }];

test('alertas: cada antecedência avisa uma vez, inclusive na abertura', () => {
  const fired = new Set(), sent = [];
  for (let now = opensAt - 40 * MIN; now < opensAt + 30 * MIN; now += 1000) {
    for (const item of dueAlerts(prefs, states(now), now, fired)) {
      item.keys.forEach((key) => fired.add(key));
      sent.push(alertText(item, now));
    }
  }
  assert.equal(sent.length, 3);
  assert.match(sent[0], /em 15 min/);
  assert.match(sent[1], /em 5 min/);
  assert.match(sent[2], /entrada aberta/);
});

test('alertas: quem abre a página em cima da hora recebe um aviso só, com o tempo real', () => {
  const now = opensAt - 3 * MIN;
  const due = dueAlerts(prefs, states(now), now, new Set());
  assert.equal(due.length, 1);
  assert.equal(due[0].keys.length, 2); // 15 e 5 já passaram
  assert.match(alertText(due[0], now), /em 3 min/);
});

test('alertas: desligado, boss não escolhido ou entrada já fechada não avisam', () => {
  const now = opensAt - MIN;
  assert.equal(dueAlerts({ ...prefs, on: false }, states(now), now, new Set()).length, 0);
  assert.equal(dueAlerts({ ...prefs, bosses: [] }, states(now), now, new Set()).length, 0);
  assert.equal(dueAlerts(prefs, states(opensAt + 11 * MIN), opensAt + 11 * MIN, new Set()).length, 0);
});
