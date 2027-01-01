// Ordem, filtro e agenda do Boss Watch: as contas de watch-core.js e a tela de app.js com um documento falso.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const ler = (nome) => readFileSync(new URL('./public/' + nome, import.meta.url), 'utf8');
const nucleo = ['bosses.js', 'boss-core.js', 'watch/watch-core.js'].map(ler).join('\n;\n');
const tela = nucleo + '\n;\n' + ['watch/agenda-core.js', 'alerts.js', 'app.js'].map(ler).join('\n;\n');
const c = runInNewContext(nucleo + ';({ bosses, getBossState, pickFeatured, parseView, orderStates, filterNotice, CYCLE_DURATION });');

const MIN = 60000;
const NIVEIS = [10, 20, 30, 45, 70];
const IDS = ['darius', 'gorak', 'varkhan', 'morvanna', 'azrakar'];
// 31/12/2026 às 17:33: ninguém em entrada; Morvanna abre às 18:10.
const HORA = Date.parse('2026-12-31T17:33:20-03:00');
const POR_SURGIMENTO = ['morvanna', 'darius', 'azrakar', 'gorak', 'varkhan'];
const estados = (agora) => c.bosses.map((boss) => ({ boss, state: c.getBossState(boss, agora) }));
const plano = (v) => JSON.parse(JSON.stringify(v));

test('ordem: o salvo é conferido e o que não serve volta ao padrão', () => {
  for (const ruim of [null, '', 'x', '"level"', '[]', '{"order":"outra","hidden":"10"}']) {
    assert.deepEqual(plano(c.parseView(ruim, NIVEIS)), { order: 'spawn', hidden: [] }, String(ruim));
  }
  assert.deepEqual(plano(c.parseView('{"order":"level","hidden":[70,99,"10",20]}', NIVEIS)), { order: 'level', hidden: [20, 70] });
});

test('ordem: por nível é a de bosses.js; por surgimento começa no boss do destaque', () => {
  for (let minuto = 0; minuto < 490; minuto++) {
    const agora = HORA + minuto * MIN;
    const lista = estados(agora);
    assert.deepEqual(plano(c.orderStates(lista, 'level').map((e) => e.boss.id)), IDS);

    const ordem = c.orderStates(lista, 'spawn');
    assert.equal(ordem[0].boss.id, c.pickFeatured(lista).boss.id);
    const fases = ordem.map((e) => e.state.phase);
    if (fases.includes('entry')) assert.equal(fases[0], 'entry');
    if (fases.includes('battle')) assert.equal(fases.at(-1), 'battle');
    const esperando = ordem.filter((e) => e.state.phase === 'wait').map((e) => e.state.nextSpawn);
    assert.deepEqual(plano(esperando), plano([...esperando].sort((a, b) => a - b)));
  }
});

test('ordem: não mexe na lista recebida', () => {
  const lista = estados(HORA);
  c.orderStates(lista, 'spawn');
  assert.deepEqual(plano(lista.map((e) => e.boss.id)), IDS);
});

test('filtro: avisa só do que está escondido com alerta ligado', () => {
  const alertas = { on: true, bosses: ['darius', 'gorak', 'morvanna'] };
  const aviso = (escondidos, prefs = alertas) => plano(c.filterNotice(c.bosses, escondidos, prefs));
  assert.equal(aviso([]), null);
  assert.equal(aviso([30, 70]), null); // escondidos sem alerta
  assert.equal(aviso([10], { ...alertas, on: false }), null); // alertas desligados
  assert.deepEqual(aviso([10, 30]), { text: 'Darius está escondido e com aviso ligado.', label: 'Mostrar', show: [10] });
  assert.equal(aviso([10, 20]).text, 'Darius e Gorak estão escondidos e com aviso ligado.');
  assert.equal(aviso([10, 20, 45]).text, 'Darius, Gorak e Morvanna estão escondidos e com aviso ligado.');
});

test('filtro: com todos os níveis desligados, oferece mostrar todos', () => {
  assert.deepEqual(plano(c.filterNotice(c.bosses, NIVEIS, { on: false, bosses: [] })),
    { text: 'Nenhum nível marcado.', label: 'Mostrar todos', show: NIVEIS });
  assert.equal(c.filterNotice(c.bosses, NIVEIS, { on: true, bosses: ['azrakar'] }).text,
    'Nenhum nível marcado. Azrakar está escondido e com aviso ligado.');
});

// ---------- a tela ----------

// Só o que app.js e alerts.js usam do documento.
function documento() {
  const porId = new Map();
  const doc = { activeElement: null, title: '', addEventListener: () => {} };
  const novo = (id = '') => {
    const ouvintes = {}, dentro = new Map();
    const el = {
      children: [], parentElement: null, dataset: {}, style: {}, atributos: {}, movidos: 0,
      textContent: '', className: '', value: '', checked: false, hidden: false,
      classList: {
        nomes: new Set(),
        add(n) { this.nomes.add(n); }, remove(n) { this.nomes.delete(n); },
        toggle(n, liga) { if (liga) this.nomes.add(n); else this.nomes.delete(n); }
      },
      get id() { return id; },
      set id(valor) { id = valor; porId.set(valor, el); },
      // Cria só o que tem id, como os cards da grade; o resto fica guardado em `html`.
      set innerHTML(html) {
        el.html = html;
        el.children = [];
        for (const [, filho] of html.matchAll(/id="([^"]+)"/g)) { const e = novo(); e.id = filho; el.appendChild(e); }
      },
      // Como no navegador: tirar um elemento do lugar tira o foco de dentro dele.
      appendChild(filho) {
        if (filho.parentElement) {
          if (filho.contains(doc.activeElement)) doc.activeElement = null;
          const irmaos = filho.parentElement.children;
          irmaos.splice(irmaos.indexOf(filho), 1);
          el.movidos++;
        }
        filho.parentElement = el;
        el.children.push(filho);
        return filho;
      },
      insertBefore(filho, referencia) {
        if (!referencia) return el.appendChild(filho);
        filho.parentElement = el;
        el.children.splice(el.children.indexOf(referencia), 0, filho);
        return filho;
      },
      remove() {
        el.parentElement.children.splice(el.parentElement.children.indexOf(el), 1);
        el.parentElement = null;
      },
      append(...filhos) { filhos.forEach((f) => el.appendChild(f)); },
      contains(outro) { for (; outro; outro = outro.parentElement) if (outro === el) return true; return false; },
      focus() { doc.activeElement = el; },
      setAttribute(nome, valor) { el.atributos[nome] = valor; },
      addEventListener(tipo, fn) { (ouvintes[tipo] ||= []).push(fn); },
      // O evento sobe pelos pais, como o "change" que o aviso do filtro escuta.
      disparar(tipo) {
        for (let alvo = el; alvo; alvo = alvo.parentElement) alvo.ouvir(tipo);
      },
      ouvir(tipo) { (ouvintes[tipo] || []).forEach((fn) => fn()); },
      querySelector(seletor) {
        if (!dentro.has(seletor)) dentro.set(seletor, novo());
        return dentro.get(seletor);
      }
    };
    if (id) porId.set(id, el);
    return el;
  };
  const radios = (nome, valores) => valores.map((valor) => Object.assign(novo(), { nome, value: valor }));
  const grupos = { 'timer-mode': radios('timer-mode', ['entry', 'battle']), 'boss-order': radios('boss-order', ['spawn', 'level']) };
  Object.assign(doc, {
    createElement: () => novo(),
    createTextNode: () => novo(),
    querySelector: (seletor) => porId.get(seletor.slice(1)) || novo(seletor.slice(1)),
    querySelectorAll: (seletor) => grupos[/name="([^"]+)"/.exec(seletor)[1]]
  });
  return { doc, grupos, $: (id) => doc.querySelector('#' + id) };
}

async function abrir({ salvo = {}, hora = HORA } = {}) {
  const guardado = new Map(Object.entries(salvo).map(([k, v]) => [k, JSON.stringify(v)]));
  const mundo = { agora: 1000 };
  const { doc, grupos, $ } = documento();
  const app = runInNewContext(tela + ';({ render })', {
    document: doc,
    window: { setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, addEventListener: () => {} },
    navigator: {},
    localStorage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)) },
    performance: { now: () => mundo.agora },
    fetch: async () => ({ ok: true, json: async () => ({ timestamp: hora }) }),
    console: { error: () => {} },
    AbortController
  });
  await new Promise((r) => setImmediate(r));
  return {
    doc, $,
    cards: () => $('boss-grid').children.map((card) => card.id.slice('boss-'.length)),
    visiveis: () => $('boss-grid').children.filter((card) => !card.hidden).map((card) => card.id.slice('boss-'.length)),
    salvo: () => JSON.parse(guardado.get('veldrass-boss-view-v1') || 'null'),
    escolher(ordem) { const radio = grupos['boss-order'].find((r) => r.value === ordem); radio.checked = true; radio.disparar('change'); },
    nivel(numero, ligado) { const caixa = $('level-' + numero); caixa.checked = ligado; caixa.disparar('change'); },
    ligarAlertas(ligado) { const caixa = $('alert-switches').children[0].children[0]; caixa.checked = ligado; caixa.disparar('change'); },
    passar(ms) { mundo.agora += ms; app.render(); },
    agenda: () => $('agenda-list').children.map((dia) => ({
      titulo: dia.querySelector('h3').textContent,
      linhas: dia.querySelector('ol').children.map((li) => ({
        li,
        texto: `${/>(\d\d:\d\d)</.exec(li.html)[1]} ${/<strong>([^<]+)/.exec(li.html)[1]}, ${li.querySelector('.agenda-left').textContent}`
      }))
    })),
    avisos: () => $('alert-banner').querySelector('ul').children.map((li) => li.textContent)
  };
}

const ALERTAS = { on: true, sound: false, bosses: IDS, leads: [5] };

test('tela: quem nunca escolheu vê quem surge antes, e a escolha por nível fica salva', async () => {
  const p = await abrir();
  assert.deepEqual(p.cards(), POR_SURGIMENTO);
  p.escolher('level');
  assert.deepEqual(p.cards(), IDS);
  assert.deepEqual(p.salvo(), { order: 'level', hidden: [] });

  const depois = await abrir({ salvo: { 'veldrass-boss-view-v1': p.salvo() } });
  assert.deepEqual(depois.cards(), IDS);
  depois.escolher('spawn');
  assert.deepEqual(depois.cards(), POR_SURGIMENTO);
});

test('tela: os cards só se movem quando a ordem muda, e o foco vai junto', async () => {
  const p = await abrir();
  const grade = p.$('boss-grid');
  const caixa = p.$('boss-morvanna').children[0].children[0]; // "Avisar" do primeiro card
  caixa.focus();
  grade.movidos = 0;
  p.passar(1000);
  p.passar(20 * MIN);
  assert.equal(grade.movidos, 0);

  p.passar(30 * MIN); // 18:23: Morvanna está em batalha e vai para o fim
  assert.deepEqual(p.cards(), ['darius', 'azrakar', 'gorak', 'varkhan', 'morvanna']);
  assert.equal(p.doc.activeElement, caixa);
});

test('tela: o filtro esconde o card, fica salvo e não muda o destaque', async () => {
  const p = await abrir();
  p.nivel(45, false); // o nível da Morvanna, o boss do destaque
  assert.deepEqual(p.visiveis(), ['darius', 'azrakar', 'gorak', 'varkhan']);
  assert.deepEqual(p.salvo(), { order: 'spawn', hidden: [45] });
  assert.match(p.$('next-title').textContent, /^Morvanna/);
  p.passar(1000);
  assert.match(p.$('next-title').textContent, /^Morvanna/);
  assert.equal(p.$('filter-text').textContent, ''); // sem alerta, não há o que avisar

  const depois = await abrir({ salvo: { 'veldrass-boss-view-v1': p.salvo() } });
  assert.equal(depois.$('level-45').checked, false);
  assert.equal(depois.$('boss-morvanna').hidden, true);
});

test('tela: avisa do boss escondido com alerta, e "Mostrar" traz de volta', async () => {
  const p = await abrir({ salvo: { 'veldrass-boss-alerts-v1': { ...ALERTAS, bosses: ['darius'] } } });
  p.nivel(10, false);
  p.nivel(30, false);
  assert.equal(p.$('filter-text').textContent, 'Darius está escondido e com aviso ligado.');
  assert.equal(p.$('filter-show').hidden, false);
  assert.equal(p.$('filter-notice').classList.nomes.has('on'), true);

  p.ligarAlertas(false);
  assert.equal(p.$('filter-text').textContent, '');
  p.ligarAlertas(true);
  assert.equal(p.$('filter-text').textContent, 'Darius está escondido e com aviso ligado.');

  p.$('filter-show').disparar('click');
  assert.deepEqual(p.salvo().hidden, [30]); // só volta quem tem aviso
  assert.equal(p.$('boss-darius').hidden, false);
  assert.equal(p.$('filter-show').hidden, true);
  assert.equal(p.doc.activeElement, p.$('level-10'));
});

test('tela: com tudo escondido, os alertas continuam chegando dos cinco bosses', async () => {
  const p = await abrir({ salvo: { 'veldrass-boss-alerts-v1': ALERTAS, 'veldrass-boss-view-v1': { order: 'spawn', hidden: NIVEIS } } });
  assert.deepEqual(p.visiveis(), []);
  for (let minuto = 0; minuto < 490; minuto++) p.passar(MIN); // um ciclo inteiro: cada boss abre uma vez
  const nomes = p.avisos().map((texto) => texto.split(/[ ,]/)[0]).sort();
  assert.deepEqual(nomes, ['Azrakar', 'Darius', 'Gorak', 'Morvanna', 'Varkhan']);
});

test('tela: a agenda lista as próximas 24 h por dia, com o quanto falta', async () => {
  const p = await abrir();
  const [hoje, amanha] = p.agenda();
  assert.equal(hoje.titulo, 'Hoje, qui, 31 de dez');
  assert.equal(amanha.titulo, 'Amanhã, sex, 1 de jan');
  assert.deepEqual(hoje.linhas.map((l) => l.texto),
    ['18:10 Morvanna, em 37 min', '19:40 Darius, em 2 h 07', '20:50 Azrakar, em 3 h 17', '21:58 Gorak, em 4 h 25']);
  assert.equal(amanha.linhas.length, 11);
  assert.equal(p.$('agenda-empty').hidden, true);
  assert.equal(p.$('agenda-filtered').hidden, true);
});

test('tela: a agenda aproveita as linhas e só mexe no que entrou ou saiu', async () => {
  const p = await abrir();
  const linhas = () => p.agenda().flatMap((dia) => dia.linhas);
  const antes = linhas().map((l) => l.li);
  p.passar(MIN);
  assert.deepEqual(linhas().map((l) => l.li), antes);
  assert.equal(linhas()[0].texto, '18:10 Morvanna, em 36 min');

  p.passar(36 * MIN); // 18:10: a entrada abre
  assert.equal(linhas()[0].texto, '18:10 Morvanna, aberta, fecha em 10 min');
  assert.equal(linhas()[0].li.classList.nomes.has('open'), true);
  assert.equal(linhas()[0].li, antes[0]);

  p.passar(10 * MIN); // 18:20: fecha, sai da lista, e as outras continuam as mesmas
  assert.equal(linhas()[0].li, antes[1]);
  assert.equal(linhas().includes(antes[0]), false);
});

test('tela: a agenda segue o filtro, e sem nível marcado diz isso', async () => {
  const p = await abrir();
  p.nivel(45, false);
  const textos = () => p.agenda().flatMap((dia) => dia.linhas.map((l) => l.texto));
  assert.equal(textos().some((t) => t.includes('Morvanna')), false);
  assert.equal(textos().length, 12);
  assert.equal(p.$('agenda-filtered').hidden, false);
  p.nivel(45, true);
  assert.equal(textos().length, 15);
  assert.match(textos()[0], /Morvanna/); // volta para o lugar, na frente
  NIVEIS.forEach((n) => p.nivel(n, false));
  assert.deepEqual(p.agenda(), []);
  assert.equal(p.$('agenda-empty').hidden, false);
  assert.equal(p.$('agenda-empty').textContent, 'Nenhum boss nos níveis marcados.');
});

test('tela: à meia-noite o "Amanhã" vira "Hoje"', async () => {
  const p = await abrir({ hora: Date.parse('2026-12-31T23:59:30-03:00') });
  assert.deepEqual(p.agenda().map((dia) => dia.titulo), ['Amanhã, sex, 1 de jan']); // nada mais abre hoje
  const primeiraDeAmanha = p.agenda()[0].linhas[0].li;
  p.passar(MIN);
  assert.equal(p.agenda()[0].titulo, 'Hoje, sex, 1 de jan');
  assert.equal(p.agenda()[0].linhas[0].li, primeiraDeAmanha);
});
