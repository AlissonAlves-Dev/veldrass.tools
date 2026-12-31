// Testes do backup, só com dados inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = (file) => readFileSync(new URL('./public/' + file, import.meta.url), 'utf8');
const calcJs = read('calculadora/calc.js');
// snapshot() de verdade, tirado do calc.js, para o teste acompanhar o que a calculadora grava.
const snapshotJs = calcJs.slice(calcJs.indexOf("const STORE="), calcJs.indexOf('const encodeState='))
  .replace(/function applyState\(o\)\{[\s\S]*$/, '');
const c = runInNewContext(
  read('calculadora/data.js') + read('calculadora/calc-core.js') + read('calculadora/boss.js') + snapshotJs + read('backup-core.js') +
  ';({ S, snapshot, bkExportar, bkLer, bkAplicar, bkDesfazer, bkLerDesfazer, bkRevisao, bkAvisosDeAlerta, bkAlertasNoAparelho, bkNomeArquivo, BK_CHAVES, BK_FORA, BK_VERSAO });'
);
// Objetos criados dentro do vm têm outro Object.prototype: copiar antes de comparar.
const plain = (o) => JSON.parse(JSON.stringify(o));

// localStorage de mentira. `falhaEm`: chave cuja gravação falha (armazenamento cheio).
function armazem(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  const a = {
    falhaEm: null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (k === a.falhaEm) throw new Error('cheio'); m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    tudo: () => Object.fromEntries([...m].sort())
  };
  return a;
}

const AGORA = Date.parse('2026-12-29T15:04:00-03:00');
const estado = (troca = {}) => ({ ...plain(c.snapshot()), ...troca });
const BUILDS = [{ name: 'Fortaleza <teste>', data: estado({ level: 90 }) }, { name: 'Antes do link (01/01/2027)', data: estado({ cls: 'archer' }) }];
const PETS = [{ rarity: 'Epic', level: 40, stars: 3, keys: ['attack', 'defense'] }, { rarity: '', level: 1, stars: 0, keys: [] }];
const FORJA = { nivel: 12, falta: '', alvo: 30, extra: 5, estrategia: 'arco', fixoId: 'arco:iron' };
const ALERTAS = { on: true, sound: false, push: true, bosses: ['gorak', 'darius'], leads: [15, 0] };

// Aparelho com tudo preenchido, inclusive o que não entra no arquivo.
const cheio = () => ({
  'veldrass-calc-v1': JSON.stringify(estado({ level: 123, cls: 'warrior' })),
  'veldrass-calc-saves-v1': JSON.stringify(BUILDS),
  'veldrass-pets-v1': JSON.stringify(PETS),
  'veldrass-forja-v1': JSON.stringify(FORJA),
  'veldrass-boss-alerts-v1': JSON.stringify(ALERTAS),
  'veldrass-boss-timer-v1': 'battle',
  'veldrass-boss-alerts-fired-v1': '["gorak:1:0"]',
  'veldrass-calc-undo-v1': JSON.stringify({ quando: 'ontem', data: estado() }),
  'veldrass-calc-import-draft-v1': '{"telas":{}}',
  'veldrass-calc-imported-v1': 'ontem'
});
const arquivoDe = (a) => JSON.stringify(c.bkExportar(a, AGORA).arquivo);
const comDados = (dados, troca = {}) => JSON.stringify({ app: 'veldrass-tools', tipo: 'backup', versao: c.BK_VERSAO, exportadoEm: new Date(AGORA).toISOString(), dados, ...troca });
const lido = (texto) => { const r = c.bkLer(texto); assert.equal(r.erro, undefined); return r.backup; };
const json = (a, k) => JSON.parse(a.getItem(k));

test('backup: ida e volta completa, exportar, limpar, importar e conferir igual', () => {
  const origem = armazem(cheio());
  const texto = arquivoDe(origem);
  const destino = armazem();
  assert.deepEqual(plain(c.bkAplicar(destino, lido(texto), AGORA)), { ok: true });
  Object.keys(c.BK_CHAVES).forEach((chave) => {
    if (chave === 'veldrass-boss-alerts-v1') assert.deepEqual(json(destino, chave), { ...ALERTAS, on: true, push: false });
    else assert.equal(destino.getItem(chave), origem.getItem(chave), chave);
  });
  // Exportar de novo no destino dá o mesmo conteúdo.
  assert.equal(arquivoDe(destino), texto);
});

test('backup: o item alvo continua guardado pelo nome interno, no personagem e nos builds', () => {
  const alvo = estado({ hunt: 'dreadmoor_inner_guard', target: 'captain_sash' });
  const origem = armazem({ 'veldrass-calc-v1': JSON.stringify(alvo), 'veldrass-calc-saves-v1': JSON.stringify([{ name: 'Faixa', data: alvo }]) });
  const destino = armazem();
  assert.deepEqual(plain(c.bkAplicar(destino, lido(arquivoDe(origem)), AGORA)), { ok: true });
  assert.equal(json(destino, 'veldrass-calc-v1').target, 'captain_sash');
  assert.equal(json(destino, 'veldrass-calc-saves-v1')[0].data.target, 'captain_sash');
});

test('backup: só vai no arquivo o que está na lista, e sem a inscrição de push', () => {
  const arquivo = plain(c.bkExportar(armazem(cheio()), AGORA).arquivo);
  assert.deepEqual(Object.keys(arquivo.dados).sort(), Object.keys(c.BK_CHAVES).sort());
  assert.equal('push' in arquivo.dados['veldrass-boss-alerts-v1'], false);
  assert.equal(arquivo.versao, 1);
  assert.equal(arquivo.exportadoEm, '2026-12-29T18:04:00.000Z');
});

test('backup: aparelho sem nada salvo não gera arquivo', () => {
  assert.deepEqual(plain(c.bkExportar(armazem(), AGORA)), { arquivo: null, avisos: [] });
});

test('backup: valor estragado no aparelho fica fora do arquivo, com aviso, sem derrubar o resto', () => {
  const r = plain(c.bkExportar(armazem({
    ...cheio(),
    'veldrass-forja-v1': '{quebrado',
    'veldrass-calc-saves-v1': JSON.stringify([...BUILDS, { name: 'sem dados' }])
  }), AGORA));
  assert.equal('veldrass-forja-v1' in r.arquivo.dados, false);
  assert.equal(r.arquivo.dados['veldrass-calc-saves-v1'].length, 2);
  assert.equal(r.avisos.length, 2);
  assert.equal(c.bkLer(JSON.stringify(r.arquivo)).erro, undefined);
});

test('backup: aceita o registro que a calculadora grava hoje e um registro antigo, com campos a menos', () => {
  lido(comDados({ 'veldrass-calc-v1': estado() }));
  lido(comDados({ 'veldrass-calc-v1': { cls: 'wizard', level: 50, A: { atk: 1, def: 2, hp: 3, pas: 4 }, B: {} } }));
});

test('backup: arquivo que não é backup é recusado', () => {
  ['', 'oi', '{', 'null', '[]', '{"a":1}', comDados({}, { app: 'outro' }), comDados({}, { tipo: 'x' }), comDados({}, { versao: '1' }), ' '.repeat(1000001)]
    .forEach((texto) => assert.match(c.bkLer(texto).erro, /não é um backup/, texto.slice(0, 40)));
});

test('backup: versão mais nova, data ausente e arquivo sem dados são recusados', () => {
  const dados = { 'veldrass-boss-timer-v1': 'entry' };
  assert.match(c.bkLer(comDados(dados, { versao: c.BK_VERSAO + 1 })).erro, /versão mais nova/);
  assert.match(c.bkLer(comDados(dados, { exportadoEm: 'ontem' })).erro, /corrompido/);
  assert.match(c.bkLer(comDados([])).erro, /corrompido/);
  assert.match(c.bkLer(comDados({})).erro, /nenhum dado/);
});

test('backup: chave desconhecida recusa o arquivo inteiro e diz qual é', () => {
  const bom = { 'veldrass-boss-timer-v1': 'entry' };
  assert.match(c.bkLer(comDados({ ...bom, 'veldrass-nova-v1': 1 })).erro, /veldrass-nova-v1/);
  ['veldrass-boss-alerts-fired-v1', 'veldrass-calc-undo-v1', 'constructor'].forEach((k) => assert.match(c.bkLer(comDados({ ...bom, [k]: {} })).erro, /não conhece/, k));
  assert.match(c.bkLer(comDados(bom).replace('"dados":{', '"dados":{"__proto__":{},')).erro, /__proto__/);
});

test('backup: um valor corrompido recusa o arquivo inteiro', () => {
  const casos = {
    'veldrass-calc-v1': [null, 'x', {}, estado({ cls: 'necromante' }), estado({ level: '90' }), estado({ A: 5 }), estado({ petKeys: [1] })],
    'veldrass-calc-saves-v1': [{}, [{ name: 1, data: estado() }], [{ name: 'a', data: {} }]],
    'veldrass-pets-v1': [{}, [{ rarity: 'none' }], [{ rarity: 'Mítico' }], [PETS[0], PETS[0], PETS[0]]],
    'veldrass-forja-v1': [[], { nivel: 'dez' }],
    'veldrass-boss-alerts-v1': [{ on: 'sim' }, { bosses: 'gorak' }],
    'veldrass-boss-timer-v1': ['outro', 1]
  };
  Object.entries(casos).forEach(([chave, valores]) => valores.forEach((valor) => {
    const r = c.bkLer(comDados({ 'veldrass-forja-v1': FORJA, [chave]: valor }));
    assert.match(r.erro || '', new RegExp('corrompido em: .*' + c.BK_CHAVES[chave].nome), chave + ' ' + JSON.stringify(valor).slice(0, 60));
    assert.equal(r.backup, undefined);
  }));
});

test('backup: backup sem algumas chaves não mexe no que o aparelho tem nelas', () => {
  const a = armazem(cheio()), antes = a.tudo();
  c.bkAplicar(a, lido(comDados({ 'veldrass-forja-v1': { ...FORJA, nivel: 40 } })), AGORA);
  const depois = a.tudo();
  delete depois['veldrass-backup-undo-v1'];
  assert.deepEqual(depois, { ...antes, 'veldrass-forja-v1': JSON.stringify({ ...FORJA, nivel: 40 }) });
});

test('backup: restaurar o personagem descarta o desfazer antigo da importação do jogo', () => {
  const a = armazem(cheio());
  c.bkAplicar(a, lido(comDados({ 'veldrass-calc-v1': estado({ level: 7 }) })), AGORA);
  assert.equal(a.getItem('veldrass-calc-undo-v1'), null);
  assert.equal(json(a, 'veldrass-calc-v1').level, 7);
});

test('backup: desfazer devolve o aparelho como estava', () => {
  const origem = armazem({ 'veldrass-calc-v1': JSON.stringify(estado({ level: 5 })), 'veldrass-calc-saves-v1': '[]', 'veldrass-boss-timer-v1': 'entry', 'veldrass-pets-v1': JSON.stringify(PETS) });
  const texto = arquivoDe(origem);
  // Um aparelho com tudo e outro vazio: no vazio, o que foi criado tem de sumir.
  [cheio(), {}].forEach((inicial) => {
    const a = armazem(inicial), antes = a.tudo();
    c.bkAplicar(a, lido(texto), AGORA);
    assert.equal(c.bkLerDesfazer(a).quando, new Date(AGORA).toISOString());
    assert.deepEqual(plain(c.bkDesfazer(a)), { ok: true });
    assert.deepEqual(a.tudo(), antes);
    assert.match(c.bkDesfazer(a).erro, /Não há/);
  });
});

test('backup: se a gravação falhar em qualquer ponto, nada muda', () => {
  const texto = arquivoDe(armazem({ ...cheio(), 'veldrass-calc-v1': JSON.stringify(estado({ level: 1 })), 'veldrass-boss-timer-v1': 'entry' }));
  ['veldrass-backup-undo-v1', ...Object.keys(c.BK_CHAVES)].forEach((chave) => {
    const a = armazem(cheio()), antes = a.tudo();
    a.falhaEm = chave;
    assert.match(c.bkAplicar(a, lido(texto), AGORA).erro, /Nada foi mudado/, chave);
    assert.deepEqual(a.tudo(), antes, chave);
  });
});

test('backup: falha no meio do desfazer mantém o backup aplicado e o desfazer disponível', () => {
  const a = armazem(cheio());
  c.bkAplicar(a, lido(comDados({ 'veldrass-forja-v1': { ...FORJA, nivel: 40 }, 'veldrass-boss-timer-v1': 'entry' })), AGORA);
  const antes = a.tudo();
  a.falhaEm = 'veldrass-boss-timer-v1';
  assert.match(c.bkDesfazer(a).erro, /Nada foi mudado/);
  assert.deepEqual(a.tudo(), antes);
});

// syncPush (alerts.js) inscreve com "on" e "push" ligados e cancela nos outros casos.
const inscreveria = (p) => !!(p && p.on && p.push);

test('backup: importar não inscreve nem cancela notificações, seja qual for o arquivo', () => {
  const aparelhos = [null, { on: false, push: false }, { on: true, push: false }, { on: false, push: true }, { on: true, push: true }];
  aparelhos.forEach((aparelho) => [true, false].forEach((on) => [true, false, undefined].forEach((push) => {
    const a = armazem(aparelho ? { 'veldrass-boss-alerts-v1': JSON.stringify(aparelho) } : {});
    c.bkAplicar(a, lido(comDados({ 'veldrass-boss-alerts-v1': { on, push, bosses: ['azrakar'], leads: [1] } })), AGORA);
    const depois = json(a, 'veldrass-boss-alerts-v1'), caso = JSON.stringify({ aparelho, on, push });
    assert.equal(inscreveria(depois), inscreveria(aparelho), caso);
    assert.deepEqual(depois.bosses, ['azrakar'], caso);
    assert.equal(depois.on, inscreveria(aparelho) || on, caso);
  })));
});

test('backup: desfazer também não inscreve nem cancela, mesmo que o jogador mude a opção depois', () => {
  const texto = comDados({ 'veldrass-boss-alerts-v1': { on: false, bosses: [], leads: [] } });
  // Ligou o aviso com o site fechado depois de importar, em aparelho que antes não tinha alertas, ou tinha sem push.
  [{}, { 'veldrass-boss-alerts-v1': JSON.stringify({ on: false, bosses: ['darius'] }) }].forEach((inicial) => {
    const a = armazem(inicial);
    c.bkAplicar(a, lido(texto), AGORA);
    a.setItem('veldrass-boss-alerts-v1', JSON.stringify({ on: true, push: true, bosses: ['gorak'] }));
    c.bkDesfazer(a);
    assert.equal(inscreveria(json(a, 'veldrass-boss-alerts-v1')), true, JSON.stringify(inicial));
  });
  // O contrário: cancelou depois de importar; desfazer não inscreve de novo.
  const a = armazem({ 'veldrass-boss-alerts-v1': JSON.stringify(ALERTAS) });
  c.bkAplicar(a, lido(texto), AGORA);
  a.setItem('veldrass-boss-alerts-v1', JSON.stringify({ on: false, push: false }));
  c.bkDesfazer(a);
  assert.equal(inscreveria(json(a, 'veldrass-boss-alerts-v1')), false);
});

test('backup: avisos de alerta conforme o aparelho', () => {
  const b = lido(comDados({ 'veldrass-boss-alerts-v1': { on: true, bosses: ['gorak'], leads: [5] } }));
  assert.match(c.bkAvisosDeAlerta(armazem(cheio()), b, 'granted').join(' '), /continua ligado/);
  const novo = c.bkAvisosDeAlerta(armazem(), b, 'default').join(' ');
  assert.match(novo, /não vem no backup/);
  assert.match(novo, /Testar alerta/);
  assert.equal(c.bkAvisosDeAlerta(armazem(), lido(comDados({ 'veldrass-forja-v1': FORJA })), 'default').length, 0);
});

test('backup: a revisão lista o que vem, o que fica e os builds que vão sair', () => {
  const b = lido(comDados({ 'veldrass-calc-v1': estado({ level: 7, cls: 'archer' }), 'veldrass-calc-saves-v1': [BUILDS[0]] }));
  const r = plain(c.bkRevisao(armazem(cheio()), b));
  assert.deepEqual(r.somem, ['Antes do link (01/01/2027)']);
  const por = Object.fromEntries(r.linhas.map((l) => [l.nome, l]));
  assert.match(por['Personagem'].backup, /^Arqueiro, nível 7/);
  assert.match(por['Personagem'].aqui, /^Guerreiro, nível 123/);
  assert.equal(por['Forja'].vem, false);
  // O que não vem e não existe aqui nem aparece.
  assert.equal(c.bkRevisao(armazem(), b).linhas.length, 2);
});

test('backup: nome do arquivo com data e hora do aparelho', () => {
  const d = new Date(2026, 0, 5, 9, 7);
  assert.equal(c.bkNomeArquivo(d.getTime()), 'veldrass-backup-2026-01-05-0907.json');
});

// Trava para o futuro: chave nova precisa de decisão (entra no backup ou fica no aparelho).
test('backup: toda chave de armazenamento do site está em BK_CHAVES ou em BK_FORA', () => {
  const dir = new URL('./public/', import.meta.url);
  const usadas = new Set();
  readdirSync(dir, { recursive: true }).filter((f) => /\.(js|html)$/.test(f)).forEach((f) => {
    for (const [, chave] of read(f.replaceAll('\\', '/')).matchAll(/['"`](veldrass-[a-z0-9-]*[a-z0-9])['"`]/g)) usadas.add(chave);
  });
  usadas.delete('veldrass-tools'); // marca do arquivo de backup, não é chave
  const conhecidas = [...Object.keys(c.BK_CHAVES), ...Object.keys(c.BK_FORA)];
  assert.deepEqual([...usadas].filter((k) => !conhecidas.includes(k)), []);
  assert.deepEqual(conhecidas.filter((k) => !usadas.has(k)), []);
  assert.equal(Object.keys(c.BK_CHAVES).some((k) => k in c.BK_FORA), false);
});
