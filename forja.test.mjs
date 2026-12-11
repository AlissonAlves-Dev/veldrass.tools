import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = (file) => readFileSync(new URL('./public/' + file, import.meta.url), 'utf8');
const f = runInNewContext(
  ['forja/data.js', 'forja/forja-core.js'].map(read).join('\n') +
  ';({ FORJA, forjaLimite, forjaAcumulado, forjaEficiencia, forjaCusto, forjaMetodo, forjaPlano, forjaLibera, forjaEscolher, forjaHoras });'
);

test('XP por nível: confere com a fórmula do jogo (139 × 1,09887^(nível−1))', () => {
  assert.equal(f.forjaLimite(1), 139);
  assert.equal(f.forjaLimite(10), 325);
  assert.equal(f.forjaLimite(70), 92963);
  assert.equal(f.forjaAcumulado(10), 1880);
  assert.equal(f.forjaAcumulado(50), 141261);
});

test('eficiência: 0,2% por nível até 20%, mais o bônus, no máximo 90%', () => {
  assert.equal(f.forjaEficiencia(10, 0), 2);
  assert.equal(f.forjaEficiencia(200, 0), 20);
  assert.equal(f.forjaEficiencia(100, 100), 90);
});

test('custo: o arco gasta metade das barras da espada, e as fundições entram no XP e no tempo', () => {
  const arco = f.forjaCusto(f.forjaMetodo('arco:iron'), 10, 0), espada = f.forjaCusto(f.forjaMetodo('espada:iron'), 10, 0);
  assert.equal(arco.minerios * 2, espada.minerios);
  assert.equal(arco.minerios, 10);
  assert.equal(arco.xp, 40 + 5 * 8); // peça + 5 barras de ferro
  assert.equal(espada.xp, 40 + 10 * 8);
  assert.equal(arco.mats.oak_wood, 10);
  assert.deepEqual({ ...arco.barras }, { iron_bar: 5 });
  assert.deepEqual({ ...espada.barras }, { iron_bar: 10 });
  assert.equal(arco.mats.coal, 5 + 5 * 2); // 5 da peça + 2 por barra de ferro
  assert.ok(arco.xph > espada.xph);
  assert.ok(Math.abs(arco.xpPorMinerio / espada.xpPorMinerio - 8 / 6) < 1e-9); // 33% mais XP por minério
});

test('eficiência encurta cada etapa (arredondando para cima)', () => {
  const lento = f.forjaCusto(f.forjaMetodo('barra:iron'), 10, 0), rapido = f.forjaCusto(f.forjaMetodo('barra:iron'), 10, 50);
  assert.equal(lento.s, Math.ceil(20 * 0.98));
  assert.equal(rapido.s, Math.ceil(20 * 0.48));
});

test('estratégias: recomendada usa arco/pedra; "mais rápido" usa a barra de ouro a partir do nível 10', () => {
  assert.equal(f.forjaEscolher('arco', '', 1, 0).tipo, 'pedra');
  assert.equal(f.forjaEscolher('arco', '', 60, 0).id, 'arco:darksteel');
  assert.equal(f.forjaEscolher('rapido', '', 9, 0).tipo, 'pedra');
  assert.equal(f.forjaEscolher('rapido', '', 10, 0).id, 'barra:gold');
  assert.equal(f.forjaEscolher('fixo', 'espada:iron', 10, 0).id, 'espada:iron');
  assert.equal(f.forjaEscolher('fixo', 'espada:iron', 5, 0).tipo, 'pedra'); // ainda não liberou: usa a recomendada
});

test('plano: o XP feito cobre o necessário e os totais batem com as etapas', () => {
  const p = f.forjaPlano({ nivel: 1, xpAtual: 0, alvo: 30, estrategia: 'arco' });
  const necessario = f.forjaAcumulado(30);
  assert.ok(p.xp >= necessario && p.xp < necessario + 200);
  assert.equal(p.etapas.reduce((a, e) => a + e.fabricacoes, 0), p.fabricacoes);
  assert.equal(p.etapas.reduce((a, e) => a + e.segundos, 0), p.segundos);
  assert.equal(p.etapas[0].de, 1);
  assert.equal(p.etapas.at(-1).ate, 30);
  const sem = f.forjaPlano({ nivel: 1, xpAtual: 0, alvo: 30, estrategia: 'arco', extra: 30 });
  assert.ok(sem.segundos < p.segundos);
});

test('plano: XP que já se tem no nível reduz o que falta e o nível alvo igual ao atual não faz nada', () => {
  const cheio = f.forjaPlano({ nivel: 10, xpAtual: 0, alvo: 11, estrategia: 'rapido' });
  const meio = f.forjaPlano({ nivel: 10, xpAtual: 300, alvo: 11, estrategia: 'rapido' });
  assert.ok(meio.fabricacoes < cheio.fabricacoes);
  assert.equal(f.forjaPlano({ nivel: 10, alvo: 10 }).fabricacoes, 0);
});

test('barra de ouro: 100 XP em 20 s, mas gasta 10 minérios de ouro', () => {
  const c = f.forjaCusto(f.forjaMetodo('barra:gold'), 10, 0);
  assert.equal(c.xp, 100);
  assert.equal(c.mats.gold_ore, 10);
  assert.ok(c.xph > 10 * f.forjaCusto(f.forjaMetodo('barra:iron'), 10, 0).xph);
});

test('o que cada nível libera', () => {
  assert.deepEqual(Array.from(f.forjaLibera(10)).sort(), ['Arco e cajado de Ferro', 'Barra de Ferro', 'Barra de Ouro', 'Espada e escudo de Ferro'].sort());
  assert.equal(f.forjaHoras(5400), '1 h 30 min');
  assert.equal(f.forjaHoras(14 * 3600 + 3590), '15 h 00 min'); // nunca "14 h 60 min"
});

test('plano: soma as barras de todas as fabricações e usa os nomes do jogo em português', () => {
  const p = f.forjaPlano({ nivel: 75, xpAtual: 0, alvo: 76, estrategia: 'fixo', fixoId: 'arco:demonsteel' });
  assert.equal(p.barras.demonsteel_bar, p.fabricacoes * 5);
  assert.equal(p.mats.demonsteel_ore, p.fabricacoes * 5 * 9);
  assert.equal(f.FORJA.itens.demonsteel_bar[0], 'Barra de Aço Demoníaco');
  assert.equal(f.FORJA.metais.darksteel, 'Aço Negro');
  assert.equal(f.FORJA.metodos.find((m) => m.id === 'arco:demonsteel').ex[1], 'Cajado Demoníaco');
});

test('sessões: a fundição das barras e as peças são sessões separadas, de até 8 h cada', () => {
  assert.equal(f.FORJA.sessaoMaxHoras, 8);
  const p = f.forjaPlano({ nivel: 75, xpAtual: 0, alvo: 76, estrategia: 'fixo', fixoId: 'arco:demonsteel' });
  const e = p.etapas[0];
  assert.equal(e.segPeca + e.segBarras, p.segundos);
  assert.equal(p.sessoes, Math.ceil(e.segPeca / 28800) + Math.ceil(e.segBarras / 28800));
  assert.ok(p.sessoes >= Math.ceil(p.segundos / 28800));
});

test('roteiro: cada faixa separa XP, tempo e quantidade das barras e da peça', () => {
  const p = f.forjaPlano({ nivel: 75, xpAtual: 0, alvo: 80, estrategia: 'arco' });
  const e = p.etapas[0];
  assert.equal(e.xpPeca + e.xpBarras, e.xp);
  assert.equal(e.nBarras, e.fabricacoes * 5);
  assert.equal(e.barraItem, 'demonsteel_bar');
  assert.equal(e.xpPeca, e.fabricacoes * 210);
  assert.ok(e.xpBarras > e.xpPeca);
  const ouro = f.forjaPlano({ nivel: 10, xpAtual: 0, alvo: 12, estrategia: 'rapido' }).etapas[0];
  assert.equal(ouro.metodo.tipo, 'barra');
});
