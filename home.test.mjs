// O painel do próximo boss (home.js) com relógio, rede e armazenamento falsos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { carregar } from './ferramentas/modulos.mjs';

const ler = (nome) => readFileSync(new URL('./public/' + nome, import.meta.url), 'utf8');
const ARQUIVOS = ['anuncio.js', 'bosses.js', 'boss-core.js', 'home.js'];
const html = ler('index.html');

const MIN = 60000;
// Uma abertura de entrada do Darius, a referência de bosses.js.
const DARIUS = Date.parse('2026-09-08T03:30:00-03:00');
// Um instante sem entrada nem batalha: a próxima é a Morvanna.
const CALMO = Date.parse('2026-12-30T00:15:00-03:00');

// Abre a home num navegador de mentira. O DOM tem só os ids que existem no index.html gerado.
async function abrir(hora, { rede = true, guardado = null, semArmazenamento = false } = {}) {
  const elementos = new Map();
  for (const [tag, id] of html.matchAll(/<[^>]*\sid="(agora[\w-]*)"[^>]*>/g)) {
    elementos.set(id, { textContent: '', hidden: /\shidden[\s>]/.test(tag), dataset: {}, style: {} });
  }
  const mundo = { hora, rede, aparelho: hora, perf: 1000, guardado, intervalos: new Map() };
  await carregar(ARQUIVOS, { globais: {
    window: {
      setTimeout: () => 0,
      clearTimeout: () => {},
      setInterval: (fn, ms) => mundo.intervalos.set(ms, fn),
      addEventListener: () => {}
    },
    document: { hidden: false, addEventListener: () => {}, getElementById: (id) => elementos.get(id) ?? null },
    localStorage: {
      getItem: () => {
        if (semArmazenamento) throw new Error('bloqueado');
        return mundo.guardado;
      }
    },
    performance: { now: () => mundo.perf },
    Date: class extends Date { static now() { return mundo.aparelho; } },
    console: { error: () => {} },
    AbortController,
    fetch: async () => {
      if (mundo.rede === 'sem resposta') return new Promise(() => {});
      if (!mundo.rede) throw new TypeError('sem rede');
      return { ok: true, json: async () => ({ timestamp: mundo.hora }) };
    }
  } });
  const assentar = () => new Promise((r) => setImmediate(r));
  await assentar();

  const el = (id) => elementos.get(id === '' ? 'agora' : 'agora-' + id);
  return {
    mundo,
    el,
    texto: (id) => el(id).textContent,
    fase: () => el('').dataset.phase,
    // Anda o tempo da página e dispara o tique de 1 s.
    passar(ms) {
      mundo.perf += ms;
      mundo.hora += ms;
      mundo.aparelho += ms;
      mundo.intervalos.get(1000)();
    },
    async voltarRede() {
      mundo.rede = true;
      mundo.intervalos.get(30000)();
      await assentar();
    }
  };
}

test('painel: enquanto sincroniza, não mostra nada calculado pelo aparelho', async () => {
  const p = await abrir(CALMO, { rede: 'sem resposta' });
  p.passar(1000);
  for (const id of ['nome', 'conta', 'legenda', 'depois']) assert.equal(p.texto(id), '', id);
  assert.equal(p.el('aviso').hidden, true);
});

test('painel: esperando, mostra o boss, a contagem, o horário e os dois seguintes', async () => {
  const p = await abrir(CALMO);
  assert.equal(p.texto('estado'), 'Próximo boss');
  assert.equal(p.texto('nome'), 'Morvanna, Senhora do Lamaçal');
  assert.equal(p.texto('meta'), 'Nível 45, Pântano Negro');
  assert.equal(p.texto('conta'), '01:05:00');
  assert.equal(p.texto('legenda'), 'até surgir, às 01:20');
  assert.equal(p.texto('depois'), 'Depois: Darius às 02:50 e Azrakar às 04:00');
  assert.equal(p.fase(), 'wait');
  assert.equal(p.el('batalha').hidden, true);
  assert.equal(p.el('aviso').hidden, true);
});

test('painel: viradas de 0, 10 e 20 minutos sem recarregar', async () => {
  const p = await abrir(DARIUS - 1000);
  assert.equal(p.texto('nome'), 'Darius Blackmane');
  assert.equal(p.texto('conta'), '00:00:01');
  assert.equal(p.texto('legenda'), 'até surgir, às 03:30');
  assert.equal(p.fase(), 'wait');

  p.passar(1000); // 0 min: a entrada abre
  assert.equal(p.texto('estado'), 'Entrada aberta agora');
  assert.equal(p.texto('nome'), 'Darius Blackmane');
  assert.equal(p.texto('conta'), '00:10:00');
  assert.equal(p.texto('legenda'), 'até a entrada fechar, às 03:40');
  assert.equal(p.fase(), 'entry');
  assert.equal(p.el('batalha').hidden, true);

  p.passar(5 * MIN);
  assert.equal(p.el('barra').style.width, '50%');

  p.passar(5 * MIN); // 10 min: começa a batalha e o destaque passa ao próximo
  assert.equal(p.texto('estado'), 'Próximo boss');
  assert.notEqual(p.texto('nome'), 'Darius Blackmane');
  assert.equal(p.fase(), 'wait');
  assert.equal(p.el('batalha').hidden, false);
  assert.equal(p.texto('batalha'), 'Darius Blackmane está em batalha, termina em 10:00');

  p.passar(10 * MIN - 1000);
  assert.equal(p.texto('batalha'), 'Darius Blackmane está em batalha, termina em 00:01');
  p.passar(1000); // 20 min: a batalha acaba
  assert.equal(p.el('batalha').hidden, true);
});

test('painel: "até a batalha começar" soma os 10 minutos e vale sem recarregar', async () => {
  const p = await abrir(CALMO, { guardado: 'battle' });
  assert.equal(p.texto('conta'), '01:15:00');
  assert.equal(p.texto('legenda'), 'até a batalha começar, às 01:30');
  assert.equal(p.texto('depois'), 'Depois: Darius às 03:00 e Azrakar às 04:10');
  p.mundo.guardado = 'entry';
  p.passar(0);
  assert.equal(p.texto('conta'), '01:05:00');

  const aberta = await abrir(DARIUS + 4 * MIN, { guardado: 'battle' });
  assert.equal(aberta.texto('estado'), 'Entrada aberta agora');
  assert.equal(aberta.texto('conta'), '00:06:00');
  assert.equal(aberta.texto('legenda'), 'até a batalha começar, às 03:40');
});

test('painel: sem rede usa o relógio do aparelho com aviso, e o aviso sai quando ela volta', async () => {
  const p = await abrir(CALMO, { rede: false });
  assert.equal(p.el('aviso').hidden, false);
  assert.equal(p.texto('conta'), '01:05:00');
  // O aparelho estava 30 minutos atrasado: a hora do servidor corrige.
  p.mundo.hora = CALMO + 30 * MIN;
  await p.voltarRede();
  assert.equal(p.el('aviso').hidden, true);
  assert.equal(p.texto('conta'), '00:35:00');
});

test('painel: com o armazenamento bloqueado, conta até a entrada abrir', async () => {
  const p = await abrir(CALMO, { semArmazenamento: true });
  assert.equal(p.texto('conta'), '01:05:00');
});
