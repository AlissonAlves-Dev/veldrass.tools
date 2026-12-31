// Dados gerados a partir do código do jogo: os arquivos publicados e o próprio gerador.
// O jogo dos testes é inventado. O CI não tem acesso ao jogo, então nada aqui acusa que ele mudou:
// para isso, rode `node ferramentas/gerar-dados.mjs --conferir`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  BOSS_JS, DATA_JS, FORJA_JS, META, RAIZ,
  avaliar, conferir, gerar, hashGerado, lerDaPasta, nomesPt, validar
} from './ferramentas/gerar-dados.mjs';

const lerEm = (raiz) => (arquivo) => readFileSync(join(raiz, arquivo), 'utf8').replace(/\r\n/g, '\n');
const ler = lerEm(RAIZ);
const meta = JSON.parse(ler(META));

// ---------- o que está publicado ----------
for (const arquivo of [DATA_JS, BOSS_JS, FORJA_JS]) {
  test(`dados: o que é gerado em ${arquivo} não foi editado à mão`, () => {
    assert.equal(hashGerado(arquivo, ler(arquivo)), meta.blocos[arquivo],
      `${arquivo} não bate com ${META}. Não edite o trecho gerado: rode o gerador (README, "Dados do jogo").`);
  });
}

test('dados: os três arquivos passam na validação de formato', () => {
  assert.deepEqual(validar(avaliar(ler)), []);
});

test('dados: os metadados dizem de qual versão do código do jogo eles são', () => {
  assert.match(meta.data, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(meta.commit, /^[0-9a-f]{40}$/);
  assert.deepEqual(Object.keys(meta.blocos), [DATA_JS, BOSS_JS, FORJA_JS]);
});

test('dados: todo drop, monstro e caçada tem nome, diferente do interno', () => {
  const { DATA, NAMES, HUNTNAMES, ITEMNAMES } = avaliar(ler);
  const drops = [...new Set(Object.values(DATA.monsters).flatMap((m) => m.drops.map((d) => d.key)))];
  for (const [tabela, chaves] of [[NAMES, Object.keys(DATA.monsters)], [HUNTNAMES, Object.keys(DATA.hunts)], [ITEMNAMES, drops]]) {
    assert.deepEqual(Object.keys(tabela).sort(), [...chaves].sort());
    for (const k of chaves) assert.ok(tabela[k] && tabela[k] !== k && !tabela[k].includes('_'), `${k}: ${tabela[k]}`);
  }
});

// ---------- um jogo inventado ----------
const METAIS = ['copper', 'iron', 'silver', 'platinum', 'cobalt', 'mithril', 'adamantine', 'darksteel', 'demonsteel', 'voidsteel', 'gold'];
const indices = (n) => Array.from({ length: n }, (_, i) => i);
const porChave = (n, chave, valor) => Object.fromEntries(indices(n).map((i) => [chave(i), valor(i)]));
const monstros = indices(8).flatMap((c) => indices(3).map((m) => `bicho_${c}_${m}`));

function jogoInventado() {
  const cacada = (chaves, i) => ({
    name: `Cacada ${i}`, location_key: 'lugar', recommended_hunting_level_min: i === 7 ? 5 : 1, hunting_experience_per_monster: 10 + i,
    monster_weights: Object.fromEntries(chaves.map((k) => [k, 10]))
  });
  const monstro = (nome) => ({ name: nome, level: 3, hp: 40, attack: 5, experience: 7, gold: { chance: 0.5, min: 1, max: 2 }, drops: [{ item_key: 'coisa', chance: 0.1 }] });
  const materiais = (...pares) => pares.map(([item_key, quantity]) => ({ item_key, quantity }));
  const receita = (category, result, materials) => ({ category, forge_level: 1, xp: 10, duration_seconds: 20, result: { item_key: result }, materials });
  return {
    hunts: {
      greenfall_sewers: cacada(['rato'], 0),
      ...porChave(8, (i) => `cacada_${i}`, (i) => cacada(monstros.slice(i * 3, i * 3 + 3), i))
    },
    monsters: { rato: monstro('Rato'), ...Object.fromEntries(monstros.map((k) => [k, monstro(k)])) },
    world_bosses: porChave(5, (i) => `chefe_${i}`, (i) => ({
      level: 10, max_hp: 1000, battle_duration_minutes: 10,
      combat: {
        enabled: true,
        basic_attack: { target: i === 1 ? 'single' : 'all', interval_milliseconds: 2000, damage: 5 },
        ...(i === 1 ? { area_attack: { enabled: true, interval_milliseconds: 8000, damage: 9 } } : {}),
        ...(i === 2 ? { poison: { enabled: true, chance: 0.2, damage: 1, interval_milliseconds: 5000, duration_seconds: 300 } } : {})
      }
    })),
    items: {
      coisa: { value: 3 }, coal: { value: 1 }, copper_ore: { value: 2 }, copper_bar: { value: 5 }, copper_sword: { value: 30 }, forge_stone_axe: { value: 8 },
      ...porChave(12, (i) => `comida_${i}`, (i) => ({ type: 'food', stats: { heal: 60 - i } }))
    },
    recipes: {
      copper_bar: receita('metals', 'copper_bar', materiais(['copper_ore', 2], ['coal', 1])),
      copper_sword: receita('swords', 'copper_sword', materiais(['copper_bar', 3])),
      forge_stone_axe: receita('tools', 'forge_stone_axe', materiais(['copper_bar', 1]))
    },
    progression: { skill_curve: { base: 100, multiplier: 1.1 } }
  };
}

const php = (v) => Array.isArray(v) ? `[${v.map(php).join(', ')}]`
  : v && typeof v === 'object' ? `[${Object.entries(v).map(([k, x]) => `'${k}' => ${php(x)}`).join(', ')}]`
    : typeof v === 'string' ? `'${v.replace(/[\\']/g, '\\$&')}'` : String(v);

const cacadas = indices(8).map((i) => `cacada_${i}`);
const itens = ['coisa', 'coal', 'copper_bar', 'copper_sword', 'forge_stone_axe'];

// Como o i18n.ts do jogo: as mesmas chaves em inglês e em português. `sem` tira uma chave só do português.
function i18nInventado({ sem, troca = {} } = {}) {
  const idioma = (locale, nomeDe) => {
    const linhas = (chaves, linha) => chaves.filter((k) => !(locale === 'pt-BR' && k === sem)).map((k) => linha(k, troca[k] ?? nomeDe(k)));
    const simples = (chaves) => linhas(chaves, (k, v) => `        ${k}: '${v}',`);
    return [
      `  ${locale === 'en' ? 'en' : `'${locale}'`}: {`,
      '    hunt: {',
      '      names: {', ...simples(cacadas), '      },',
      '      monsters: {', ...simples(monstros), '      },',
      '    },',
      '    inventoryUi: {',
      '      items: {',
      ...linhas([...METAIS.map((m) => `${m}_ore`), ...itens],
        (k, v) => `        ${k}: { name: '${k.endsWith('_ore') ? `Minério de ${k.slice(0, -4)}` : v}' },`),
      '      },',
      '    },',
      '  },'
    ];
  };
  return ['const dictionaries = {', ...idioma('en', (k) => `Name of ${k}`), ...idioma('pt-BR', (k) => `Nome de ${k}`), '};', ''].join('\n');
}

const fontes = (jogo = jogoInventado(), reducao = 70, i18n = i18nInventado()) => ({
  textos: { game: `<?php return ${php(jogo)};`, pets: `<?php return ['damage_reduction_percent' => ${reducao}];`, i18n, env: 'ACTIVITY_MAX_HOURS=8\n' },
  commit: 'a'.repeat(40),
  data: '2030-01-02'
});

// Um projeto só com o que o gerador lê: os nomes de boss e comida à mão e os blocos vazios.
function projeto(t) {
  const raiz = mkdtempSync(join(tmpdir(), 'dados-'));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  const escrever = (arquivo, linhas) => {
    mkdirSync(dirname(join(raiz, arquivo)), { recursive: true });
    writeFileSync(join(raiz, arquivo), linhas.join('\n') + '\n');
  };
  const nomes = (chaves) => JSON.stringify(Object.fromEntries(chaves.map((k) => [k, `Nome de ${k}`])));
  escrever(DATA_JS, ['// <gerado>', '// </gerado>']);
  escrever(BOSS_JS, [`const BOSS_NAMES = ${nomes(indices(5).map((i) => `chefe_${i}`))};`, `const FOOD_NAMES = ${nomes(indices(13).map((i) => `comida_${i}`))};`,
    '// <gerado>', '// </gerado>', '[BOSSES, FOODS].forEach(deepFreeze);']);
  escrever('public/calculadora/calc-core.js', ['const PET_DAMAGE_REDUCTION_PERCENT = 70;']);
  mkdirSync(join(raiz, 'public/forja'), { recursive: true });
  mkdirSync(join(raiz, 'paginas'), { recursive: true });
  return raiz;
}

test('gerador: gera arquivos válidos, deixa fora as caçadas iniciais e rodar de novo não muda nada', (t) => {
  const raiz = projeto(t);
  assert.deepEqual(gerar(fontes(), raiz), [DATA_JS, BOSS_JS, FORJA_JS, META]);
  assert.deepEqual(gerar(fontes(), raiz), []);
  const dados = avaliar(lerEm(raiz));
  assert.deepEqual(validar(dados), []);
  assert.deepEqual(Object.keys(dados.DATA.hunts), indices(8).map((i) => `cacada_${i}`));
  assert.equal(dados.DATA.monsters.rato, undefined);
  assert.equal(dados.DATA.monsters.bicho_0_0.drops[0].value, 3);
  assert.equal(dados.DATA.hunts.cacada_7.minHunting, 5);
  assert.equal(dados.NAMES.bicho_0_0, 'Nome de bicho_0_0');
  assert.equal(dados.HUNTNAMES.cacada_0, 'Nome de cacada_0');
  assert.deepEqual(dados.ITEMNAMES, { coisa: 'Nome de coisa' });
  assert.equal(Object.keys(dados.FOODS)[0], 'comida_11', 'comidas em ordem de cura');
  assert.equal(dados.BOSSES.chefe_2.effect.tipo, 'Veneno');
  assert.equal(dados.FORJA.sessaoMaxHoras, 8);
  assert.equal(JSON.parse(lerEm(raiz)(META)).data, '2030-01-02');
});

const defeitos = {
  'drop de item que não existe': [(g) => { g.monsters.bicho_0_0.drops[0].item_key = 'fantasma'; }, /o item "fantasma" não existe/],
  'material da forja que não existe': [(g) => { delete g.items.coal; }, /o item "coal" não existe/],
  'número ausente': [(g) => { delete g.monsters.bicho_0_0.hp; }, /bicho_0_0 hp: número ausente/],
  'número negativo': [(g) => { g.monsters.bicho_0_0.attack = -1; }, /bicho_0_0 attack: número negativo/],
  'chance de drop acima de 1': [(g) => { g.monsters.bicho_0_0.drops[0].chance = 1.5; }, /chance de coisa: 1\.5 passa de 1/],
  'chance de efeito negativa': [(g) => { g.world_bosses.chefe_2.combat.poison.chance = -0.1; }, /chefe_2 chance do efeito: número negativo/],
  'comida sem cura': [(g) => { delete g.items.comida_0.stats; }, /comida comida_0 cura: número ausente/],
  'uma caçada a mais': [(g) => { g.hunts.nova = g.hunts.cacada_0; }, /caçadas: 9, esperado 8/],
  'um boss a menos': [(g) => { delete g.world_bosses.chefe_4; }, /bosses: 4, esperado 5/],
  'uma comida a mais': [(g) => { g.items.comida_12 = { type: 'food', stats: { heal: 90 } }; }, /comidas: 13, esperado 12/],
  'mecânica nova num boss': [(g) => { g.world_bosses.chefe_0.combat.bleed = { enabled: true }; }, /não modela: bleed/]
};
for (const [nome, [estragar, mensagem]] of Object.entries(defeitos)) {
  test(`gerador: recusa ${nome} e não grava nada`, (t) => {
    const raiz = projeto(t), jogo = jogoInventado();
    estragar(jogo);
    const antes = [DATA_JS, BOSS_JS].map(lerEm(raiz));
    assert.throws(() => gerar(fontes(jogo), raiz), mensagem);
    assert.deepEqual([DATA_JS, BOSS_JS].map(lerEm(raiz)), antes);
    assert.ok(!existsSync(join(raiz, FORJA_JS)) && !existsSync(join(raiz, META)));
  });
}

for (const [tipo, chave] of [['monstro', 'bicho_3_1'], ['caçada', 'cacada_2'], ['item', 'coisa']]) {
  test(`gerador: recusa ${tipo} sem nome em português, mesmo com nome em inglês`, (t) => {
    const raiz = projeto(t), antes = lerEm(raiz)(DATA_JS);
    assert.throws(() => gerar(fontes(jogoInventado(), 70, i18nInventado({ sem: chave })), raiz), new RegExp(`${tipo} ${chave}: sem nome em português`));
    assert.equal(lerEm(raiz)(DATA_JS), antes);
    assert.ok(!existsSync(join(raiz, META)));
  });
}

test('gerador: recusa nome com marcação HTML', (t) => {
  const raiz = projeto(t);
  assert.throws(() => gerar(fontes(jogoInventado(), 70, i18nInventado({ troca: { coisa: '<b>Coisa</b>' } })), raiz), /item coisa: nome com < ou >/);
  assert.ok(!existsSync(join(raiz, META)));
});

test('gerador: lê nomes com aspas, apóstrofo e quebrados em várias linhas', () => {
  const nome = nomesPt([
    "  'pt-BR': {", '    hunt: {', '      names: {', '        a: "Olho d\'Água",', '      },', '      monsters: {', "        b: 'D\\'Arc',", '      },', '    },',
    '    inventoryUi: {', '      items: {', '        c: {', "          name: 'Nome comprido',", "          description: 'x',", '        },', '      },', '    },', '  },', ''
  ].join('\n'));
  assert.equal(nome('caçada', 'a'), "Olho d'Água");
  assert.equal(nome('monstro', 'b'), "D'Arc");
  assert.equal(nome('item', 'c'), 'Nome comprido');
  assert.equal(nome('item', 'a'), undefined);
});

test('gerador: --conferir acusa nome de item, monstro e caçada que mudou no jogo', (t) => {
  const raiz = projeto(t);
  gerar(fontes(), raiz);
  const i18n = i18nInventado({ troca: { coisa: 'Outra coisa', bicho_0_0: 'Outro bicho', cacada_0: 'Outra caçada' } });
  const diferencas = conferir(fontes(jogoInventado(), 70, i18n), raiz).join('\n');
  assert.match(diferencas, /ITEMNAMES\.coisa: aqui "Nome de coisa", no jogo "Outra coisa"/);
  assert.match(diferencas, /NAMES\.bicho_0_0: aqui "Nome de bicho_0_0", no jogo "Outro bicho"/);
  assert.match(diferencas, /HUNTNAMES\.cacada_0: aqui "Nome de cacada_0", no jogo "Outra caçada"/);
});

test('gerador: --conferir acusa valor mudado, regra do pet e bloco mexido, sem gravar', (t) => {
  const raiz = projeto(t);
  gerar(fontes(), raiz);
  assert.deepEqual(conferir(fontes(), raiz), []);

  const jogo = jogoInventado();
  jogo.monsters.bicho_0_0.hp = 41;
  jogo.items.coisa.value = 4;
  const diferencas = conferir(fontes(jogo, 50), raiz).join('\n');
  assert.match(diferencas, /DATA\.monsters\.bicho_0_0\.hp: aqui 40, no jogo 41/);
  assert.match(diferencas, /DATA\.monsters\.bicho_0_0\.drops\.0\.value: aqui 3, no jogo 4/);
  assert.match(diferencas, /PET_DAMAGE_REDUCTION_PERCENT: aqui 70, no jogo 50/);
  assert.equal(avaliar(lerEm(raiz)).DATA.monsters.bicho_0_0.hp, 40);

  const boss = lerEm(raiz)(BOSS_JS);
  writeFileSync(join(raiz, BOSS_JS), boss.replace('const FOODS = {', 'const FOODS = { '));
  assert.match(conferir(fontes(), raiz).join('\n'), /boss\.js: os valores conferem, mas o texto gerado difere/);
  assert.notEqual(hashGerado(BOSS_JS, lerEm(raiz)(BOSS_JS)), JSON.parse(lerEm(raiz)(META)).blocos[BOSS_JS]);
});

test('gerador: de um clone, lê o que está commitado e usa a data da última mudança nas regras', (t) => {
  const clone = mkdtempSync(join(tmpdir(), 'jogo-'));
  t.after(() => rmSync(clone, { recursive: true, force: true }));
  const git = (args, quando) => execFileSync('git', ['-C', clone, '-c', 'user.name=Teste', '-c', 'user.email=teste@example.invalid', '-c', 'commit.gpgsign=false', ...args],
    { encoding: 'utf8', env: { ...process.env, ...(quando ? { GIT_COMMITTER_DATE: quando } : {}) } });
  const commitar = (arquivos, quando) => {
    for (const [arquivo, texto] of Object.entries(arquivos)) {
      mkdirSync(dirname(join(clone, arquivo)), { recursive: true });
      writeFileSync(join(clone, arquivo), texto);
    }
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'teste'], quando);
    return git(['rev-parse', 'HEAD']).trim();
  };
  git(['init', '-q']);
  const { textos } = fontes();
  commitar({ 'config/game.php': textos.game, 'resources/js/spa/lib/i18n.ts': textos.i18n, '.env.example': textos.env }, '2030-01-01T12:00:00Z');
  // 01:00 UTC ainda é o dia anterior em Brasília.
  const regras = commitar({ 'config/pets.php': textos.pets }, '2030-03-05T01:00:00Z');
  commitar({ 'outro.txt': 'não é regra' }, '2030-06-01T12:00:00Z');
  writeFileSync(join(clone, 'config/game.php'), 'mexido e não commitado');

  const lido = lerDaPasta(clone);
  assert.equal(lido.commit, regras);
  assert.equal(lido.data, '2030-03-04');
  assert.equal(lido.textos.game, textos.game);

  const raso = join(mkdtempSync(join(tmpdir(), 'raso-')), 'jogo');
  t.after(() => rmSync(dirname(raso), { recursive: true, force: true }));
  execFileSync('git', ['clone', '-q', '--depth', '1', pathToFileURL(clone).href, raso]);
  assert.throws(() => lerDaPasta(raso), /clone raso/);
});

test('gerador: argumento errado ou sem origem do jogo para com erro', () => {
  const rodar = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('./ferramentas/gerar-dados.mjs', import.meta.url)), ...args],
    { encoding: 'utf8', env: { ...process.env, VELDRASS_REPO: '' } });
  for (const [args, mensagem] of [[['--conferr'], /argumento desconhecido/], [[], /diga de onde ler o jogo/]]) {
    const r = rodar(...args);
    assert.equal(r.status, 1);
    assert.match(r.stderr, mensagem);
  }
});
