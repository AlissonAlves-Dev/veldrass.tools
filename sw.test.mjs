// Executa o public/sw.js num navegador de mentira (cache, rede e notificações falsos) e confere o que ele faz.
// Nada aqui depende da versão do cache nem da lista exata: arquivo novo no site não pede mudança neste teste.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const fonte = readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8');
const ORIGEM = 'https://veldrass-tools.vercel.app';
// Não pode mudar: é pelo prefixo que os caches de quem já usa o site são apagados.
const PREFIXO = 'boss-watch-local-';

const url = (caminho) => new URL(caminho, ORIGEM + '/').href;
// Como o Cache API: a chave é o endereço completo, e o "#" não conta.
const chave = (pedido) => url(pedido.url ?? pedido).split('#')[0];
const resposta = (corpo, { status = 200, type = 'basic' } = {}) => ({
  corpo, status, type, ok: status >= 200 && status < 300,
  clone() { return { ...this }; }
});

// Carrega um sw.js novinho, com os caches que já existiam no aparelho.
function abrir({ cachesAntigos = [] } = {}) {
  const guardados = new Map(cachesAntigos.map((nome) => [nome, new Map()]));
  const ouvintes = {};
  const sw = {
    rede: { fora: false, respostas: new Map() },
    lista: [],          // o que a instalação mandou guardar
    passos: [],         // skipWaiting, claim e caches apagados, na ordem
    naTela: [],         // notificações que já estão abertas
    consultas: [],      // o que foi pedido a getNotifications
    mostradas: [],
    janelas: [],
    buscasDeJanela: [],
    abertas: [],
    nomes: () => [...guardados.keys()],
    itens: (nome) => guardados.get(nome)
  };

  const buscar = async (pedido) => {
    if (sw.rede.fora) throw new TypeError('sem rede');
    return sw.rede.respostas.get(chave(pedido)) ?? resposta('rede:' + chave(pedido));
  };
  const cacheDe = (itens) => ({
    // Como no navegador: ou entra a lista inteira, ou não entra nada.
    async addAll(lista) {
      sw.lista = [...lista];
      const baixados = await Promise.all(sw.lista.map(async (item) => {
        const baixada = await buscar(url(item));
        if (!baixada.ok) throw new TypeError('não baixou: ' + item);
        return [chave(item), baixada];
      }));
      for (const [endereco, baixada] of baixados) itens.set(endereco, baixada);
    },
    // Guardar consome o corpo: quem vai para a página tem de ser outra cópia.
    async put(pedido, guardada) { guardada.consumida = true; itens.set(chave(pedido), guardada); },
    async match(pedido) { const achada = itens.get(chave(pedido)); return achada && { ...achada, consumida: false }; }
  });
  const caches = {
    async open(nome) {
      if (!guardados.has(nome)) guardados.set(nome, new Map());
      return cacheDe(guardados.get(nome));
    },
    async keys() { return [...guardados.keys()]; },
    async delete(nome) { sw.passos.push('apagou ' + nome); return guardados.delete(nome); }
  };
  const self = {
    addEventListener: (tipo, fn) => { ouvintes[tipo] = fn; },
    skipWaiting: () => sw.passos.push('skipWaiting'),
    registration: {
      scope: ORIGEM + '/',
      async getNotifications(filtro) { sw.consultas.push({ ...filtro }); return sw.naTela.filter((n) => n.tag === filtro.tag); },
      async showNotification(titulo, opcoes) { sw.mostradas.push({ titulo, ...opcoes }); }
    },
    clients: {
      async claim() { sw.passos.push('claim'); },
      async matchAll(opcoes) { sw.buscasDeJanela.push({ ...opcoes }); return sw.janelas; },
      async openWindow(caminho) { sw.abertas.push(caminho); }
    }
  };
  runInNewContext(fonte, { self, caches, fetch: buscar, URL, Response });

  const disparar = (tipo, campos = {}) => {
    const evento = { ...campos };
    evento.waitUntil = (promessa) => { evento.espera = promessa; };
    evento.respondWith = (promessa) => { evento.responde = promessa; };
    ouvintes[tipo](evento);
    return evento;
  };
  // O navegador só espera o que foi passado a waitUntil antes de o ouvinte terminar.
  const esperar = (tipo, campos) => {
    const { espera } = disparar(tipo, campos);
    assert.ok(espera, `${tipo}: faltou o waitUntil`);
    return espera;
  };
  sw.instalar = () => esperar('install');
  sw.ativar = () => esperar('activate');
  sw.push = (data) => esperar('push', { data });
  sw.clicar = (notification) => esperar('notificationclick', { notification });
  // undefined quer dizer que o service worker não se meteu: o navegador busca direto na rede.
  sw.pedir = (caminho, method = 'GET') => disparar('fetch', { request: { url: url(caminho), method } }).responde;
  return sw;
}

// ---------- instalação e limpeza ----------

test('sw: a instalação guarda a lista inteira num cache com o prefixo, sem esperar as abas fecharem', async () => {
  const sw = abrir();
  await sw.instalar();
  assert.equal(sw.nomes().length, 1);
  const [nome] = sw.nomes();
  assert.ok(nome.startsWith(PREFIXO) && nome.length > PREFIXO.length, nome);
  assert.ok(sw.lista.length > 0);
  assert.equal(sw.itens(nome).size, sw.lista.length, 'há endereço repetido ou que ficou de fora');
  assert.ok(sw.passos.includes('skipWaiting'));
});

test('sw: a lista tem as páginas e deixa de fora o que não é do offline', async () => {
  const sw = abrir();
  await sw.instalar();
  for (const item of sw.lista) assert.ok(item.startsWith('./') && !item.startsWith('./api/'), item);
  for (const item of ['./', './index.html', './watch/', './watch/index.html']) assert.ok(sw.lista.includes(item), item);
  for (const item of ['./sw.js', './og.png', './robots.txt', './sitemap.xml']) assert.ok(!sw.lista.includes(item), item);
});

test('sw: se um arquivo da lista não baixa, a instalação falha inteira', async () => {
  const sw = abrir();
  sw.rede.respostas.set(url('/app.js'), resposta('', { status: 404 }));
  await assert.rejects(sw.instalar(), /app\.js/);
  for (const nome of sw.nomes()) assert.equal(sw.itens(nome).size, 0);
});

test('sw: a ativação apaga só os caches antigos do próprio site e depois assume as abas', async () => {
  const sw = abrir({ cachesAntigos: [PREFIXO + '2026-v38', PREFIXO + 'outra-antiga', 'outro-app'] });
  await sw.instalar();
  const atual = sw.nomes().at(-1);
  sw.passos.length = 0;
  await sw.ativar();
  assert.deepEqual(sw.nomes(), ['outro-app', atual]);
  assert.deepEqual(sw.passos, ['apagou ' + PREFIXO + '2026-v38', 'apagou ' + PREFIXO + 'outra-antiga', 'claim']);
});

// ---------- rede primeiro ----------

test('sw: depois de instalado, sem rede, todos os endereços da lista respondem do cache', async () => {
  const sw = abrir();
  await sw.instalar();
  sw.rede.fora = true;
  for (const item of sw.lista) {
    const veio = await sw.pedir(item);
    assert.equal(veio.status, 200, item);
    assert.equal(veio.corpo, 'rede:' + url(item));
  }
});

test('sw: com rede, vale a versão da rede, e ela substitui a do cache', async () => {
  const sw = abrir();
  await sw.instalar();
  sw.rede.respostas.set(url('/app.js'), resposta('novo'));
  const veio = await sw.pedir('/app.js');
  assert.equal(veio.corpo, 'novo');
  assert.ok(!veio.consumida, 'a página recebeu a mesma resposta que foi para o cache');
  sw.rede.fora = true;
  assert.equal((await sw.pedir('/app.js')).corpo, 'novo');
});

test('sw: resposta com erro ou de outro tipo não entra no cache; vale a cópia guardada', async () => {
  const sw = abrir();
  await sw.instalar();
  const guardada = 'rede:' + url('/app.js');
  for (const ruim of [{ status: 404 }, { status: 500 }, { type: 'cors' }]) {
    sw.rede.fora = false;
    sw.rede.respostas.set(url('/app.js'), resposta('ruim', ruim));
    assert.equal((await sw.pedir('/app.js')).corpo, guardada, JSON.stringify(ruim));
    sw.rede.fora = true;
    assert.equal((await sw.pedir('/app.js')).corpo, guardada, JSON.stringify(ruim));
  }
});

test('sw: erro da rede sem cópia no cache passa como veio', async () => {
  const sw = abrir();
  sw.rede.respostas.set(url('/app.js'), resposta('quebrou', { status: 500 }));
  const veio = await sw.pedir('/app.js');
  assert.equal(veio.status, 500);
  assert.equal(veio.corpo, 'quebrou');
});

test('sw: sem rede e sem cópia no cache, responde 503', async () => {
  const sw = abrir();
  sw.rede.fora = true;
  const veio = await sw.pedir('/app.js');
  assert.equal(veio.status, 503);
  assert.equal(await veio.text(), 'Indisponível offline.');
});

test('sw: não se mete em /api/time, no que não está na lista, nem no que não é GET', async () => {
  const sw = abrir();
  await sw.instalar();
  for (const caminho of ['/api/time', '/og.png', '/sw.js', '/calculadora', '/watch/?x=1', 'https://outro.exemplo/app.js']) {
    assert.equal(sw.pedir(caminho), undefined, caminho);
  }
  assert.equal(sw.pedir('/app.js', 'POST'), undefined);
});

test('sw: endereço com "#" é atendido como o endereço sem ele', async () => {
  const sw = abrir();
  await sw.instalar();
  const guardados = sw.itens(sw.nomes()[0]);
  const antes = guardados.size;
  for (const fora of [false, true]) {
    sw.rede.fora = fora;
    for (const [caminho, pagina] of [['/calculadora/#z=abc', '/calculadora/'], ['/#backup', '/'], ['/calculadora/#', '/calculadora/']]) {
      assert.equal((await sw.pedir(caminho))?.corpo, 'rede:' + url(pagina), caminho);
    }
  }
  assert.equal(guardados.size, antes, 'o "#" criou uma entrada nova no cache');
  // Ignorar o "#" não alarga o resto: o que ficava de fora continua.
  for (const caminho of ['/calculadora#z=abc', '/watch/?x=1#a', '/og.png#a']) assert.equal(sw.pedir(caminho), undefined, caminho);
});

// ---------- push ----------

const conteudo = (dados) => ({ json: () => dados });
const aviso = { title: 'Boss Watch', body: 'Darius abre em 5 minutos.', tag: 'boss-darius' };

test('sw: o push mostra o aviso que veio do servidor', async () => {
  const sw = abrir();
  await sw.push(conteudo({ ...aviso, title: 'Darius' }));
  assert.deepEqual(sw.consultas, [{ tag: 'boss-darius' }]);
  assert.deepEqual(sw.mostradas, [
    { titulo: 'Darius', body: aviso.body, tag: aviso.tag, renotify: true, icon: '/icons/portal-192.png' }
  ]);
});

test('sw: se a página já avisou daquele boss, o push atualiza sem tocar de novo', async () => {
  const sw = abrir();
  sw.naTela.push({ tag: 'boss-darius' });
  await sw.push(conteudo(aviso));
  assert.equal(sw.mostradas.length, 1);
  assert.equal(sw.mostradas[0].renotify, false);
});

test('sw: push sem conteúdo ou ilegível ainda mostra um aviso', async () => {
  for (const data of [null, { json() { throw new SyntaxError('não é JSON'); } }, conteudo({})]) {
    const sw = abrir();
    await sw.push(data);
    assert.deepEqual(sw.consultas, []);
    assert.deepEqual(sw.mostradas, [
      { titulo: 'Boss Watch', body: 'Um boss está chegando.', tag: undefined, renotify: false, icon: '/icons/portal-192.png' }
    ]);
  }
});

// ---------- clique na notificação ----------

const janela = (sw, caminho) => ({ url: url(caminho), focus() { sw.abertas.push('focou ' + caminho); } });
const notificacao = () => ({ fechada: false, close() { this.fechada = true; } });

test('sw: clicar na notificação fecha o aviso e volta para o Boss Watch aberto', async () => {
  const sw = abrir();
  sw.janelas.push(janela(sw, '/calculadora/'), janela(sw, '/watch/'));
  const clicada = notificacao();
  await sw.clicar(clicada);
  assert.ok(clicada.fechada);
  assert.deepEqual(sw.buscasDeJanela, [{ type: 'window', includeUncontrolled: true }]);
  assert.deepEqual(sw.abertas, ['focou /watch/']);
});

test('sw: sem Boss Watch aberto, o clique abre um', async () => {
  const sw = abrir();
  sw.janelas.push(janela(sw, '/calculadora/'));
  await sw.clicar(notificacao());
  assert.deepEqual(sw.abertas, ['/watch/']);
});
