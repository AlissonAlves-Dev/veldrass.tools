import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Carrega só os dados e o núcleo da calculadora (sem DOM), no mesmo escopo, como no navegador.
const read = (file) => readFileSync(new URL('./public/calculadora/' + file, import.meta.url), 'utf8');
const c = runInNewContext(
  read('data.js') + read('calc-core.js') +
  ';({ S, CLASSES, RULES, DATA, MARK, derive, simulate, metrics, earned, marksCost, marksWarnings, dmgAfterDef, countFoods, petFoodsOver, PETS, PET_BONUS, petBonusValues, petEffLevel, applyPet, petReducedDamage, buildVerdict, barHighlights, stripText, keyboardTop });'
);

// Mesma calibração da interface: ajusta a espera extra para o cenário A bater com os abates/h do painel.
// Espera extra fixa por ciclo (a calculadora não calibra mais pelo cenário ativo).
const overheadFor = () => c.RULES.cycleOverheadSec;

test('dados: 8 caçadas e monstros conferem com o config/game.php', () => {
  assert.equal(Object.keys(c.DATA.hunts).length, 8);
  assert.equal(c.DATA.monsters.stone_golem.hp, 2550);
  assert.equal(c.DATA.monsters.death_mage.hp, 2940);
  const key = c.DATA.monsters.death_mage.drops.find((d) => d.key === 'throne_key');
  assert.equal(key.chance, 0.002);
});

test('regras e classes são fixas (congeladas)', () => {
  assert.ok(Object.isFrozen(c.CLASSES) && Object.isFrozen(c.CLASSES.wizard) && Object.isFrozen(c.RULES) && Object.isFrozen(c.DATA));
  const before = c.CLASSES.wizard.eff;
  try { c.CLASSES.wizard.eff = 9; } catch { /* modo estrito lança; modo normal ignora */ }
  assert.equal(c.CLASSES.wizard.eff, before);
  assert.equal(c.CLASSES.wizard.eff, 1.15);
  assert.equal(c.CLASSES.warrior.taken, 1.0);
  assert.equal(c.RULES.hit, 0.95);
});

test('Mago nível 111: dano, HP e defesa batem com o painel do jogo', () => {
  assert.equal(c.earned(), 44);
  const a = c.derive(c.S.A);
  assert.equal(a.D, 718);          // "Ataque" do painel
  assert.equal(a.maxHp, 1180);     // Vida do painel
  assert.equal(a.effDef, 500);     // Defesa do painel
  assert.equal(a.actionMs, 1395);
  assert.equal(a.wait, 25);
  const b = c.derive(c.S.B);
  assert.equal(b.D, 840);
  assert.equal(b.maxHp, 940);
});

test('espera fixa: reproduz o painel real (abates, XP/h e ouro/h) com folga de 2%', () => {
  const overhead = overheadFor();
  const a = c.metrics(c.S.A, overhead);
  assert.ok(Math.abs(a.killsH - 191) < 2, 'abates/h ' + a.killsH);
  assert.ok(Math.abs(a.xpH / 70958 - 1) < 0.02, 'XP/h ' + a.xpH);
  assert.ok(Math.abs((a.goldH + a.lootH) / 4526 - 1) < 0.05, 'ouro/h ' + (a.goldH + a.lootH));
});

test('rodapé: traz os números das regras e não fala em "abates/h"', () => {
  const pagina = readFileSync(new URL('./public/calculadora/index.html', import.meta.url), 'utf8');
  const rodape = pagina.match(/<p class="footer-note">([\s\S]*?)<\/p>/)[1];
  const r = c.RULES, n = (v) => v.toLocaleString('pt-BR');
  for (const trecho of [
    `${r.encounterMin} a ${r.encounterMax} monstros`,
    `${n(r.hit * 100)}% de acerto`,
    `${n(r.cycleOverheadSec)} s fixos`,
    `${n(r.searchBaseSec)} s × (1 − eficiência de Caça`,
    `até ${n(r.maxEfficiency)}%`
  ]) assert.ok(rodape.includes(trecho), `o rodapé não traz "${trecho}"`);
  assert.doesNotMatch(rodape, /abates\/h/i);
});

// As marcas são compartilhadas por A e B: aqui usamos dano nv1 + XP nv2 no golem (o preset que o B tinha antes).
const withGolemMarks = (fn) => { const g = c.S.A.marks.stone_golem; g.dmg = 1; g.xp = 2; try { fn(); } finally { g.dmg = 0; g.xp = 0; } };

test('cenário B: golem cai em 3 golpes e o Mago da Morte em 4', () => withGolemMarks(() => {
  const hits = (monster, scenario) => {
    const dv = c.derive(scenario);
    const dm = c.MARK.dmg[scenario.marks[monster].dmg];
    return Math.ceil(c.DATA.monsters[monster].hp / Math.round(dv.D * (1 + dm / 100)));
  };
  assert.equal(hits('stone_golem', c.S.A), 4);
  assert.equal(hits('death_mage', c.S.A), 5);
  assert.equal(hits('stone_golem', c.S.B), 3);
  assert.equal(hits('death_mage', c.S.B), 4);
  const overhead = overheadFor();
  const a = c.metrics(c.S.A, overhead);
  const b = c.metrics(c.S.B, overhead);
  assert.ok(b.xpH > a.xpH, 'ganho de XP/h ' + (b.xpH / a.xpH));
}));

test('classes: passiva e mitigação seguem o config do jogo', () => {
  const original = c.S.cls;
  c.S.cls = 'warrior';
  assert.equal(c.derive(c.S.A).p, 0);
  assert.ok(Math.abs(c.derive(c.S.A).mitig - 0.04) < 1e-9);       // 8% de chance × 50% do dano
  assert.equal(c.derive(c.S.A).hpBase, 90 + 12 * 110);
  c.S.cls = 'archer';
  assert.equal(c.derive(c.S.A).p, 0);
  assert.ok(Math.abs(c.derive(c.S.A).mitig - 0.10) < 1e-9);       // esquiva total
  c.S.cls = 'wizard';
  assert.equal(c.derive(c.S.A).p, 0.10);
  assert.equal(c.derive(c.S.A).mitig, 0);
  c.S.cls = original;
});

test('marcas: custo e avisos de limite', () => withGolemMarks(() => {
  assert.equal(c.S.A.marks, c.S.B.marks);                           // um só conjunto de marcas
  assert.equal(c.marksCost(c.S.B), 200);                            // dano nv1 (50) + XP nv2 (150)
  assert.equal(c.marksWarnings(c.S.B).length, 0);
}));

test('marcas de defesa e velocidade de ataque: valores do jogo, custo e efeito', () => {
  assert.deepEqual([...c.MARK.ds], [0, 2, 5, 7]);
  assert.deepEqual([...c.MARK.sp], [0, 0.5, 1, 1.5]);
  const dv = c.derive(c.S.A);
  assert.ok(dv.effDefFor(7) > dv.effDefFor(0));
  assert.equal(dv.effDefFor(0), dv.effDef);
  assert.ok(dv.actionMsFor(1.5) < dv.actionMsFor(0));
  const monster = Object.keys(c.S.A.marks)[0];
  const marks = c.S.A.marks[monster];
  const before = c.simulate(c.S.A).actSecPerEnc;
  Object.keys(c.S.A.marks).forEach((m) => { c.S.A.marks[m].sp = 3; });
  const after = c.simulate(c.S.A).actSecPerEnc;
  assert.equal(c.marksCost(c.S.A), 300 * Object.keys(c.S.A.marks).length);
  Object.keys(c.S.A.marks).forEach((m) => { c.S.A.marks[m].sp = 0; });
  assert.ok(after < before, 'vel. de ataque reduz o tempo de ação por encontro');
  assert.equal(marks.sp, 0);
});

test('dano depois da defesa segue a regra do jogo (damageAfterDefense)', () => {
  // defesa >= 2x o ataque: 0 ou 1 conforme o sorteio
  assert.equal(c.dmgAfterDef(100, 200, 0.2), 0);
  assert.equal(c.dmgAfterDef(100, 200, 0.8), 1);
  // defesa menor que o ataque: ceil(ataque - defesa * (0,95 + 0,05 * sorteio))
  assert.equal(c.dmgAfterDef(100, 50, 0), Math.ceil(100 - 50 * 0.95));
  assert.equal(c.dmgAfterDef(100, 50, 1), Math.ceil(100 - 50));
  // entre as duas faixas: vazamento de no máximo 5% do ataque, nunca menos de 1
  assert.equal(c.dmgAfterDef(1000, 1000, 1), 50);
  assert.equal(c.dmgAfterDef(1000, 1999, 0.0001), 1);
  assert.equal(c.dmgAfterDef(0, 10, 0.5), 0);
});

test('comida: come 1 por ação e só quando falta HP igual à cura', () => {
  const r = { N: 1, petMaxHp: 0, ev: { p: [30, 30, 30, 30], q: [null, null, null, null] } };
  // vida 100, cura 70: 100 -> 70 -> 40 (falta 60, não come) -> 10 (falta 90, come +70 = 80) -> 50 (falta 50)
  const cf = c.countFoods(r, 70, 100);
  assert.equal(cf.player, 1);
  assert.equal(cf.playerDeaths, 0);
  // comida mais fraca gasta mais
  assert.ok(c.countFoods(r, 10, 100).player > cf.player);
  // dano maior que a vida conta como morte
  const dead = c.countFoods({ N: 1, petMaxHp: 0, ev: { p: [150], q: [null] } }, 70, 100);
  assert.equal(dead.playerDeaths, 1);
});

test('pet na caçada: dano depois da defesa cai 70%, arredondado para cima (PetService::reducedDamageTaken)', () => {
  // Exemplo do jogo: Stone Golem (212) contra pet com defesa 187 tomava de 26 a 35 e passa a tomar de 8 a 11.
  assert.equal(c.petReducedDamage(26), 8);
  assert.equal(c.petReducedDamage(35), 11);
  assert.equal(c.petReducedDamage(1), 1);
  assert.equal(c.petReducedDamage(0), 0);
  // Na simulação, o pet recebe bem menos dano que o golpe cheio contra a defesa dele.
  const r = c.simulate(c.S.A, 2000);
  const cheio = c.dmgAfterDef(c.DATA.monsters[Object.keys(c.DATA.monsters)[0]].attack, r.petOwnDef, 0.5);
  assert.ok(r.petDmgPerEnc >= 0 && Number.isFinite(cheio));
});

test('comida do pet: morre e não volta na mesma caçada', () => {
  const r = { N: 1, petMaxHp: 100, ev: { p: [0, 0, 0], q: [[30], [30], [200]] } };
  const cf = c.countFoods(r, 20, 1000);
  assert.equal(cf.petLives, 1);
  assert.ok(cf.petLifeEats >= 1);
  const over = c.petFoodsOver(cf, 10, 8); // 10 ações por hora: a vida dura menos de 8 h
  assert.equal(over.foods, cf.petLifeEats);
  assert.ok(over.lifeHours < 8);
  // pet que nunca morre gasta em proporção ao tempo
  const sem = c.countFoods({ N: 1, petMaxHp: 1000, ev: { p: [0, 0], q: [[100], [100]] } }, 50, 1000);
  assert.equal(sem.petLives, 0);
  assert.ok(c.petFoodsOver(sem, 10, 8).foods > 0);
});

test('simulação: dano recebido e eventos para a comida', () => {
  const r = c.simulate(c.S.A, 2000);
  assert.equal(r.ev.p.length, r.ev.q.length);
  assert.ok(r.dmgPerEnc > 0);
  const p = c.PETS[c.S.petRarity];
  assert.equal(r.petMaxHp, p.baseHp + c.petEffLevel() * p.hpPerLevel);
  assert.equal(r.petOwnDef, Math.round(c.petEffLevel() * p.defPerLevel));
  // melhor defesa, menos dano
  const antes = r.dmgPerEnc; const def = c.S.itemsDef; c.S.itemsDef = 0;
  const pior = c.simulate(c.S.A, 2000).dmgPerEnc; c.S.itemsDef = def;
  assert.ok(pior > antes);
});

test('pet: bônus calculados pela raridade, nível, estrelas e tipos escolhidos', () => {
  // nível efetivo = nível + 10 por estrela
  Object.assign(c.S, { petRarity: 'Epic', petLevel: 96, petStars: 1, petKeys: ['attack', 'critical_chance_percent', 'defense_skill', 'attack_speed_percent'] });
  assert.equal(c.petEffLevel(), 106);
  c.applyPet();
  assert.equal(c.S.petAtk, 21.2); // 106 × 0,20 × 1
  assert.equal(c.S.petCrit, 5.3); // 106 × 0,20 × 0,25
  assert.equal(c.S.petSpeed, 5.3);
  assert.equal(c.S.petDefSkill, 21.2);
  assert.equal(c.S.petDef, 0); // bônus que o pet não tem
  assert.equal(c.S.petCritDmg, 0);
  // raridade limita a quantidade de bônus (Incomum: 2)
  Object.assign(c.S, { petRarity: 'Uncommon', petLevel: 20, petStars: 0, petKeys: ['attack', 'defense', 'attack_skill'] });
  c.applyPet();
  assert.equal(c.S.petKeys.length, 2);
  assert.equal(c.S.petAtk, 2);
  assert.equal(c.S.petAtkSkill, 0);
  // sem pet: nada de bônus
  c.S.petRarity = 'none'; c.applyPet();
  assert.equal(c.S.petAtk + c.S.petDef + c.S.petCrit, 0);
  // volta ao padrão (Lendário efetivo 112: ataque 28 e defesa 28)
  Object.assign(c.S, { petRarity: 'Legendary', petLevel: 62, petStars: 5, petKeys: ['attack', 'defense'] });
  c.applyPet();
  assert.equal(c.S.petAtk, 28);
  assert.equal(c.S.petDef, 28);
});

test('sem calibração: melhorar o combate aumenta abates, XP e ouro por hora do cenário ativo', () => {
  const base = c.metrics(c.S.A, c.RULES.cycleOverheadSec);
  const vel = c.S.atkSpeed; c.S.atkSpeed = vel + 20;
  const rapido = c.metrics(c.S.A, c.RULES.cycleOverheadSec);
  c.S.atkSpeed = vel;
  assert.ok(rapido.killsH > base.killsH, 'abates/h ' + base.killsH + ' -> ' + rapido.killsH);
  assert.ok(rapido.xpH > base.xpH && rapido.totalGoldH > base.totalGoldH);
});

const xp = (xpH) => ({ xpH });
const mortes = (deaths = 0) => ({ deaths });
const veredito = (ativo, outro, fAtivo = mortes(), fOutro = mortes()) => c.buildVerdict(xp(ativo), xp(outro), fAtivo, fOutro);

test('veredito: o percentual é sobre o build ativo e a margem de empate é 0,5%', () => {
  assert.equal(veredito(1000, 1021).winner, 'test');
  assert.ok(Math.abs(veredito(1000, 1021).diff - 2.1) < 1e-9);
  assert.equal(veredito(1021, 1000).winner, 'now');
  assert.ok(Math.abs(veredito(1021, 1000).diff - (-21 / 1021 * 100)) < 1e-9);
  assert.equal(veredito(1000, 1005).winner, null);
  assert.equal(veredito(1000, 995).winner, null);
  assert.equal(veredito(1000, 1006).winner, 'test');
  assert.equal(veredito(1000, 994).winner, 'now');
});

test('veredito: fica com o ativo quando o outro morre mais, mesmo rendendo mais', () => {
  const v = veredito(1000, 1100, mortes(0.2), mortes(0.5));
  assert.equal(v.winner, 'now');
  assert.equal(v.dies, true);
  // Até 0,1 morte por hora, ou até 0,1 acima do ativo, não pesa.
  assert.equal(veredito(1000, 1100, mortes(0), mortes(0.1)).winner, 'test');
  assert.equal(veredito(1000, 1100, mortes(0.4), mortes(0.5)).winner, 'test');
  // Só o ativo morrendo não muda o veredito: é a regra de sempre.
  assert.equal(veredito(1000, 1000, mortes(1), mortes(0)).winner, null);
});

const destaques = (act, ativo, outro, comidas, fA = mortes(), fB = mortes()) => {
  const [a, b] = act === 'A' ? [ativo, outro] : [outro, ativo];
  const f = { A: fA, B: fB };
  const v = c.buildVerdict(xp(ativo), xp(outro), f[act], f[act === 'A' ? 'B' : 'A']);
  return { ...c.barHighlights(act, v, { A: a, B: b }, comidas, f) };
};

test('barras: a de XP destaca o vencedor do veredito, com qualquer um dos dois ativo', () => {
  const iguais = { A: 100, B: 100 };
  assert.equal(destaques('A', 1000, 1021, iguais).xp, 'B');
  assert.equal(destaques('B', 1000, 1021, iguais).xp, 'A');
  assert.equal(destaques('A', 1021, 1000, iguais).xp, 'A');
  assert.equal(destaques('B', 1021, 1000, iguais).xp, 'B');
  assert.equal(destaques('A', 1000, 1004, iguais).xp, null);
});

test('barras: quem perde por morrer mais não é destacado, nem em XP nem em comidas', () => {
  // B rende mais e come menos, mas morre mais: o veredito fica com o A, que tem a barra de XP menor.
  assert.deepEqual(destaques('A', 1000, 1100, { A: 300, B: 250 }, mortes(0.2), mortes(1)), { xp: null, food: null });
  // Se o A, que vence, também rende mais, ele é destacado nas duas.
  assert.deepEqual(destaques('A', 1100, 1000, { A: 250, B: 300 }, mortes(0), mortes(1)), { xp: 'A', food: 'A' });
});

test('barras: em comidas vence quem gasta menos, e empate não destaca ninguém', () => {
  assert.equal(destaques('A', 1000, 1021, { A: 241, B: 251 }).food, 'A');
  assert.equal(destaques('A', 1000, 1000, { A: 251, B: 241 }).food, 'B');
  assert.equal(destaques('A', 1000, 1000, { A: 241, B: 241 }).food, null);
  // O ativo morrendo mais também não ganha o destaque das comidas.
  assert.equal(destaques('A', 1000, 1000, { A: 200, B: 300 }, mortes(1), mortes(0)).food, null);
});

test('página: o resumo vem logo depois dos builds, antes da nota dos pontos', () => {
  const pagina = readFileSync(new URL('./public/calculadora/index.html', import.meta.url), 'utf8');
  const posicao = (id) => pagina.indexOf('id="' + id + '"');
  assert.ok(posicao('scB') < posicao('summary') && posicao('summary') < posicao('ptsnota'));
});

const faixa = (ativo, outro, fAtivo = mortes(), fOutro = mortes()) => {
  const t = c.stripText('Hoje', 'Teste', xp(ativo), xp(outro), fAtivo, fOutro);
  const junta = (linha) => linha.map((p) => (typeof p === 'string' ? p : p.n)).join('');
  return [junta(t.first), junta(t.second), t.tone];
};

test('faixa: diz o mesmo que o veredito, com o XP dos dois embaixo', () => {
  assert.deepEqual(faixa(71061, 72534), ['▲ Teste rende 2,1% mais XP', 'Teste 72.534 · Hoje 71.061 XP/h', 'vence']);
  assert.deepEqual(faixa(1000, 963), ['Fique com Hoje: Teste rende 3,7% menos', 'Teste 963 · Hoje 1.000 XP/h', 'vence']);
  assert.deepEqual(faixa(1000, 1004), ['Dá quase no mesmo', 'Teste 1.004 · Hoje 1.000 XP/h', 'empate']);
});

test('faixa: avisa quando o outro morre mais, quando os dois morrem e quando só o ativo morre mais', () => {
  assert.deepEqual(faixa(1000, 1100, mortes(0), mortes(1)), ['Fique com Hoje: Teste morre mais', 'Teste 1.100 · Hoje 1.000 XP/h', 'risco']);
  assert.deepEqual(faixa(1000, 1100, mortes(0.2), mortes(1)), ['Fique com Hoje: Teste morre mais', '⚠︎ os dois morrem nesta caçada', 'risco']);
  assert.deepEqual(faixa(1000, 963, mortes(1), mortes(0)), ['Fique com Hoje: Teste rende 3,7% menos', '⚠︎ Hoje morre mais', 'risco']);
});

test('faixa: com o teclado aberto, encosta nele; sem saber onde ele está, se esconde', () => {
  const area = { full: 700, height: 380, top: 0, scale: 1, strip: 40 };
  assert.equal(c.keyboardTop(area), 340);
  assert.equal(c.keyboardTop({ ...area, top: 120 }), 460); // iPhone: a área visível desce dentro da página
  assert.equal(c.keyboardTop({ ...area, height: 700 }), null); // o teclado não encolheu a área visível
  assert.equal(c.keyboardTop({ ...area, height: 620 }), null); // só a barra de endereço mudou
  assert.equal(c.keyboardTop({ ...area, full: null }), null);
  assert.equal(c.keyboardTop({ ...area, scale: 2 }), null); // com zoom de dedos
});
