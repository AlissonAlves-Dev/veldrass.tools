import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { lerTexto, montar } from './ferramentas/gerar-paginas.mjs';
import { SITE } from './paginas/site.mjs';

const publico = new URL('./public/', import.meta.url);
const paginas = montar();
const emPublic = readdirSync(publico, { recursive: true }).map((file) => file.replaceAll('\\', '/'));

// Todos os href e src de uma página.
const enderecos = (html) => [...html.matchAll(/\s(?:href|src)="([^"]*)"/g)].map((match) => match[1]);
// Os do próprio site: fora os de outros domínios, os de e-mail e as âncoras da própria página.
const locais = (html) => enderecos(html).filter((ref) => !/^(https:|mailto:|#)/.test(ref));
const ehArquivo = (caminho) => Boolean(statSync(new URL('.' + caminho, publico), { throwIfNoEntry: false })?.isFile());
const arquivoDe = (caminho) => (caminho.endsWith('/') ? caminho + 'index.html' : caminho);

for (const [arquivo, html] of paginas) {
  test(`páginas: ${arquivo} está em dia com paginas/`, () => {
    const atual = lerTexto(arquivo).split('\n');
    const gerado = html.split('\n');
    const linha = Array.from({ length: Math.max(atual.length, gerado.length) }).findIndex((_, i) => atual[i] !== gerado[i]);
    assert.ok(linha < 0, `${arquivo}, linha ${linha + 1}: está ${JSON.stringify(atual[linha])} e a fonte gera ` +
      `${JSON.stringify(gerado[linha])}. Faça a mudança em paginas/ e rode npm run paginas.`);
  });
}

test('páginas: todo index.html de public/ sai do gerador', () => {
  const indices = emPublic.filter((file) => file === 'index.html' || file.endsWith('/index.html')).map((file) => `public/${file}`);
  assert.deepEqual(indices.sort(), [...paginas.keys()].sort());
});

test('páginas: trocar um link do menu na fonte troca nas 6 páginas', () => {
  const [primeiro, ...resto] = SITE.menu;
  const mudadas = montar({ ...SITE, menu: [{ ...primeiro, rota: '/outra/', rotulo: 'Outro nome' }, ...resto] });
  const comLinkNovo = [...mudadas].filter(([, html]) => html.includes('<a href="/outra/">Outro nome</a>')).map(([arquivo]) => arquivo);
  assert.equal(comLinkNovo.length, 6);
  assert.deepEqual(comLinkNovo, [...paginas.keys()]);
  for (const arquivo of comLinkNovo) assert.ok(!mudadas.get(arquivo).includes(`<a href="${primeiro.rota}"`), `${arquivo}: sobrou o link antigo`);
});

test('páginas: o menu marca só a página atual', () => {
  for (const { nome, rota } of SITE.paginas) {
    const marcados = [...paginas.get(`public${rota}index.html`).matchAll(/<a href="([^"]*)" aria-current="page">/g)].map((match) => match[1]);
    // A home não é item do menu: nela nada fica marcado.
    assert.deepEqual(marcados, SITE.menu.some((item) => item.rota === rota) ? [rota] : [], nome);
  }
});

test('páginas: os links internos apontam para algo que existe', () => {
  for (const [arquivo, html] of paginas) {
    for (const ref of enderecos(html).filter((ref) => !/^(https:|mailto:)/.test(ref))) {
      const [caminho, ancora] = ref.split('#');
      let destino = html;
      if (caminho) {
        assert.ok(caminho.startsWith('/'), `${arquivo}: endereço relativo "${ref}"`);
        assert.ok(ehArquivo(arquivoDe(caminho)), `${arquivo}: "${ref}" não existe em public/`);
        if (ancora) destino = lerTexto(`public${arquivoDe(caminho)}`);
      }
      if (ancora) assert.ok(destino.includes(` id="${ancora}"`), `${arquivo}: "${ref}" aponta para um id que não existe`);
    }
  }
});

test('páginas: as 6 páginas carregam o registro do service worker', () => {
  assert.equal(paginas.size, 6);
  for (const [arquivo, html] of paginas) {
    assert.equal(html.split('<script src="/registrar-sw.js" defer></script>').length - 1, 1, arquivo);
  }
});

test('páginas: o registro liga o /sw.js depois do carregamento', () => {
  const rodar = (navigator) => {
    const aoCarregar = [];
    const window = { addEventListener: (tipo, fn) => tipo === 'load' && aoCarregar.push(fn) };
    runInNewContext(lerTexto('public/registrar-sw.js'), { window, navigator, console });
    return aoCarregar;
  };
  const registros = [];
  const aoCarregar = rodar({ serviceWorker: { register: async (...args) => registros.push(args) } });
  assert.deepEqual(registros, []);
  aoCarregar.forEach((fn) => fn());
  // Mesmo endereço e sem escopo próprio: é o registro que quem instalou o app já tem.
  assert.equal(JSON.stringify(registros), '[["/sw.js"]]');
  assert.deepEqual(rodar({}), []); // navegador sem service worker: não faz nada
});

test('páginas: só o registrar-sw.js registra o service worker', () => {
  const registram = emPublic.filter((file) => file.endsWith('.js') && /serviceWorker\s*\.\s*register\(/.test(lerTexto(`public/${file}`)));
  assert.deepEqual(registram, ['registrar-sw.js']);
});

// As que usam os dados gerados do jogo. Lê o HTML publicado, sem passar pelo gerador.
const COM_DADOS = ['public/calculadora/index.html', 'public/pets/index.html', 'public/forja/index.html', 'public/pontos/index.html'];

test('páginas: as que usam dados do jogo mostram a data do dados-jogo.json, e só ela', () => {
  const { data } = JSON.parse(lerTexto('paginas/dados-jogo.json'));
  const esperada = `<time datetime="${data}">${data.split('-').reverse().join('/')}</time>`;
  for (const arquivo of paginas.keys()) {
    const html = lerTexto(arquivo);
    const datas = [...html.matchAll(/Dados do jogo de (.*?)\./g)].map((match) => match[1]);
    assert.deepEqual(datas, COM_DADOS.includes(arquivo) ? [esperada] : [],
      `${arquivo}: a data do rodapé não é a do paginas/dados-jogo.json. Rode npm run paginas.`);
    if (!COM_DADOS.includes(arquivo)) continue;
    const nota = html.match(/<p class="footer-note">([\s\S]*?)<\/p>/)[1];
    assert.doesNotMatch(nota, /\batualizad|\bconferid/i, `${arquivo}: a data diz de quando são os dados, não que foram atualizados ou conferidos`);
  }
});

test('páginas: trocar a data dos dados troca nas quatro páginas', () => {
  const comData = [...montar(SITE, '2031-05-09')].filter(([, html]) => html.includes('Dados do jogo de <time datetime="2031-05-09">09/05/2031</time>.'));
  assert.deepEqual(comData.map(([arquivo]) => arquivo), COM_DADOS);
  assert.throws(() => montar(SITE, '09/05/2031'), /data inválida/);
});

// A caixa de regras da calculadora lê a data do rodapé: nenhuma pode ficar escrita no código.
test('páginas: o calc.js não tem data escrita à mão', () => {
  assert.doesNotMatch(lerTexto('public/calculadora/calc.js'), /\b\d{2}\/\d{2}\/\d{4}\b|\b\d{4}-\d{2}-\d{2}\b/);
});

test('páginas: o service worker guarda as páginas e tudo o que elas usam', () => {
  const bloco = lerTexto('public/sw.js').match(/const APP_SHELL = \[([\s\S]*?)\n\];/)[1];
  const lista = new Set([...bloco.matchAll(/"\.(\/[^"]*)"/g)].map((match) => match[1]));
  for (const caminho of lista) assert.ok(ehArquivo(arquivoDe(caminho)), `sw.js lista "${caminho}", que não existe`);
  for (const { rota } of SITE.paginas) {
    for (const caminho of [rota, `${rota}index.html`]) assert.ok(lista.has(caminho), `sw.js não lista "${caminho}"`);
  }
  for (const [arquivo, html] of paginas) {
    for (const ref of locais(html)) assert.ok(lista.has(ref.split('#')[0]), `${arquivo} usa "${ref}", que não está no sw.js`);
  }
});
