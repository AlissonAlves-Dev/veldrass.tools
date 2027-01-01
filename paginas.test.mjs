import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { Script } from 'node:vm';
import { lerTexto, montar } from './ferramentas/gerar-paginas.mjs';
import { SITE } from './paginas/site.mjs';
import { carregar } from './ferramentas/modulos.mjs';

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
  const novo = /<a href="\/outra\/" aria-label="Outro nome">.*<span class="longo">Outro nome<\/span>/;
  const comLinkNovo = [...mudadas].filter(([, html]) => novo.test(html)).map(([arquivo]) => arquivo);
  assert.equal(comLinkNovo.length, 6);
  assert.deepEqual(comLinkNovo, [...paginas.keys()]);
  for (const arquivo of comLinkNovo) assert.ok(!mudadas.get(arquivo).includes(`<a href="${primeiro.rota}"`), `${arquivo}: sobrou o link antigo`);
});

test('páginas: o menu marca só a página atual', () => {
  for (const { nome, rota } of SITE.paginas) {
    const marcados = [...paginas.get(`public${rota}index.html`).matchAll(/<a href="([^"]*)" aria-current="page"/g)].map((match) => match[1]);
    // A home não é item do menu: nela nada fica marcado.
    assert.deepEqual(marcados, SITE.menu.some((item) => item.rota === rota) ? [rota] : [], nome);
  }
});

// Os links do menu de uma página, desmontados. Um link fora deste formato não entra na lista.
const LINK_DO_MENU = /<a href="([^"]*)"(?: aria-current="page")? aria-label="([^"]*)"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">(.*?)<\/svg><span class="longo">([^<]*)<\/span><span class="curto">([^<]*)<\/span><\/a>/g;
const menuDe = (html) => {
  const navs = [...html.matchAll(/<nav class="site-nav" aria-label="Ferramentas">([\s\S]*?)<\/nav>/g)];
  assert.equal(navs.length, 1, 'a página tem um menu, e só um');
  assert.equal(navs[0][1].split('<a ').length - 1, SITE.menu.length, 'links no menu');
  return [...navs[0][1].matchAll(LINK_DO_MENU)].map(([, rota, nome, icone, rotulo, curto]) => ({ rota, nome, icone, rotulo, curto }));
};

test('páginas: cada link do menu tem ícone, os dois nomes e o nome completo para o leitor de tela', () => {
  const esperado = SITE.menu.map(({ rota, rotulo, curto, icone }) => ({ rota, nome: rotulo, icone, rotulo, curto }));
  for (const [arquivo, html] of paginas) assert.deepEqual(menuDe(html), esperado, arquivo);
});

// Quem usa comando de voz diz o nome que está vendo: ele precisa estar dentro do nome que o navegador conhece.
test('páginas: o nome curto de cada ferramenta está dentro do nome completo', () => {
  for (const { rotulo, curto } of SITE.menu) {
    assert.ok(curto && rotulo.toLowerCase().includes(curto.toLowerCase()), `"${curto}" não está em "${rotulo}"`);
  }
});

// Cartões da home: para onde cada um leva e o que desenha.
const cartoesDe = (html) => [...html.matchAll(/<svg class="tool-icon" viewBox="0 0 24 24" aria-hidden="true">(.*?)<\/svg>[\s\S]*?<a class="tool-link" href="([^"]*)">/g)]
  .map(([, icone, rota]) => ({ rota, icone }));

test('páginas: o cartão da home desenha o mesmo ícone do menu', () => {
  assert.deepEqual(cartoesDe(lerTexto('public/index.html')), SITE.menu.map(({ rota, icone }) => ({ rota, icone })));
});

test('páginas: trocar um ícone na fonte troca no menu das 6 páginas e no cartão da home', () => {
  const [primeiro, ...resto] = SITE.menu;
  const icone = '<path d="M1 1h22" />';
  const mudadas = montar({ ...SITE, menu: [{ ...primeiro, icone }, ...resto] });
  for (const [arquivo, html] of mudadas) assert.equal(menuDe(html)[0].icone, icone, arquivo);
  assert.equal(cartoesDe(mudadas.get('public/index.html'))[0].icone, icone);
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

test('páginas: o registro liga o /sw.js depois do carregamento', async () => {
  const rodar = async (navigator) => {
    const aoCarregar = [];
    const window = { addEventListener: (tipo, fn) => tipo === 'load' && aoCarregar.push(fn) };
    await carregar(['registrar-sw.js'], { globais: { window, navigator, console } });
    return aoCarregar;
  };
  const registros = [];
  const aoCarregar = await rodar({ serviceWorker: { register: async (...args) => registros.push(args) } });
  assert.deepEqual(registros, []);
  aoCarregar.forEach((fn) => fn());
  // Mesmo endereço e sem escopo próprio: é o registro que quem instalou o app já tem.
  assert.equal(JSON.stringify(registros), '[["/sw.js"]]');
  assert.deepEqual(await rodar({}), []); // navegador sem service worker: não faz nada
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

// Os scripts comuns de uma página dividem o mesmo escopo: dois `const` com o mesmo nome e o segundo arquivo não roda.
for (const [arquivo, html] of paginas) {
  test(`páginas: os scripts de ${arquivo} não declaram o mesmo nome duas vezes`, () => {
    const scripts = [...html.matchAll(/<script src="(\/[^"]+)"([^>]*)><\/script>/g)].filter(([, , resto]) => !resto.includes('module'));
    const juntos = scripts.map(([, src]) => readFileSync(new URL('.' + src, publico), 'utf8')).join('\n;\n');
    assert.doesNotThrow(() => new Script(juntos));
  });
}
