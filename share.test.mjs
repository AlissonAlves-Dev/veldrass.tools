// O texto do Discord e o arquivo .ics do Boss Watch (watch/share-core.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const ler = (nome) => readFileSync(new URL('./public/' + nome, import.meta.url), 'utf8');
const nucleo = ['bosses.js', 'boss-core.js', 'watch/agenda-core.js', 'watch/share-core.js'].map(ler).join('\n;\n');
const c = runInNewContext(nucleo + ';({ bosses, agendaEvents, discordBoss, discordAgenda, agendaIcs, icsText, icsFold, ENTRY_DURATION })', { TextEncoder });

const MIN = 60000;
const HORA = Date.parse('2026-12-31T17:33:20-03:00');
const segundos = (iso) => Date.parse(iso) / 1000;
const boss = (id) => c.bosses.find((b) => b.id === id);
const evento = (id, iso) => ({ boss: boss(id), opensAt: Date.parse(iso) });
const octetos = (texto) => Buffer.byteLength(texto, 'utf8');
// Desfaz a quebra de linha, como o calendário faz ao ler.
const desdobrar = (ics) => ics.replaceAll('\r\n ', '');

test('discord: um boss leva nome completo, nível, local, a hora e o "em quanto"', () => {
  const t = segundos('2026-12-31T18:10:00-03:00');
  assert.equal(c.discordBoss(evento('morvanna', '2026-12-31T18:10:00-03:00'), HORA),
    `**Morvanna, Senhora do Lamaçal** (nível 45, Pântano Negro): entrada abre <t:${t}:t> (<t:${t}:R>) e fica aberta 10 min`);
});

test('discord: com a entrada aberta, diz desde quando e quando fecha', () => {
  const abriu = segundos('2026-12-31T18:10:00-03:00');
  assert.equal(c.discordBoss(evento('morvanna', '2026-12-31T18:10:00-03:00'), Date.parse('2026-12-31T18:10:00-03:00')),
    `**Morvanna, Senhora do Lamaçal** (nível 45, Pântano Negro): entrada aberta desde <t:${abriu}:t>, fecha <t:${abriu + 600}:R>`);
});

test('discord: a agenda inteira leva uma linha por horário, sem "Hoje" e "Amanhã", e cabe numa mensagem', () => {
  const eventos = c.agendaEvents(c.bosses, HORA);
  const linhas = c.discordAgenda(eventos).split('\n');
  const t = segundos('2026-12-31T18:10:00-03:00');
  assert.equal(linhas[0], '**Bosses de Veldrass nas próximas 24 h** (hora em que a entrada abre)');
  assert.equal(linhas[1], `<t:${t}:t> (<t:${t}:R>) **Morvanna**, nível 45`);
  assert.equal(linhas.length, 1 + eventos.length);
  assert.equal(/Hoje|Amanhã/.test(linhas.join()), false);
  // A maior agenda possível tem 15 horários; uma mensagem do Discord aceita 2000 caracteres.
  for (let minuto = 0; minuto < 490; minuto++) {
    const texto = c.discordAgenda(c.agendaEvents(c.bosses, HORA + minuto * MIN));
    assert.ok(texto.length < 2000, String(texto.length));
  }
});

test('ics: começa e termina o calendário, e toda linha acaba em CRLF', () => {
  const ics = c.agendaIcs(c.agendaEvents(c.bosses, HORA), HORA);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:'));
  assert.ok(ics.endsWith('END:VEVENT\r\nEND:VCALENDAR\r\n'));
  assert.equal(ics.replaceAll('\r\n', '').includes('\n'), false); // nenhum LF solto
  assert.equal(ics.replaceAll('\r\n', '').includes('\r'), false);
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 15);
  assert.equal(ics.match(/BEGIN:VALARM/g).length, 15);
});

test('ics: o evento vem em UTC, dura 10 min e lembra 5 min antes', () => {
  const ics = desdobrar(c.agendaIcs([evento('morvanna', '2026-12-31T18:10:00-03:00')], HORA));
  for (const linha of ['DTSTAMP:20261231T203320Z', 'DTSTART:20261231T211000Z', 'DTEND:20261231T212000Z',
    'UID:morvanna-20261231T211000Z@veldrass-tools.vercel.app', 'TRIGGER:-PT5M', 'ACTION:DISPLAY']) {
    assert.ok(ics.includes('\r\n' + linha + '\r\n'), linha);
  }
});

test('ics: vírgula no nome é escapada, e os acentos ficam como são', () => {
  const ics = desdobrar(c.agendaIcs([evento('gorak', '2026-12-31T21:58:00-03:00')], HORA));
  assert.ok(ics.includes('\r\nSUMMARY:Gorak\\, o Caçador (nível 20)\r\n'));
  assert.ok(ics.includes('10 minutos. Local: Ironhaven.\\nhttps://veldrass-tools.vercel.app/watch/'));
  assert.equal(c.icsText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
});

test('ics: nenhuma linha passa de 75 bytes, e a quebra não corta um acento', () => {
  const ics = c.agendaIcs(c.agendaEvents(c.bosses, HORA), HORA);
  for (const linha of ics.split('\r\n')) assert.ok(octetos(linha) <= 75, linha);
  // Acentos ocupam 2 bytes: sobra um byte que não pode levar meia letra.
  const longa = 'X:' + 'ç'.repeat(100);
  const dobrada = c.icsFold(longa);
  assert.equal(desdobrar(dobrada), longa);
  for (const linha of dobrada.split('\r\n')) assert.ok(octetos(linha) <= 75, String(octetos(linha)));
  assert.equal(octetos(dobrada.split('\r\n')[0]), 74);
  assert.equal(dobrada.includes('\uFFFD'), false);
});

test('ics: o identificador é o mesmo numa segunda exportação', () => {
  const uids = (agora) => c.agendaIcs(c.agendaEvents(c.bosses, agora), agora).match(/^UID:.+$/gm);
  const antes = uids(HORA);
  const depois = uids(HORA + 3 * 60 * MIN);
  assert.equal(new Set(antes).size, antes.length); // um por abertura
  const repetidos = antes.filter((uid) => depois.includes(uid));
  assert.ok(repetidos.length >= 10, String(repetidos.length));
});
