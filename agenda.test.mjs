// As contas da agenda de 24 h, com o relógio passado à mão.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const fonte = ['bosses.js', 'boss-core.js', 'watch/agenda-core.js']
  .map((nome) => readFileSync(new URL('./public/' + nome, import.meta.url), 'utf8')).join('\n;\n');
const c = runInNewContext(fonte + ';({ bosses, agendaEvents, agendaDays, agendaWhen });');

const MIN = 60000;
const HORA_MS = 60 * MIN;
const em = (iso) => Date.parse(iso + '-03:00');
const plano = (v) => JSON.parse(JSON.stringify(v));
const horario = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
const eventos = (agora, escondidos) => c.agendaEvents(c.bosses, agora, escondidos);
const resumo = (lista) => plano(lista.map((e) => `${horario.format(e.opensAt)} ${e.boss.id}`));
const titulos = (agora) => plano(c.agendaDays(eventos(agora), agora).map((dia) => [dia.title, dia.events.length]));

const ABERTURA = em('2026-12-31T18:10:00'); // Morvanna

test('agenda: 15 linhas em quase todo o ciclo, 14 no resto, sempre em ordem', () => {
  assert.equal(eventos(em('2026-12-31T17:33:20')).length, 15);
  assert.equal(eventos(em('2026-12-31T00:35:00')).length, 14);
  const tamanhos = new Set();
  for (let minuto = 0; minuto < 490; minuto++) {
    const lista = eventos(ABERTURA + minuto * MIN + 30000);
    tamanhos.add(lista.length);
    assert.ok(lista.every((e, i) => !i || e.opensAt > lista[i - 1].opensAt));
    assert.equal(new Set(lista.map((e) => e.key)).size, lista.length);
  }
  assert.deepEqual([...tamanhos].sort(), [14, 15]);
});

test('agenda: a linha fica enquanto a entrada está aberta e sai aos 10 minutos', () => {
  const primeira = (agora) => resumo(eventos(agora))[0];
  assert.equal(primeira(ABERTURA), '18:10 morvanna');
  assert.equal(primeira(ABERTURA + 10 * MIN - 1), '18:10 morvanna');
  assert.equal(primeira(ABERTURA + 10 * MIN), '19:40 darius');
});

test('agenda: entra o que começa em menos de 24 h', () => {
  const tem = (agora) => eventos(agora).some((e) => e.key === `morvanna:${ABERTURA}`);
  assert.equal(tem(ABERTURA - 24 * HORA_MS), false);
  assert.equal(tem(ABERTURA - 24 * HORA_MS + 1), true);
});

test('agenda: os níveis escondidos ficam de fora', () => {
  const agora = em('2026-12-31T17:33:20');
  assert.equal(eventos(agora, [45, 70]).some((e) => e.boss.level === 45 || e.boss.level === 70), false);
  assert.equal(eventos(agora, [45]).length, 12);
  assert.deepEqual(plano(eventos(agora, [10, 20, 30, 45, 70])), []);
});

test('agenda: separa pelo dia de Brasília e vira à meia-noite', () => {
  assert.deepEqual(titulos(em('2026-12-31T17:33:20')), [['Hoje, qui, 31 de dez', 4], ['Amanhã, sex, 1 de jan', 11]]);
  // Depois da última abertura do dia (21:58), só sobra "Amanhã".
  assert.deepEqual(titulos(em('2026-12-31T23:59:59')).map(([t]) => t), ['Amanhã, sex, 1 de jan']);
  // À meia-noite em ponto, as 24 h cabem todas no dia que começa.
  assert.deepEqual(titulos(em('2027-01-01T00:00:00')).map(([t]) => t), ['Hoje, sex, 1 de jan']);
});

test('agenda: entrada aberta antes da meia-noite aparece em "Ontem" até fechar', () => {
  // Varkhan abre em 29/12 às 23:55 e fecha em 30/12 às 00:05.
  assert.deepEqual(titulos(em('2026-12-30T00:02:00'))[0], ['Ontem, ter, 29 de dez', 1]);
  assert.match(titulos(em('2026-12-30T00:05:00'))[0][0], /^Hoje, qua, 30 de dez/);
});

test('agenda: quanto falta, arredondado para cima', () => {
  const falta = (antes) => c.agendaWhen(ABERTURA, ABERTURA - antes);
  assert.equal(falta(36 * MIN + 40000), 'em 37 min');
  assert.equal(falta(2 * HORA_MS + 7 * MIN), 'em 2 h 07');
  assert.equal(falta(HORA_MS), 'em 1 h 00');
  assert.equal(falta(1), 'em 1 min');
  assert.equal(falta(0), 'aberta, fecha em 10 min');
  assert.equal(falta(-4 * MIN - 1), 'aberta, fecha em 6 min');
});
