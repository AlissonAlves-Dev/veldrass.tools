import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Carrega o núcleo da calculadora, o dos pets (arena) e o das dicas de pontos, sem DOM.
const read = (file) => readFileSync(new URL('./public/' + file, import.meta.url), 'utf8');
const p = runInNewContext(
  ['calculadora/data.js', 'calculadora/calc-core.js', 'calculadora/boss.js', 'pets/pets-core.js', 'pontos/pontos-core.js'].map(read).join('\n;\n') +
  ';({ S, RULES, DATA, COST, MARK_TYPES, earned, emptyMarks, resetMarks, monsKeys, applyPet, PONTOS, pontosAvaliar, pontosEscolher, pontosOtimizar, pontosDegrau, pontosCurva, pontosMarcasPlano, pontosPvpCandidatos, pontosPvp })',
  { setTimeout },
);

const r = (atk, xpH, foods, deathsH = 0) => ({ aloc: { atk, def: 10 - atk, hp: 0, pas: 0 }, xpH, foods, deathsH });

test('escolher: o menor ataque que chega ao XP máximo, com a menor comida', () => {
  const lista = [r(0, 80, 300), r(2, 90, 320), r(4, 100, 340), r(6, 100.2, 340), r(8, 100.3, 360), r(10, 100.3, 380)];
  assert.equal(p.pontosEscolher(lista, 1000).aloc.atk, 4);
  assert.equal(p.pontosDegrau(lista), 4);
});

test('escolher: não aceita quem morre nem o que passa do estoque de comida (se houver outra)', () => {
  const lista = [r(0, 120, 100, 5), r(4, 100, 340), r(8, 100.2, 360)];
  assert.equal(p.pontosEscolher(lista, 1000).aloc.atk, 4);
  assert.equal(p.pontosEscolher(lista, 345).aloc.atk, 4);
  assert.equal(p.pontosEscolher([r(4, 100, 340), r(8, 100.2, 360)], 100).aloc.atk, 4); // nenhum cabe: segue o critério normal
});

test('curva: só as linhas em que o XP/h sobe', () => {
  const lista = [r(0, 80, 1), r(1, 80.1, 1), r(2, 90, 1), r(3, 90, 1), r(4, 100, 1)];
  assert.equal(JSON.stringify(p.pontosCurva(lista).map((x) => x.aloc.atk)), '[0,2,4]');
});

test('PvE: numa caçada dura o ataque para no degrau e o resto vai para a defesa, gastando menos comida que tudo em ataque', async () => {
  // Defesa dos itens média: a defesa dos pontos faz diferença na comida. Estoque grande para o estoque não decidir.
  p.S.level = 115; p.S.hunt = 'infernal_depths'; p.S.itemsDef = 120; p.S.petRarity = 'none'; p.S.stock = 100000; p.resetMarks(); p.applyPet();
  const res = await p.pontosOtimizar(p.emptyMarks(), { encontros: 800 });
  assert.equal(res.pontos, 46);
  assert.equal(res.lista.length, 47);
  const rec = res.recomendada;
  assert.equal(rec.aloc.atk + rec.aloc.def + rec.aloc.hp + rec.aloc.pas, 46);
  assert.ok(rec.aloc.atk < 46 && rec.aloc.def > 0);
  assert.ok(rec.foods < res.tudoAtaque.foods * 0.9);
  assert.ok(rec.xpH >= res.tudoAtaque.xpH * 0.99);
  assert.ok(rec.deathsH <= p.PONTOS.mortesMax);
});

test('Bestiário: o plano respeita o orçamento, 2 marcas por monstro e marcas únicas', () => {
  p.S.hunt = 'infernal_depths'; p.resetMarks();
  const itens = [];
  for (const m of p.monsKeys()) for (const t of p.MARK_TYPES) for (let l = 1; l <= 3; l++) itens.push({ monstro: m, tipo: t, nivel: l, custo: p.COST[l], ganhoXp: l, economia: 0, valor: l + (t === 'xp' ? 1 : 0) });
  for (const orc of [0, 50, 300, 900, 5000]) {
    const plano = p.pontosMarcasPlano(itens, orc);
    assert.ok(plano.custo <= orc);
    const usados = new Set();
    for (const m of p.monsKeys()) {
      const marcas = p.MARK_TYPES.filter((t) => plano.marcas[m][t] > 0);
      assert.ok(marcas.length <= 2);
      marcas.forEach((t) => { const k = t + plano.marcas[m][t]; assert.ok(!usados.has(k), 'marca repetida ' + k); usados.add(k); });
    }
    assert.equal(plano.itens.length, [...usados].length);
  }
  assert.equal(p.pontosMarcasPlano(itens, 0).itens.length, 0);
  // Gasta tudo o que dá: 114 pontos viram 2 marcas de 50 (100), mesmo que só uma tenha efeito medido.
  const poucas = itens.map((i) => (i.tipo === 'xp' && i.nivel === 1 && i.monstro === p.monsKeys()[0] ? i : { ...i, valor: 0, bruto: 0 }));
  const plano114 = p.pontosMarcasPlano(poucas, 114);
  assert.equal(plano114.custo, 100);
  assert.equal(plano114.itens.length, 2);
  assert.equal(p.pontosMarcasPlano(itens, 5000).itens.length, 6); // 3 monstros × 2 marcas
});

test('PvP: os candidatos somam todos os pontos, sem repetir, e a arena não usa passiva', async () => {
  for (const P of [10, 46, 47, 80]) {
    const c = p.pontosPvpCandidatos(P), vistos = new Set(c.map((x) => x.atk + '/' + x.def + '/' + x.hp));
    assert.equal(vistos.size, c.length);
    c.forEach((x) => { assert.equal(x.atk + x.def + x.hp, P); assert.equal(x.pas, 0); assert.ok(x.atk >= 0 && x.def >= 0 && x.hp >= 0); });
  }
  p.S.level = 115; p.resetMarks(); p.applyPet();
  const res = await p.pontosPvp({ encontros: 200 });
  assert.equal(res.lista.length, 15);
  assert.ok(res.lista.every((x, i, a) => i === 0 || a[i - 1].campo >= x.campo));
  assert.ok(res.melhor.campo > 0.5);
});
