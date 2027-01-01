// O relógio do boss-core.js com rede e tempo falsos: latência, falha, volta da rede e ritmo de consulta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { carregar } from './ferramentas/modulos.mjs';

const HORA = Date.parse('2026-12-30T12:00:00-03:00');

// Carrega um relógio novo. "servidor" diz como a próxima consulta a /api/time responde.
async function abrir() {
  const mundo = {
    agora: 1000, // performance.now()
    servidor: { hora: HORA, demora: 0, erro: null, status: 200 },
    consultas: 0,
    avisos: [], // o que o relógio pediu à tela, na ordem
    intervalos: new Map(),
    ouvintes: {},
    pagina: { hidden: false }
  };
  const ouvir = (tipo, fn) => { mundo.ouvintes[tipo] = fn; };
  const nucleo = await carregar(['boss-core.js'], { nomes: 'syncServerClock, getServerNow, syncFailed, clockHandlers, keepClockSynced', globais: {
    window: {
      setTimeout: () => 0,
      clearTimeout: () => {},
      setInterval: (fn, ms) => mundo.intervalos.set(ms, fn),
      addEventListener: ouvir
    },
    document: { get hidden() { return mundo.pagina.hidden; }, addEventListener: ouvir },
    performance: { now: () => mundo.agora },
    console: { error: () => {} },
    AbortController,
    fetch: async () => {
      mundo.consultas++;
      const { hora, demora, erro, status } = mundo.servidor;
      mundo.agora += demora;
      if (erro) throw new TypeError(erro);
      return { ok: status === 200, json: async () => ({ timestamp: hora }) };
    }
  } });
  const relogio = { consultar: nucleo.syncServerClock, agora: nucleo.getServerNow, falhou: () => nucleo.syncFailed, telas: nucleo.clockHandlers, manter: nucleo.keepClockSynced };
  relogio.telas.update = () => mundo.avisos.push('desenhar');
  relogio.telas.offline = (temReferencia) => mundo.avisos.push(temReferencia ? 'mantém' : 'aparelho');
  return { mundo, relogio };
}

// Espera a consulta disparada por um timer ou evento terminar.
const assentar = () => new Promise((r) => setImmediate(r));

test('relógio: sem resposta ainda, não há hora nem falha', async () => {
  const { relogio } = await abrir();
  assert.equal(relogio.agora(), null);
  assert.equal(relogio.falhou(), false);
});

test('relógio: soma metade da ida e volta e anda pelo tempo da página', async () => {
  const { mundo, relogio } = await abrir();
  mundo.servidor.demora = 800;
  await relogio.consultar();
  assert.equal(relogio.agora(), HORA + 400);
  mundo.agora += 60000;
  assert.equal(relogio.agora(), HORA + 60400);
  assert.deepEqual(mundo.avisos, ['desenhar']);
});

test('relógio: sem servidor avisa uma vez, redesenha a cada tentativa e se recupera', async () => {
  const { mundo, relogio } = await abrir();
  mundo.servidor.erro = 'sem rede';
  await relogio.consultar();
  await relogio.consultar();
  assert.equal(relogio.falhou(), true);
  assert.equal(relogio.agora(), null);
  assert.deepEqual(mundo.avisos, ['aparelho', 'desenhar', 'desenhar']);
  mundo.servidor.erro = null;
  await relogio.consultar();
  assert.equal(relogio.falhou(), false);
  assert.equal(relogio.agora(), HORA);
});

test('relógio: com referência, falha mantém a hora anterior', async () => {
  const { mundo, relogio } = await abrir();
  await relogio.consultar();
  mundo.avisos.length = 0;
  for (const ruim of [{ erro: 'sem rede' }, { erro: null, status: 500 }, { status: 200, hora: 'ontem' }]) {
    Object.assign(mundo.servidor, ruim);
    await relogio.consultar();
  }
  assert.deepEqual(mundo.avisos, ['mantém', 'mantém', 'mantém']);
  assert.equal(relogio.agora(), HORA);
  assert.equal(relogio.falhou(), false);
});

test('relógio: resposta lenta vale na primeira vez e é ignorada depois', async () => {
  const { mundo, relogio } = await abrir();
  mundo.servidor.demora = 6000;
  await relogio.consultar();
  assert.equal(relogio.agora(), HORA + 3000);
  mundo.avisos.length = 0;
  mundo.servidor.hora = HORA + 999999;
  await relogio.consultar();
  assert.equal(relogio.agora(), HORA + 9000); // a referência antiga, com os 6 s que passaram
  assert.deepEqual(mundo.avisos, []);
});

test('relógio: não faz duas consultas ao mesmo tempo', async () => {
  const { mundo, relogio } = await abrir();
  await Promise.all([relogio.consultar(), relogio.consultar()]);
  assert.equal(mundo.consultas, 1);
});

test('relógio: tenta a cada 30 s até ter hora, depois a cada 5 min, só com a aba visível', async () => {
  const { mundo, relogio } = await abrir();
  relogio.manter();
  assert.deepEqual([...mundo.intervalos.keys()].sort((a, b) => a - b), [30000, 300000]);
  const disparar = async (fn) => { fn(); await assentar(); return mundo.consultas; };
  const curto = mundo.intervalos.get(30000), longo = mundo.intervalos.get(300000);

  mundo.pagina.hidden = true;
  assert.equal(await disparar(curto), 0);
  assert.equal(await disparar(longo), 0);
  assert.equal(await disparar(mundo.ouvintes.visibilitychange), 0);

  mundo.pagina.hidden = false;
  assert.equal(await disparar(curto), 1);
  assert.equal(await disparar(curto), 1); // já tem hora: o de 30 s não consulta mais
  assert.equal(await disparar(longo), 2);
  assert.equal(await disparar(mundo.ouvintes.visibilitychange), 3);
  assert.equal(await disparar(mundo.ouvintes.online), 4);
});
