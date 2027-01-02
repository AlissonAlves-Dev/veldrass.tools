// Gera os dados das ferramentas a partir do código do Veldrass. O jogo é privado: é preciso ter uma cópia dele ou acesso.
// Uso (na pasta do projeto):
//   node ferramentas/gerar-dados.mjs --jogo <pasta do clone do jogo>
//   com a variável VELDRASS_REPO=dono/nome, `npm run dados` lê o repositório pelo gh
//   --conferir: só compara o jogo com os arquivos atuais, sem gravar nada (sai com erro se houver diferença)
// Nada do jogo é executado: os arquivos são lidos como texto.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { parsePhp } from './phpparse.mjs';

export const RAIZ = fileURLToPath(new URL('../', import.meta.url));
export const DATA_JS = 'public/calculadora/data.js';
export const BOSS_JS = 'public/calculadora/boss.js';
export const FORJA_JS = 'public/forja/data.js';
export const META = 'paginas/dados-jogo.json';
export const ESPERADO = { cacadas: 8, monstros: 24, bosses: 5, comidas: 12 };
// Caçadas iniciais, que a calculadora não oferece. Uma caçada nova no jogo entra na lista e a contagem acusa.
export const CACADAS_FORA = ['greenfall_sewers', 'greenfall_outskirts', 'blackwood_frontier', 'oakridge_forest_hunt'];

const FONTES = { game: 'config/game.php', pets: 'config/pets.php', i18n: 'resources/js/spa/lib/i18n.ts', env: '.env.example' };
// A "versão do código do jogo" é o último commit que mexeu nas regras. Nomes e .env.example não contam.
const VERSAO_DE = [FONTES.game, FONTES.pets];
const INICIO = '// <gerado> por ferramentas/gerar-dados.mjs a partir do código do jogo: não edite à mão; rode `npm run dados`.';
const FIM = '// </gerado>';
const BLOCO = /^\/\/ <gerado>.*\n[\s\S]*?^\/\/ <\/gerado>\n/gm;
const CABECALHO_FORJA = '// Gerado por ferramentas/gerar-dados.mjs a partir do código do jogo. Não edite à mão; rode `npm run dados`.';
// A forja é um módulo: a página importa FORJA dele. O vm, que avalia os dados aqui, não aceita a linha de export.
const EXPORTA_FORJA = 'export { FORJA };\n';

const semCR = (texto) => texto.replace(/\r\n/g, '\n');
const lerDe = (raiz) => (arquivo) => semCR(readFileSync(join(raiz, arquivo), 'utf8'));
const puro = (valor) => JSON.parse(JSON.stringify(valor)); // tira os objetos do contexto do vm
const avaliarJs = (codigo, nomes) => puro(runInNewContext(`${codigo}\n;({ ${nomes} })`));

// ---------- o trecho gerado de cada arquivo ----------
export function partes(arquivo, texto) {
  const achados = texto.match(BLOCO);
  if (achados?.length !== 1) throw new Error(`${arquivo} precisa ter um, e só um, bloco entre as marcas // <gerado> e // </gerado>.`);
  const inicio = texto.indexOf(achados[0]);
  return { antes: texto.slice(0, inicio), bloco: achados[0], depois: texto.slice(inicio + achados[0].length) };
}
// Hash do que o gerador escreveu: o bloco, ou o arquivo inteiro na forja. CRLF e LF dão o mesmo resultado.
export function hashGerado(arquivo, texto) {
  const gerado = arquivo === FORJA_JS ? semCR(texto) : partes(arquivo, semCR(texto)).bloco;
  return createHash('sha256').update(gerado).digest('hex');
}
const trocarBloco = (arquivo, texto, linhas) => {
  const { antes, depois } = partes(arquivo, texto);
  return antes + [INICIO, ...linhas, FIM, ''].join('\n') + depois;
};

// ---------- leitura do jogo ----------
const executar = (programa, args) => execFileSync(programa, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
// Data no fuso de Brasília, em AAAA-MM-DD.
const dia = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso));
const maisNovo = (linhas) => linhas.map((linha) => linha.trim().split(' ')).sort((a, b) => Date.parse(b[1]) - Date.parse(a[1]))[0];

// De um clone: usa o que está commitado (HEAD), não o que foi mexido na pasta.
export function lerDaPasta(pasta) {
  const git = (...args) => executar('git', ['-C', pasta, ...args]);
  // Sem o histórico, o git diria que as regras mudaram no último commit baixado, e a data sairia errada.
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true') throw new Error(`${pasta} é um clone raso: rode "git fetch --unshallow" nele`);
  const [commit, quando] = maisNovo([git('log', '-1', '--format=%H %cI', 'HEAD', '--', ...VERSAO_DE)]);
  const textos = Object.fromEntries(Object.entries(FONTES).map(([nome, caminho]) => [nome, semCR(git('show', `HEAD:${caminho}`))]));
  return { textos, commit, data: dia(quando) };
}
export function lerDoRepo(repo) {
  const gh = (url, ...args) => executar('gh', ['api', `repos/${repo}/${url}`, ...args]);
  const ref = gh('commits/HEAD', '--jq', '.sha').trim();
  const [commit, quando] = maisNovo(VERSAO_DE.map((caminho) =>
    gh(`commits?path=${caminho}&sha=${ref}&per_page=1`, '--jq', '.[0] | .sha + " " + .commit.committer.date')));
  const textos = Object.fromEntries(Object.entries(FONTES).map(([nome, caminho]) =>
    [nome, semCR(gh(`contents/${caminho}?ref=${ref}`, '-H', 'Accept: application/vnd.github.raw'))]));
  return { textos, commit, data: dia(quando) };
}

// ---------- nomes em português ----------
// Conteúdo do objeto `chave: { ... }` do i18n.ts. Havendo mais de um, vale o menos recuado.
function dentroDe(texto, chave) {
  const [achado] = [...texto.matchAll(new RegExp(`^( *)'?${chave}'?: \\{\n`, 'gm'))].sort((a, b) => a[1].length - b[1].length);
  if (!achado) throw new Error(`${FONTES.i18n}: não achei o bloco "${chave}"`);
  const resto = texto.slice(achado.index + achado[0].length);
  return resto.slice(0, resto.search(new RegExp(`^${achado[1]}\\}`, 'm')));
}
// Os nomes que o próprio jogo mostra. Só o bloco pt-BR é lido: sem tradução não há nome, nunca cai para o inglês.
export function nomesPt(i18n) {
  const pt = dentroDe(i18n, 'pt-BR'), cacada = dentroDe(pt, 'hunt');
  const blocos = { item: dentroDe(dentroDe(pt, 'inventoryUi'), 'items'), monstro: dentroDe(cacada, 'monsters'), 'caçada': dentroDe(cacada, 'names') };
  return (tipo, chave) => {
    // Aceita `chave: 'Nome'` e `chave: { name: 'Nome', ... }`, com aspas simples ou duplas.
    const achado = blocos[tipo].match(new RegExp(`^ *${chave}:\\s*(?:\\{\\s*name:\\s*)?(['"])((?:\\\\.|(?!\\1)[^\\\\\\n])*)\\1`, 'm'));
    return achado?.[2].replace(/\\(.)/g, '$1');
  };
}
// As tabelas NAMES, HUNTNAMES e ITEMNAMES da calculadora. Sem nome no jogo, a chave fica sem valor e a validação recusa.
function nomesDaCalculadora(DATA, nome) {
  const tabelaDe = (tipo, chaves) => Object.fromEntries(chaves.map((chave) => [chave, nome(tipo, chave)]));
  return {
    NAMES: tabelaDe('monstro', Object.keys(DATA.monsters)),
    HUNTNAMES: tabelaDe('caçada', Object.keys(DATA.hunts)),
    ITEMNAMES: tabelaDe('item', dropsDe(DATA))
  };
}
const dropsDe = (DATA) => [...new Set(Object.values(DATA.monsters).flatMap((m) => (m.drops ?? []).map((d) => d.key)))];

// ---------- calculadora: caçadas e monstros ----------
function item(g, chave, onde) {
  const achado = g.items?.[chave];
  if (!achado) throw new Error(`${onde}: o item "${chave}" não existe no jogo`);
  return achado;
}
export function extrairCalculadora(g) {
  const hunts = {}, usados = new Set();
  for (const [chave, h] of Object.entries(g.hunts).filter(([chave]) => !CACADAS_FORA.includes(chave))) {
    const nivel = h.recommended_hunting_level_min;
    hunts[chave] = { weights: h.monster_weights, name: h.name, location: h.location_key, ...(nivel > 1 ? { minHunting: nivel } : {}), huntXp: h.hunting_experience_per_monster };
    Object.keys(h.monster_weights ?? {}).forEach((m) => {
      if (!g.monsters[m]) throw new Error(`caçada ${chave}: o monstro "${m}" não existe no jogo`);
      usados.add(m);
    });
  }
  const monsters = {};
  for (const [chave, m] of Object.entries(g.monsters).filter(([chave]) => usados.has(chave))) {
    monsters[chave] = {
      drops: (m.drops ?? []).map((d) => ({ key: d.item_key, chance: d.chance, value: item(g, d.item_key, `monstro ${chave}`).value ?? 0 })),
      name: m.name, level: m.level, hp: m.hp, attack: m.attack,
      ...(m.poison_damage === undefined ? {} : { poison: m.poison_damage }),
      xp: m.experience, gold: { chance: m.gold?.chance, min: m.gold?.min, max: m.gold?.max }
    };
  }
  return { hunts, monsters };
}

// ---------- world bosses e comidas (sem os nomes em português, que ficam à mão no boss.js) ----------
const EFEITOS = { poison: 'Veneno', fire: 'Fogo' };
export function extrairBoss(g) {
  const minutos = new Set(), BOSSES = {};
  for (const [chave, b] of Object.entries(g.world_bosses)) {
    const combate = b.combat ?? {};
    const novas = Object.keys(combate).filter((k) => !['enabled', 'basic_attack', 'area_attack', ...Object.keys(EFEITOS)].includes(k));
    if (novas.length) throw new Error(`boss ${chave}: mecânica de combate que a calculadora não modela: ${novas.join(', ')}`);
    minutos.add(b.battle_duration_minutes);
    const basico = combate.basic_attack ?? {}, area = combate.area_attack;
    const boss = { level: b.level, maxHp: b.max_hp, basic: { target: basico.target, ms: basico.interval_milliseconds, dmg: basico.damage } };
    if (area && area.enabled !== false) boss.area = { ms: area.interval_milliseconds, dmg: area.damage };
    const efeitos = Object.keys(EFEITOS).filter((k) => combate[k] && combate[k].enabled !== false);
    if (efeitos.length > 1) throw new Error(`boss ${chave}: mais de um efeito (${efeitos.join(', ')}); a calculadora modela um`);
    for (const k of efeitos) {
      const e = combate[k];
      boss.effect = { tipo: EFEITOS[k], chance: e.chance, dmg: e.damage, ms: e.interval_milliseconds, sec: e.duration_seconds };
    }
    BOSSES[chave] = boss;
  }
  if (minutos.size !== 1) throw new Error(`os bosses têm durações de batalha diferentes (${[...minutos].join(', ')} min); a calculadora usa uma só`);
  const FOODS = Object.fromEntries(Object.entries(g.items)
    .filter(([, i]) => i?.type === 'food')
    .map(([chave, i]) => [chave, { heal: i.stats?.heal }])
    .sort((a, b) => a[1].heal - b[1].heal));
  return { BOSS_BATTLE_SEC: [...minutos][0] * 60, BOSSES, FOODS };
}

// ---------- forja ----------
export function extrairForja(g, i18n, env) {
  // ForgeService usa config('game.activities.max_duration_hours'): o servidor define ACTIVITY_MAX_HOURS, como no .env.example.
  const horas = Number(env.match(/^ACTIVITY_MAX_HOURS=(\d+)/m)?.[1]);
  if (!horas) throw new Error(`${FONTES.env}: não achei ACTIVITY_MAX_HOURS`);
  const nome = nomesPt(i18n);
  const ptNome = (k) => {
    const achado = nome('item', k);
    if (!achado) throw new Error('item sem nome em português no jogo: ' + k);
    return achado;
  };
  const METAIS = ['copper', 'iron', 'silver', 'platinum', 'cobalt', 'mithril', 'adamantine', 'darksteel', 'demonsteel', 'voidsteel', 'gold'];
  const metais = Object.fromEntries(METAIS.map((m) => [m, ptNome(m + '_ore').replace(/^Minério de /, '')]));

  const forja = Object.entries(g.recipes).filter(([, r]) => !r.skill_key || r.skill_key === 'forge');
  const barras = {}, itens = {}, grupos = {};
  const valor = (k) => item(g, k, 'forja').value ?? 0;
  const usa = (k, q) => { itens[k] = [ptNome(k), valor(k)]; return [k, q]; };
  for (const [, r] of forja.filter(([, r]) => r.category === 'metals')) {
    const metal = r.result.item_key.replace('_bar', '');
    barras[r.result.item_key] = { metal, nivel: r.forge_level, xp: r.xp, s: r.duration_seconds, m: r.materials.map((m) => usa(m.item_key, m.quantity)) };
    itens[r.result.item_key] = [ptNome(r.result.item_key), valor(r.result.item_key)];
  }
  // Peças sem drop de monstro, sem receita especial e sem versão lendária. Espada/escudo e arco/cajado de um mesmo metal têm os mesmos números.
  const TIPOS = { swords: 'espada', shields: 'espada', bows: 'arco', staffs: 'arco' };
  for (const [k, r] of forja) {
    const tipo = TIPOS[r.category]; if (!tipo || k.includes('legendary')) continue;
    const metal = r.materials.map((m) => m.item_key.replace('_bar', '')).find((m) => barras[m + '_bar']);
    const mats = r.materials.map((m) => usa(m.item_key, m.quantity));
    const id = tipo + ':' + metal, atual = grupos[id];
    const nova = { id, tipo, metal, nivel: r.forge_level, xp: r.xp, s: r.duration_seconds, m: mats, v: valor(r.result.item_key), ex: [ptNome(r.result.item_key)] };
    if (!atual) { grupos[id] = nova; continue; }
    const mesma = atual.nivel === nova.nivel && atual.xp === nova.xp && atual.s === nova.s && JSON.stringify(atual.m) === JSON.stringify(nova.m) && atual.v === nova.v;
    if (!mesma) throw new Error('receitas de ' + id + ' deixaram de ter os mesmos números: ' + k);
    atual.ex.push(ptNome(r.result.item_key));
  }
  for (const [k, r] of forja.filter(([k, r]) => r.category === 'tools' && /^forge_stone_/.test(k))) {
    const id = 'pedra:' + k.replace('forge_', ''), mats = r.materials.map((m) => usa(m.item_key, m.quantity));
    grupos[id] = { id, tipo: 'pedra', metal: '', nivel: r.forge_level, xp: r.xp, s: r.duration_seconds, m: mats, v: valor(r.result.item_key), ex: [ptNome(r.result.item_key)] };
  }
  // Ferramentas de pedra repetem os mesmos números: guarda só uma.
  const pedras = Object.values(grupos).filter((x) => x.tipo === 'pedra');
  for (const p of pedras.slice(1)) { const a = pedras[0]; if (a.xp !== p.xp || a.s !== p.s || JSON.stringify(a.m) !== JSON.stringify(p.m)) continue; a.ex.push(...p.ex); delete grupos[p.id]; }
  return { metais, curva: g.progression.skill_curve, sessaoMaxHoras: horas, itens, barras, metodos: Object.values(grupos).sort((a, b) => a.nivel - b.nivel || a.id.localeCompare(b.id)) };
}

// ---------- validação do formato ----------
// Recebe os dados prontos (gerados agora ou lidos dos arquivos) e devolve a lista de problemas.
export function validar({ DATA, NAMES, HUNTNAMES, ITEMNAMES, BOSS_BATTLE_SEC, BOSSES, FOODS, FORJA }) {
  const erros = [];
  const numero = (onde, v, max = Infinity) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) erros.push(`${onde}: número ausente ou inválido (${v})`);
    else if (v < 0) erros.push(`${onde}: número negativo (${v})`);
    else if (v > max) erros.push(`${onde}: ${v} passa de ${max}`);
  };
  const chance = (onde, v) => numero(onde, v, 1);
  // Os nomes vão para o HTML das páginas como estão.
  const texto = (onde, v) => {
    if (typeof v !== 'string' || !v.trim()) erros.push(`${onde}: sem nome`);
    else if (/[<>]/.test(v)) erros.push(`${onde}: nome com < ou > (${v})`);
  };
  const traduzido = (onde, chave, v) => {
    if (!v) erros.push(`${onde}: sem nome em português no jogo`);
    else texto(onde, v);
    if (v === chave) erros.push(`${onde}: o nome é o interno`);
  };
  const contar = (nome, objeto, esperado) => {
    const n = Object.keys(objeto ?? {}).length;
    if (n !== esperado) erros.push(`${nome}: ${n}, esperado ${esperado}`);
  };

  contar('caçadas', DATA.hunts, ESPERADO.cacadas);
  contar('monstros', DATA.monsters, ESPERADO.monstros);
  contar('bosses', BOSSES, ESPERADO.bosses);
  contar('comidas', FOODS, ESPERADO.comidas);

  for (const [k, h] of Object.entries(DATA.hunts)) {
    texto(`caçada ${k}`, h.name);
    traduzido(`caçada ${k}`, k, HUNTNAMES?.[k]);
    numero(`caçada ${k} huntXp`, h.huntXp);
    if ('minHunting' in h) numero(`caçada ${k} minHunting`, h.minHunting);
    if (!Object.keys(h.weights ?? {}).length) erros.push(`caçada ${k}: sem monstros`);
    for (const [m, peso] of Object.entries(h.weights ?? {})) {
      numero(`caçada ${k} peso de ${m}`, peso);
      if (!DATA.monsters[m]) erros.push(`caçada ${k}: monstro ${m} sem dados`);
    }
  }
  for (const [k, m] of Object.entries(DATA.monsters)) {
    traduzido(`monstro ${k}`, k, NAMES?.[k]);
    for (const campo of ['level', 'hp', 'attack', 'xp']) numero(`monstro ${k} ${campo}`, m[campo]);
    if ('poison' in m) numero(`monstro ${k} poison`, m.poison);
    chance(`monstro ${k} chance de ouro`, m.gold?.chance);
    numero(`monstro ${k} ouro mínimo`, m.gold?.min);
    numero(`monstro ${k} ouro máximo`, m.gold?.max);
    if (!Array.isArray(m.drops)) { erros.push(`monstro ${k}: sem lista de drops`); continue; }
    for (const d of m.drops) {
      texto(`monstro ${k} drop`, d.key);
      chance(`monstro ${k} chance de ${d.key}`, d.chance);
      numero(`monstro ${k} valor de ${d.key}`, d.value);
    }
  }
  for (const k of dropsDe(DATA)) traduzido(`item ${k}`, k, ITEMNAMES?.[k]);
  numero('duração da batalha', BOSS_BATTLE_SEC);
  for (const [k, b] of Object.entries(BOSSES)) {
    texto(`boss ${k}`, b.name);
    numero(`boss ${k} level`, b.level);
    numero(`boss ${k} maxHp`, b.maxHp);
    if (!['all', 'single'].includes(b.basic?.target)) erros.push(`boss ${k}: alvo desconhecido (${b.basic?.target})`);
    for (const golpe of ['basic', 'area']) {
      if (golpe === 'area' && !b.area) continue;
      numero(`boss ${k} ${golpe} intervalo`, b[golpe]?.ms);
      numero(`boss ${k} ${golpe} dano`, b[golpe]?.dmg);
    }
    if (b.effect) {
      chance(`boss ${k} chance do efeito`, b.effect.chance);
      for (const campo of ['dmg', 'ms', 'sec']) numero(`boss ${k} efeito ${campo}`, b.effect[campo]);
    }
  }
  for (const [k, f] of Object.entries(FOODS)) { texto(`comida ${k}`, f.name); numero(`comida ${k} cura`, f.heal); }

  numero('forja: base da curva', FORJA.curva?.base);
  numero('forja: multiplicador da curva', FORJA.curva?.multiplier);
  numero('forja: horas por sessão', FORJA.sessaoMaxHoras);
  for (const [k, v] of Object.entries(FORJA.itens ?? {})) { texto(`forja item ${k}`, v[0]); numero(`forja item ${k} valor`, v[1]); }
  const receitas = [...Object.entries(FORJA.barras ?? {}), ...(FORJA.metodos ?? []).map((m) => [m.id, m])];
  if (!Object.keys(FORJA.barras ?? {}).length || !FORJA.metodos?.length) erros.push('forja: sem barras ou sem métodos');
  for (const [k, r] of receitas) {
    for (const campo of ['nivel', 'xp', 's']) numero(`forja ${k} ${campo}`, r[campo]);
    for (const [material, q] of r.m ?? []) {
      numero(`forja ${k} quantidade de ${material}`, q);
      if (!FORJA.itens?.[material]) erros.push(`forja ${k}: material ${material} sem item`);
    }
  }
  return erros;
}

// Os dados como os arquivos os entregam ao navegador.
export function avaliar(ler) {
  return {
    ...avaliarJs(ler(DATA_JS), 'DATA, NAMES, HUNTNAMES, ITEMNAMES'),
    ...avaliarJs('const S = {}, deepFreeze = () => {};\n' + ler(BOSS_JS), 'BOSS_BATTLE_SEC, BOSSES, FOODS'),
    ...avaliarJs(ler(FORJA_JS).replace(EXPORTA_FORJA, ''), 'FORJA')
  };
}

// ---------- montagem ----------
// Literal JavaScript curto, no estilo do boss.js. Os nomes viram referência à tabela escrita à mão.
const js = (v) => typeof v === 'string' ? `'${v.replace(/[\\']/g, '\\$&')}'`
  : v && typeof v === 'object' ? `{${Object.entries(v).map(([k, x]) => `${k}:${js(x)}`).join(', ')}}` : String(v);
const tabela = (nome, nomes, objetos) => [
  `const ${nome} = {`,
  Object.entries(objetos).map(([chave, valor]) => `  ${chave}: {name:${nomes}.${chave}, ${js(valor).slice(1)}`).join(',\n'),
  '};'
];

// Devolve o conteúdo que cada arquivo deve ter. Não grava nada; para com erro se algo não passar na validação.
export function montar(fontes, raiz = RAIZ) {
  const ler = lerDe(raiz);
  const g = parsePhp(fontes.textos.game);
  const DATA = extrairCalculadora(g);
  const nomes = nomesDaCalculadora(DATA, nomesPt(fontes.textos.i18n));
  const boss = extrairBoss(g);
  const FORJA = extrairForja(g, fontes.textos.i18n, fontes.textos.env);

  const dataAtual = ler(DATA_JS), bossAtual = ler(BOSS_JS);
  const gerados = new Map([
    [DATA_JS, trocarBloco(DATA_JS, dataAtual, Object.entries({ DATA, ...nomes }).map(([nome, valor]) => `const ${nome} = ${JSON.stringify(valor)};`))],
    [BOSS_JS, trocarBloco(BOSS_JS, bossAtual, [
      `const BOSS_BATTLE_SEC = ${boss.BOSS_BATTLE_SEC}; // battle_duration_minutes = ${boss.BOSS_BATTLE_SEC / 60} para todos os bosses`,
      ...tabela('BOSSES', 'BOSS_NAMES', boss.BOSSES),
      ...tabela('FOODS', 'FOOD_NAMES', boss.FOODS)
    ])],
    [FORJA_JS, `${CABECALHO_FORJA}\nconst FORJA = ${JSON.stringify(FORJA)};\n${EXPORTA_FORJA}`]
  ]);

  // Os nomes dos bosses e das comidas são escritos à mão no boss.js, antes do bloco.
  const { BOSS_NAMES, FOOD_NAMES } = avaliarJs(partes(BOSS_JS, bossAtual).antes, 'BOSS_NAMES, FOOD_NAMES');
  const comNomes = (objetos, nomes) => Object.fromEntries(Object.entries(objetos).map(([k, v]) => [k, { name: nomes[k], ...v }]));
  const erros = validar({ DATA, ...nomes, BOSS_BATTLE_SEC: boss.BOSS_BATTLE_SEC, BOSSES: comNomes(boss.BOSSES, BOSS_NAMES), FOODS: comNomes(boss.FOODS, FOOD_NAMES), FORJA });
  if (erros.length) throw new Error('Dados recusados (nomes de bosses e comidas são escritos à mão no boss.js; os outros vêm do jogo):\n  ' + erros.join('\n  '));

  const blocos = Object.fromEntries([...gerados].map(([arquivo, conteudo]) => [arquivo, hashGerado(arquivo, conteudo)]));
  gerados.set(META, JSON.stringify({ data: fontes.data, commit: fontes.commit, blocos }, null, 2) + '\n');
  return gerados;
}

// Grava só o que mudou e devolve a lista.
export function gerar(fontes, raiz = RAIZ) {
  const mudados = [];
  for (const [arquivo, conteudo] of montar(fontes, raiz)) {
    let atual = null;
    try { atual = lerDe(raiz)(arquivo); } catch (erro) { if (erro.code !== 'ENOENT') throw erro; }
    if (atual === conteudo) continue;
    writeFileSync(join(raiz, arquivo), conteudo);
    mudados.push(arquivo);
  }
  return mudados;
}

// ---------- conferência ----------
function comparar(antes, depois, caminho, saida) {
  if (antes && depois && typeof antes === 'object' && typeof depois === 'object') {
    for (const k of new Set([...Object.keys(antes), ...Object.keys(depois)])) comparar(antes[k], depois[k], `${caminho}.${k}`, saida);
  } else if (antes !== depois) saida.push(`${caminho}: aqui ${JSON.stringify(antes)}, no jogo ${JSON.stringify(depois)}`);
}
export function conferir(fontes, raiz = RAIZ) {
  const ler = lerDe(raiz), gerados = montar(fontes, raiz), diferencas = [];
  const atual = avaliar(ler), novo = avaliar((arquivo) => gerados.get(arquivo));
  for (const nome of ['DATA', 'NAMES', 'HUNTNAMES', 'ITEMNAMES', 'BOSS_BATTLE_SEC', 'BOSSES', 'FOODS', 'FORJA']) comparar(atual[nome], novo[nome], nome, diferencas);
  if (!diferencas.length) {
    for (const arquivo of [DATA_JS, BOSS_JS, FORJA_JS]) {
      if (hashGerado(arquivo, ler(arquivo)) !== hashGerado(arquivo, gerados.get(arquivo))) diferencas.push(`${arquivo}: os valores conferem, mas o texto gerado difere (rode o gerador)`);
    }
  }
  // Regra do pet que está escrita à mão no calc-core.js.
  const noJogo = fontes.textos.pets.match(/'damage_reduction_percent'\s*=>\s*(\d+)/)?.[1];
  const aqui = ler('public/calculadora/calc-core.js').match(/PET_DAMAGE_REDUCTION_PERCENT = (\d+)/)?.[1];
  if (noJogo !== aqui) diferencas.push(`calc-core.js PET_DAMAGE_REDUCTION_PERCENT: aqui ${aqui}, no jogo ${noJogo}`);
  return diferencas;
}

// ---------- linha de comando ----------
function principal(args) {
  let pasta = null, soConferir = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--conferir') soConferir = true;
    else if (args[i] === '--jogo' && args[i + 1]) pasta = args[++i];
    else throw new Error(`argumento desconhecido: ${args[i]} (use --jogo <pasta> e/ou --conferir)`);
  }
  const repo = process.env.VELDRASS_REPO;
  if (!pasta && !repo) throw new Error('diga de onde ler o jogo: --jogo <pasta do clone> ou a variável VELDRASS_REPO=dono/nome');
  const fontes = pasta ? lerDaPasta(pasta) : lerDoRepo(repo);
  console.log(`Código do jogo: versão de ${fontes.data} (${fontes.commit.slice(0, 7)}).`);

  if (soConferir) {
    const diferencas = conferir(fontes);
    console.log(diferencas.length ? 'DIFERENÇAS:\n  ' + diferencas.join('\n  ') : 'Os dados conferem com o jogo.');
    if (diferencas.length) process.exitCode = 1;
    return;
  }
  const mudados = gerar(fontes);
  console.log(mudados.length ? `Gravado: ${mudados.join(', ')}\nAgora rode: npm run paginas` : 'Dados já em dia.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { principal(process.argv.slice(2)); } catch (erro) { console.error('Erro: ' + erro.message); process.exitCode = 1; }
}
