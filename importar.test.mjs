import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = (file) => readFileSync(new URL('./public/calculadora/' + file, import.meta.url), 'utf8');
const c = runInNewContext(
  read('data.js') + read('calc-core.js') + read('importar-core.js') + read('importar-guia.js') +
  ';({ S, derive, lerColado, juntarColados, juntarLidos, valoresIniciais, calcularArmaEItens, conferirTotais, montarEstado, analisarColagem, receberColagem, lerRascunho });'
);
// Objetos criados dentro do vm têm outro Object.prototype: copiar antes de comparar.
const plain = (o) => JSON.parse(JSON.stringify(o));

// ---------- textos colados inventados ----------
// Personagens fictícios. Os totais são calculados aqui, pelas regras do jogo (CharacterCombatPowerService),
// sem usar o código da calculadora.
const NOME = '[XYZ] NomeInventado';
const BIO = 'bio que ninguém deve guardar';
const CLASSE = {
  warrior: { eff: 1.0, hp: 90, porNivel: 12, passiva: 8, arma: 'sword', pt: 'Guerreiro', en: 'Warrior' },
  archer: { eff: 1.1, hp: 75, porNivel: 9, passiva: 10, arma: 'archery', pt: 'Arqueiro', en: 'Archer' },
  wizard: { eff: 1.15, hp: 60, porNivel: 8, passiva: 10, arma: 'magic', pt: 'Mago', en: 'Wizard' }
};
const BASE = {
  cls: 'wizard', level: 74, weapon: 143, items: 101, skill: 41, skillItems: 7, shield: 39, shieldItems: 0, potion: 0,
  pts: { atk: 12, def: 9, hp: 5, pas: 2 }, dmg: 0, defPct: 0,
  crit: 6.2, critDmg: 151.5, speed: 3,
  pet: { rarity: 'Rare', level: 34, stars: 2, hp: 300, keys: ['attack', 'critical_damage_percent', 'attack_speed_percent'] },
  extra: {}
};
const PET_STAT = { Uncommon: 0.10, Rare: 0.15, Epic: 0.20, Legendary: 0.25 };
const QUARTO = ['critical_chance_percent', 'attack_speed_percent'];
const r2 = (n) => Math.round(n * 100) / 100;
function totais(p) {
  const bonus = {};
  if (p.pet) p.pet.keys.forEach((k) => { bonus[k] = r2((p.pet.level + p.pet.stars * 10) * PET_STAT[p.pet.rarity] * (QUARTO.includes(k) ? 0.25 : 1) * (p.pet.mult || 1)); });
  const C = CLASSE[p.cls];
  const skillMult = 1 + 0.015 * (p.skill + p.skillItems + p.potion + Math.floor(bonus.attack_skill || 0));
  return {
    bonus,
    attack: Math.round((p.weapon + p.pts.atk + (bonus.attack || 0)) * skillMult * C.eff * (1 + p.dmg / 100)),
    defense: Math.floor((p.items + p.pts.def + (bonus.defense || 0)) * (1 + p.defPct / 100) * (1 + 0.015 * (p.shield + p.shieldItems + Math.floor(bonus.defense_skill || 0)))),
    hp: C.hp + C.porNivel * (p.level - 1) + p.pts.hp * 10,
    passive: r2(C.passiva + p.pts.pas * 0.1),
    critChance: r2(p.crit + (bonus.critical_chance_percent || 0)),
    critDmg: r2(p.critDmg + (bonus.critical_damage_percent || 0)),
    speed: r2(p.speed + (bonus.attack_speed_percent || 0))
  };
}

const R = {
  pt: {
    nivel: 'Nível', vida: 'Vida', ouro: 'Ouro', ataque: 'Ataque', defesa: 'Defesa', habilidades: 'Todas as habilidades', pet: 'Mascote equipado', semPet: 'Nenhum mascote equipado.',
    skills: { sword: 'Espada', archery: 'Arqueria', shield: 'Escudo', magic: 'Magia', forge: 'Forja', hunting: 'Caça', mining: 'Mineração' },
    efeito: { sword: 'Ataque', archery: 'Ataque', magic: 'Ataque mágico', shield: 'Defesa' }, eficiencia: 'Eficiência', pocao: 'poção',
    raridade: { Uncommon: 'Incomum', Rare: 'Raro', Epic: 'Épico', Legendary: 'Lendário' }, nv: 'Nv.',
    bonus: { attack: 'Ataque', defense: 'Defesa', critical_chance_percent: 'Chance crítica', critical_damage_percent: 'Dano crítico', attack_speed_percent: 'Velocidade de ataque', attack_skill: 'Habilidade de ataque', defense_skill: 'Habilidade de defesa' },
    painel: ['Estatísticas', 'Poder', 'Poder de Combate'], linhas: ['Vida', 'Ataque', 'Defesa', 'Velocidade de ataque', 'Dano crítico', 'Chance crítica', 'Passiva'], esquiva: 'Esquiva',
    atributos: 'Atributos', ganhos: 'Ganhos', aplicados: 'Aplicados', disponiveis: 'Disponíveis', ativa: 'Ativa', ativar: 'Ativar', nomes: ['Ataque', 'Defesa', 'Vida', 'Passiva'],
    pontos: (n) => n + (n === 1 ? ' ponto distribuído' : ' pontos distribuídos')
  },
  en: {
    nivel: 'Level', vida: 'HP', ouro: 'Gold', ataque: 'Attack', defesa: 'Defense', habilidades: 'All skills', pet: 'Equipped pet', semPet: 'No pet equipped.',
    skills: { sword: 'Sword', archery: 'Archery', shield: 'Shielding', magic: 'Magic', forge: 'Forge', hunting: 'Hunting', mining: 'Mining' },
    efeito: { sword: 'Attack', archery: 'Attack', magic: 'Magic attack', shield: 'Defense' }, eficiencia: 'Efficiency', pocao: 'potion',
    raridade: { Uncommon: 'Uncommon', Rare: 'Rare', Epic: 'Epic', Legendary: 'Legendary' }, nv: 'Lv.',
    bonus: { attack: 'Attack', defense: 'Defense', critical_chance_percent: 'Critical chance', critical_damage_percent: 'Critical damage', attack_speed_percent: 'Attack speed', attack_skill: 'Attack skill', defense_skill: 'Defense skill' },
    painel: ['Statistics', 'Power', 'Combat Power'], linhas: ['HP', 'Attack', 'Defense', 'Attack Speed', 'Critical Damage', 'Critical Chance', 'Passive'], esquiva: 'Dodge',
    atributos: 'Attributes', ganhos: 'Earned', aplicados: 'Applied', disponiveis: 'Available', ativa: 'Active', ativar: 'Activate', nomes: ['Attack', 'Defense', 'Health', 'Passive'],
    pontos: (n) => n + (n === 1 ? ' point distributed' : ' points distributed')
  }
};
const nPainel = (n, lingua) => n.toLocaleString(lingua === 'pt' ? 'pt-BR' : 'en-US', { maximumFractionDigits: 2 });

function perfil(p, lingua, celular) {
  const t = R[lingua], T = totais(p), L = [];
  L.push(NOME, '', 'Primeiro Caçador de Nada', '', CLASSE[p.cls][lingua], '', BIO, t.nivel, '', `Lv. ${p.level}`, '', t.vida, '', String(T.hp), '', t.ouro, '218.223', t.ataque, String(T.attack), t.defesa, String(T.defense));
  L.push('', t.pet, '');
  if (!p.pet) L.push(t.semPet);
  else {
    if (p.pet.stars) L.push(...(celular ? Array(p.pet.stars).fill('★') : ['★'.repeat(p.pet.stars)]));
    L.push('Lobo Inventado', '', `${t.raridade[p.pet.rarity]} · ${t.nv} ${p.pet.level}`, t.vida, `${p.pet.hp} / 900`);
    p.pet.keys.forEach((k) => L.push(t.bonus[k], `+${T.bonus[k]}${k.endsWith('percent') ? '%' : ''}`));
  }
  L.push('', t.nivel, `Lv. ${p.level}`, '', t.habilidades, '');
  const carta = (k, lv, linhas) => L.push(t.skills[k], '', `Lv ${lv}`, ...linhas);
  for (const k of ['sword', 'archery', 'shield', 'magic']) {
    const daArma = k === CLASSE[p.cls].arma;
    const lv = daArma ? p.skill : k === 'shield' ? p.shield : 1;
    const itens = daArma ? p.skillItems : k === 'shield' ? p.shieldItems : 0;
    const pocao = daArma ? p.potion : 0;
    const selos = [];
    if (itens) selos.push(`+${itens} skill`);
    if (pocao) selos.push(`+${pocao} ${t.pocao} 00:12:34`);
    const efeito = `+${r2((lv + itens + pocao) * 1.5)}% ${t.efeito[k]}`;
    carta(k, lv, celular || !selos.length ? [efeito, ...selos] : [efeito + ' ' + selos.join('')]);
  }
  carta('forge', 20, celular ? [`${t.eficiencia} +4`, `${t.eficiencia} +25`] : [`${t.eficiencia} +4${t.eficiencia} +25`]);
  const caca = [`${t.eficiencia} +14.4`, ...(p.extra.selosCaca || [])];
  carta('hunting', 72, celular ? caca : [caca.join('')]);
  carta('mining', 10, [`${t.eficiencia} +2`]);
  return L;
}

function colarPoder(p = BASE, { lingua = 'pt', celular = false, arena = false } = {}) {
  const t = R[lingua], T = totais(p);
  const valores = [nPainel(T.hp, lingua), nPainel(T.attack, lingua), nPainel(T.defense, lingua), nPainel(T.speed, lingua) + '%', nPainel(T.critDmg, lingua) + '%', nPainel(T.critChance, lingua) + '%', nPainel(T.passive, lingua) + '%'];
  const L = [...perfil(p, lingua, celular), '', ...t.painel, ''];
  t.linhas.forEach((l, i) => L.push(l, '', valores[i], ''));
  if (arena) L.push(t.esquiva, '2%');
  return L.join(celular ? '\n' : '\r\n');
}

function colarAtributos(p = BASE, { lingua = 'pt', celular = false } = {}) {
  const t = R[lingua], T = totais(p), P = p.pts;
  const aplicados = P.atk + P.def + P.hp + P.pas, ganhos = Math.floor(p.level / 5) * 2;
  const topo = celular ? [NOME, CLASSE[p.cls][lingua], `Lv. ${p.level}`, `${T.hp - 20} / ${T.hp} ${t.vida}`]
    : [NOME, CLASSE[p.cls][lingua], `Lv. ${p.level}${T.hp - 20} / ${T.hp} ${t.vida}`, ...perfil(p, lingua, false)];
  const conjunto = (nome, ativo) => [nome, '', ...(celular || !ativo ? [`${aplicados} / ${ganhos}`, ativo ? t.ativa : t.ativar] : [`${aplicados} / ${ganhos}${t.ativa}`])];
  const L = [...topo, t.atributos, '', ...conjunto('OUTRO', false), ...conjunto('BOSS', true), t.ganhos, '', String(ganhos), '', t.aplicados, '', String(aplicados), '', t.disponiveis, String(ganhos - aplicados)];
  [P.atk, P.def, P.hp, P.pas].forEach((n, i) => L.push(t.nomes[i], '', '', t.pontos(n), '', 'Atual', '', `+${n}`, '-', '0', '+'));
  return L.join(celular ? '\n' : '\r\n');
}

const ATUAL = {
  cls: 'warrior', level: 10, weapon: 20, itemsDef: 15, magic: 5, magicBonus: 0, shield: 5, shieldBonus: 3, dmgPct: 0, defPct: 0, critChance: 2, critMult: 150, atkSpeed: 0, huntEff: 1,
  petRarity: 'none', petLevel: 0, petStars: 0, petKeys: [], active: 'B', stock: 123, marks: { x: 1 },
  A: { atk: 1, def: 1, hp: 1, pas: 1, name: 'hoje' }, B: { atk: 0, def: 0, hp: 0, pas: 0, name: 'teste' },
  parts: { itemsDef: { helmet: 9 } }, partsOn: { itemsDef: true, magicBonus: true, critChance: true }
};

// Fluxo completo: ler, resolver e conferir.
function importar(p, opcoes = {}, atual = ATUAL) {
  const lido = c.juntarColados(colarPoder(p, opcoes), colarAtributos(p, opcoes));
  assert.equal(lido.erro, undefined);
  const v = c.valoresIniciais(lido.dados, atual);
  const conta = c.calcularArmaEItens(lido.dados, v);
  return { ...lido, v, conta, conferencia: c.conferirTotais(lido.dados, v, conta.weapon, conta.itemsDef) };
}

for (const lingua of ['pt', 'en']) {
  for (const celular of [false, true]) {
    test(`importar: ${lingua === 'pt' ? 'português' : 'inglês'}, formato de ${celular ? 'celular' : 'computador'}, chega na arma e nos itens`, () => {
      const r = importar(BASE, { lingua, celular });
      assert.deepEqual(plain(r.erros), []);
      assert.deepEqual(plain(r.conta), { weapon: BASE.weapon, itemsDef: BASE.items });
      assert.equal(r.conferencia.ok, true);
      assert.deepEqual(plain(r.dados.pet), { rarity: 'Rare', level: 34, stars: 2, keys: BASE.pet.keys });
      assert.deepEqual(plain([r.v.level, r.v.magic, r.v.magicBonus, r.v.shield, r.v.huntEff]), [74, 41, 7, 39, 14.4]);
      assert.deepEqual(plain([r.v.critChance, r.v.critMult, r.v.atkSpeed]), [6.2, 151.5, 3]);
      assert.deepEqual(plain(r.dados.pontos), BASE.pts);
      assert.equal(r.dados.conjunto, 'BOSS');
    });
  }
}

test('importar: guerreiro e arqueiro', () => {
  for (const cls of ['warrior', 'archer']) {
    const p = { ...BASE, cls, shieldItems: 5 };
    const r = importar(p);
    assert.deepEqual(plain(r.erros), []);
    assert.equal(r.dados.cls, cls);
    assert.equal(r.v.shield, p.shield + 5);
    assert.deepEqual(plain(r.conta), { weapon: p.weapon, itemsDef: p.items });
  }
});

test('importar: totais acima de mil, nos dois formatos de número', () => {
  const p = { ...BASE, level: 200, weapon: 900, items: 700, skill: 120, shield: 110 };
  assert.ok(totais(p).attack > 1000 && totais(p).hp > 1000);
  assert.ok(colarPoder(p).includes(totais(p).attack.toLocaleString('pt-BR')));
  for (const lingua of ['pt', 'en']) {
    const r = importar(p, { lingua });
    assert.deepEqual(plain(r.conta), { weapon: 900, itemsDef: 700 });
    assert.equal(r.dados.painel.attack, totais(p).attack);
  }
  // Número no formato do outro idioma não é adivinhado.
  const errado = colarPoder(p).replace(totais(p).attack.toLocaleString('pt-BR') + '\r\n\r\nDefesa', totais(p).attack.toLocaleString('en-US') + '\r\n\r\nDefesa');
  assert.match(c.juntarColados(errado, colarAtributos(p)).erro, /Ataque \(painel Poder\)/);
});

test('importar: a ordem das colagens não importa', () => {
  const a = c.juntarColados(colarPoder(), colarAtributos());
  const b = c.juntarColados(colarAtributos(), colarPoder());
  assert.deepEqual(plain(a), plain(b));
});

test('importar: mesma tela duas vezes, caixa vazia e texto de fora do jogo', () => {
  assert.match(c.juntarColados(colarPoder(), colarPoder()).erro, /painel Poder duas vezes/);
  assert.match(c.juntarColados(colarAtributos(), colarAtributos()).erro, /Atributos duas vezes/);
  assert.match(c.juntarColados(colarPoder(), '').erro, /Cole os dois textos/);
  assert.match(c.juntarColados('uma receita de bolo\nfarinha\novos', colarAtributos()).erro, /Não reconheci o texto da caixa 1/);
  // Perfil sem o painel aberto: é do jogo, mas não é nenhuma das duas telas.
  const soPerfil = colarPoder().split('Estatísticas')[0];
  assert.match(c.juntarColados(soPerfil, colarAtributos(BASE, { celular: true })).erro, /caixa 1 é do jogo/);
  assert.match(c.juntarColados(colarPoder() + '\nAll skills', colarAtributos()).erro, /mistura português e inglês/);
});

test('importar: telas de momentos diferentes não são misturadas', () => {
  assert.match(c.juntarColados(colarPoder(), colarAtributos({ ...BASE, level: 80 })).erro, /não combinam/);
  assert.match(c.juntarColados(colarPoder(), colarAtributos({ ...BASE, pts: { ...BASE.pts, hp: 9 } }, { celular: true })).erro, /não combinam/);
});

test('importar: texto incompleto diz o que faltou e não devolve dados', () => {
  const casos = [
    [/Passiva \(painel Poder\)/, (s) => s.replace(/Passiva\r\n\r\n[^\r]+/, '')],
    [/habilidade de Escudo/, (s) => s.replace('Escudo', 'Outra')],
    [/habilidade da arma/, (s) => s.replace('Magia', 'Outra')],
    [/mascote equipado/, (s) => s.replace('Mascote equipado', 'Outra coisa')],
    [/classe/, (s) => s.replaceAll('Mago', 'Outra')],
    [/habilidade da arma, habilidade de Escudo/, (s) => s.replace('Todas as habilidades', '')]
  ];
  for (const [esperado, estragar] of casos) {
    const r = c.juntarColados(estragar(colarPoder()), colarAtributos());
    assert.match(r.erro, esperado);
    assert.equal(r.dados, undefined);
  }
  const semPontos = colarAtributos(BASE, { celular: true }).replace('9 pontos distribuídos', '');
  assert.match(c.juntarColados(colarPoder(), semPontos).erro, /pontos em Defesa/);
});

test('importar: aba Poder de Combate com esquiva é bloqueada', () => {
  for (const lingua of ['pt', 'en']) {
    const r = c.juntarColados(colarPoder(BASE, { lingua, arena: true }), colarAtributos(BASE, { lingua }));
    assert.match(r.erros.join(' '), /aba "Poder de Combate"/);
  }
});

test('importar: configuração de atributos que não é a ativa é pega pela Vida ou pela Passiva', () => {
  // O painel reflete a configuração ativa (BASE); a tela aberta mostra outra, com a mesma Vida no topo.
  const outra = { ...BASE, pts: { atk: 14, def: 9, hp: 3, pas: 2 } };
  const tela = colarAtributos(outra).replaceAll(`/ ${totais(outra).hp} Vida`, `/ ${totais(BASE).hp} Vida`);
  assert.match(c.juntarColados(colarPoder(), tela).erros.join(' '), /A Vida não bate/);
  const passiva = { ...BASE, pts: { atk: 12, def: 9, hp: 5, pas: 0 } };
  assert.match(c.juntarColados(colarPoder(), colarAtributos(passiva)).erros.join(' '), /A Passiva não bate/);
});

test('importar: encanto não informado e amuleto com ataque deixam a conta sem fechar', () => {
  const encanto = importar({ ...BASE, dmg: 5 });
  assert.equal(encanto.conferencia.ok, false);
  assert.equal(encanto.conferencia.linhas[0].nome, 'Ataque');
  assert.ok(Math.abs(encanto.conferencia.linhas[0].calc - encanto.conferencia.linhas[0].jogo) <= 2);
  // Informando o encanto (valor salvo na calculadora), fecha.
  assert.deepEqual(plain(importar({ ...BASE, dmg: 5 }, {}, { ...ATUAL, dmgPct: 5 }).conta), { weapon: BASE.weapon, itemsDef: BASE.items });
  assert.equal(importar({ ...BASE, defPct: 7 }).conferencia.linhas[1].ok, false);
});

test('importar: poção de habilidade entra na conta e não é gravada', () => {
  const r = importar({ ...BASE, potion: 3 });
  assert.deepEqual(plain(r.conta), { weapon: BASE.weapon, itemsDef: BASE.items });
  assert.equal(r.v.magicBonus, BASE.skillItems);
  assert.match(r.avisos.join(' '), /poção/);
});

test('importar: mascote morto, bônus que não conferem e amuleto do mascote', () => {
  const morto = { ...BASE, pet: { ...BASE.pet, hp: 0 } };
  assert.match(c.juntarColados(colarPoder(morto), colarAtributos(morto)).erros.join(' '), /mascote está morto/);
  const estrelas = colarPoder().replace('★★', '★★★');
  assert.match(c.juntarColados(estrelas, colarAtributos()).erros.join(' '), /não conferem/);
  const amuleto = { ...BASE, pet: { ...BASE.pet, mult: 1.1 } };
  const r = c.juntarColados(colarPoder(amuleto), colarAtributos(amuleto));
  assert.deepEqual(plain(r.erros), []);
  assert.match(r.avisos.join(' '), /10% acima/);
});

test('importar: sem mascote, com 0 e com 5 estrelas', () => {
  const sem = importar({ ...BASE, pet: null });
  assert.equal(sem.dados.pet, null);
  assert.deepEqual(plain(sem.conta), { weapon: BASE.weapon, itemsDef: BASE.items });
  for (const stars of [0, 5]) {
    for (const celular of [false, true]) {
      const r = importar({ ...BASE, pet: { ...BASE.pet, stars } }, { celular });
      assert.equal(r.dados.pet.stars, stars);
      assert.deepEqual(plain(r.erros), []);
    }
  }
});

test('importar: eficiência de Caça vem do nível, não dos selos', () => {
  const r = importar({ ...BASE, extra: { selosCaca: ['Eficiência +10', 'Eficiência +5% 00:30:00'] } });
  assert.equal(r.v.huntEff, 14.4);
  assert.match(r.avisos.join(' '), /bônus extras/);
});

test('importar: nome do personagem e bio não saem do parser', () => {
  for (const celular of [false, true]) {
    const saida = JSON.stringify([c.lerColado(colarPoder(BASE, { celular })), c.lerColado(colarAtributos(BASE, { celular })), c.juntarColados(colarPoder(), colarAtributos())]);
    assert.ok(!saida.includes('NomeInventado') && !saida.includes('bio que') && !saida.includes('Lobo'));
  }
});

test('importar: o registro novo mantém o que não foi importado e não mexe no atual', () => {
  const r = importar(BASE);
  const antes = JSON.stringify(ATUAL);
  const novo = c.montarEstado(ATUAL, r.dados, r.v, r.conta.weapon, r.conta.itemsDef);
  assert.equal(JSON.stringify(ATUAL), antes);
  assert.deepEqual(plain(novo.B), { ...BASE.pts, name: 'teste' }); // conjunto ativo da calculadora
  assert.deepEqual(plain(novo.A), ATUAL.A);
  assert.equal(novo.stock, 123);
  assert.deepEqual(plain(novo.marks), ATUAL.marks);
  assert.equal(novo.shieldBonus, 0);
  assert.deepEqual(plain(novo.partsOn), { itemsDef: false, magicBonus: false, critChance: false });
  assert.deepEqual(plain(novo.parts), ATUAL.parts);
  assert.deepEqual([novo.cls, novo.weapon, novo.itemsDef, novo.petRarity, novo.petStars], ['wizard', BASE.weapon, BASE.items, 'Rare', 2]);
});

test('importar: a conta não altera o personagem carregado na calculadora', () => {
  const antes = JSON.stringify(c.S);
  importar(BASE);
  assert.equal(JSON.stringify(c.S), antes);
});

// ---------- passo a passo e rascunho (importar-guia.js) ----------
const MIN = 60000;
const T0 = 1_800_000_000_000;
// Cola uma tela após a outra, como o jogador faz.
function colar(textos, telas = {}, agora = T0) {
  let r;
  for (const texto of textos) { r = c.receberColagem(telas, texto, agora); telas = r.telas; }
  return r;
}
// O que o navegador guarda e lê de volta depois de recarregar.
const guardar = (telas) => JSON.stringify({ telas });

test('guia: o rascunho relido dá o mesmo resultado que os textos colados', () => {
  const perfis = [
    BASE,
    { ...BASE, cls: 'warrior', shieldItems: 5 },
    { ...BASE, cls: 'archer', potion: 3, pet: null },
    { ...BASE, extra: { selosCaca: ['Eficiência +10', 'Eficiência +5% 00:30:00'] } },
    { ...BASE, dmg: 5, pet: { ...BASE.pet, mult: 1.1 } }
  ];
  for (const p of perfis) {
    for (const lingua of ['pt', 'en']) {
      for (const celular of [false, true]) {
        const poder = colarPoder(p, { lingua, celular }), atributos = colarAtributos(p, { lingua, celular });
        const relido = c.lerRascunho(guardar(colar([poder, atributos]).telas), T0 + MIN).telas;
        assert.deepEqual(plain(c.juntarLidos([relido.poder.tela, relido.atributos.tela])), plain(c.juntarColados(poder, atributos)));
      }
    }
  }
});

test('guia: o rascunho não leva nome, bio, pet, ouro nem texto solto da página', () => {
  for (const celular of [false, true]) {
    const p = { ...BASE, extra: { selosCaca: ['TextoSoltoDaPagina'] } };
    const json = guardar(colar([colarPoder(p, { celular }), colarAtributos(p, { celular })]).telas);
    for (const proibido of ['NomeInventado', 'XYZ', 'bio que', 'Lobo', 'Primeiro Caçador', 'TextoSolto', '218', 'Mineração', 'OUTRO']) {
      assert.ok(!json.includes(proibido), proibido);
    }
  }
});

test('guia: o rascunho vale 30 minutos e conteúdo estranho é ignorado', () => {
  const json = guardar(colar([colarPoder()]).telas);
  assert.deepEqual(Object.keys(c.lerRascunho(json, T0 + 29 * MIN).telas), ['poder']);
  for (const agora of [T0 + 30 * MIN, T0 - 5 * MIN]) {
    const r = c.lerRascunho(json, agora);
    assert.deepEqual([Object.keys(r.telas), r.expirou], [[], true]);
  }
  for (const estranho of [null, '', 'x{', '1', '{"telas":{"poder":{"em":"ontem"}}}', `{"telas":{"poder":{"em":${T0},"tela":{}}}}`]) {
    assert.deepEqual(plain(c.lerRascunho(estranho, T0)), { telas: {}, expirou: false });
  }
});

test('guia: cada colagem diz o que foi lido e o que falta', () => {
  const um = colar([colarPoder()]);
  assert.match(um.aviso, /Poder lido\. Agora a tela de Atributos/);
  assert.equal(um.revisao, undefined);
  const dois = colar([colarAtributos()], um.telas);
  assert.match(dois.aviso, /As duas telas foram lidas/);
  assert.deepEqual(plain(dois.revisao.erros), []);

  // A outra tela primeiro é aceita no passo dela; a repetida substitui a anterior.
  const invertido = colar([colarAtributos()]);
  assert.match(invertido.aviso, /era a tela de Atributos.*Falta o painel Poder/);
  assert.deepEqual(Object.keys(invertido.telas), ['atributos']);
  const repetido = colar([colarPoder(), colarPoder()]);
  assert.match(repetido.aviso, /de novo.*Falta a tela de Atributos/);
  assert.deepEqual(Object.keys(repetido.telas), ['poder']);
  assert.match(colar([colarPoder()], dois.telas).aviso, /Atualizei o painel Poder/);
});

test('guia: colagem errada é recusada na hora e não muda o que já foi lido', () => {
  const { telas } = colar([colarAtributos()]);
  const perfilSemPainel = colarPoder().split('Estatísticas')[0];
  const casos = [
    [colarPoder(BASE, { arena: true }), /aba "Poder de Combate"/],
    [colarPoder(BASE, { arena: true, lingua: 'en' }), /aba "Poder de Combate"/],
    [perfilSemPainel, /painel Poder está fechado.*olho/],
    ['https://exemplo.invalido/receita', /Não reconheci/],
    [colarPoder() + '\nAll skills', /mistura português e inglês/],
    ['   \n ', /Nada foi colado/],
    [colarPoder().replace('Mascote equipado', 'Outra coisa'), /Não li: mascote equipado/],
    [colarPoder().replace('Escudo', 'Outra'), /habilidade de Escudo/],
    [colarPoder().replace('Magia', 'Outra'), /habilidade da arma/],
    [colarPoder().replaceAll('Mago', 'Outra'), /classe/],
    [colarPoder().replace(/Passiva\r\n\r\n[^\r]+/, ''), /Passiva \(painel Poder\)/],
    [colarAtributos(BASE, { celular: true }).replace('9 pontos distribuídos', ''), /pontos em Defesa/]
  ];
  for (const [texto, esperado] of casos) {
    const r = c.receberColagem(telas, texto, T0);
    assert.match(r.erro, esperado);
    assert.deepEqual(plain(r.telas), plain(telas));
  }
});

test('guia: telas que não combinam ficam só com a mais nova', () => {
  const r = colar([colarPoder(), colarAtributos({ ...BASE, level: 80 })]);
  assert.match(r.erro, /não combinam.*copie de novo o painel Poder/);
  assert.deepEqual(Object.keys(r.telas), ['atributos']);
  assert.equal(r.revisao, undefined);
});

test('guia: tela colada há mais de 30 minutos não entra na conta', () => {
  const { telas } = colar([colarPoder()]);
  const r = c.receberColagem(telas, colarAtributos(), T0 + 31 * MIN);
  assert.deepEqual(Object.keys(r.telas), ['atributos']);
  assert.equal(r.revisao, undefined);
});
