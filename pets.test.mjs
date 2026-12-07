import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = (file) => readFileSync(new URL('./public/' + file, import.meta.url), 'utf8');
const c = runInNewContext(
  ['calculadora/data.js', 'calculadora/calc-core.js', 'calculadora/boss.js', 'pets/pets-core.js'].map(read).join('\n') +
  ';({ S, petPve, rankStats, fusionAdvice, inheritChance, itemsToMaxStars, petArena, arenaFighter, pvpWinner, pveWinner });'
);
const pet = (keys, level = 60) => ({ rarity: 'Legendary', level, stars: 5, keys });
const forte = pet(['attack', 'defense', 'critical_chance_percent', 'attack_speed_percent', 'attack_skill']);
const fraco = { rarity: 'Uncommon', level: 1, stars: 0, keys: ['defense', 'defense_skill'] };

test('arena: pets iguais empatam', () => {
  const r = c.petArena(forte, forte, 'A');
  assert.ok(Math.abs(r.match - 0.5) < 0.03, String(r.match));
  assert.equal(c.pvpWinner(r), 0);
});

test('arena: o pet muito mais forte vence, em qualquer lado', () => {
  assert.equal(c.pvpWinner(c.petArena(forte, fraco, 'A')), 1);
  assert.equal(c.pvpWinner(c.petArena(fraco, forte, 'A')), 2);
});

test('arena: o poder soma o pet sem contar as skills dele', () => {
  const sem = c.arenaFighter({ rarity: 'none', level: 0, stars: 0, keys: [] }, 'A');
  const ataque = c.arenaFighter(pet(['attack'], 62), 'A'); // efetivo 112 → ataque +28
  assert.equal(ataque.power - sem.power, 28);
});

test('PvE: pet mais forte ganha e o pet equipado não muda', () => {
  const antes = JSON.stringify([c.S.petRarity, c.S.petLevel, c.S.petKeys, c.S.petAtk]);
  const a = c.petPve(forte, 'A'), b = c.petPve(fraco, 'A');
  assert.equal(c.pveWinner(a, b).win, 1);
  assert.equal(c.pveWinner(a, a).win, 0);
  assert.equal(JSON.stringify([c.S.petRarity, c.S.petLevel, c.S.petKeys, c.S.petAtk]), antes);
});

test('fusão: chance de herdar o status segue o sorteio do jogo', () => {
  assert.equal(c.inheritChance(['attack', 'defense'], ['attack', 'attack_skill'], 'attack_skill'), 1);
  assert.equal(c.inheritChance(['attack', 'defense'], ['attack_speed_percent', 'attack_skill'], 'attack_skill'), 0.5);
  assert.equal(c.inheritChance(['attack', 'defense'], ['attack', 'defense'], 'attack_skill'), 1 / 5);
  assert.equal(c.inheritChance(['attack'], ['defense'], 'attack_skill'), 0);
  assert.ok(Math.abs(c.itemsToMaxStars(4) - 100 / 30) < 1e-9);
});

test('fusão: pet com os melhores status é ideal e com os piores não vale', () => {
  for (const goal of ['pve', 'pvp']) {
    const rank = c.rankStats('Legendary', 60, 5, goal, 'A');
    const keys = rank.map((r) => r.k);
    assert.equal(keys.length, 7);
    assert.equal(c.fusionAdvice({ keys: keys.slice(0, 3) }, rank).grade, 'ideal');
    assert.equal(c.fusionAdvice({ keys: keys.slice(-3) }, rank).grade, 'ruim');
  }
});
