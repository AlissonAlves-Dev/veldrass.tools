// Confere o ferramentas/gerar-sw.mjs: a lista do offline e a versão do cache saem dos arquivos de public/.
// Os casos que mexem em arquivo usam uma cópia numa pasta temporária.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { conferir, montarSw } from './ferramentas/gerar-sw.mjs';

const publico = fileURLToPath(new URL('./public/', import.meta.url));
const semCR = (texto) => texto.replace(/\r\n/g, '\n');
const lerSw = (pasta) => semCR(readFileSync(join(pasta, 'sw.js'), 'utf8'));
const versao = (sw) => sw.match(/PREFIX \+ "([0-9a-f]{12})"/)[1];
const lista = (sw) => [...sw.match(/const APP_SHELL = \[\n([\s\S]*?)\n\];/)[1].matchAll(/"([^"]*)"/g)].map((match) => match[1]);

function copia(t) {
  const pasta = mkdtempSync(join(tmpdir(), 'sw-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  cpSync(publico, pasta, { recursive: true });
  return pasta;
}
const acrescentar = (pasta, arquivo, texto) => writeFileSync(join(pasta, arquivo), texto, { flag: 'a' });

test('sw gerado: public/sw.js está em dia com public/', () => {
  assert.ok(lerSw(publico) === montarSw(publico), 'public/sw.js está desatualizado ou o bloco foi editado à mão. Rode npm run paginas.');
});

test('sw gerado: arquivo novo entra sozinho, e a versão muda', (t) => {
  const pasta = copia(t);
  const antes = montarSw(pasta);
  writeFileSync(join(pasta, 'novo.js'), 'const x = 1;\n');
  mkdirSync(join(pasta, 'nova'));
  writeFileSync(join(pasta, 'nova/index.html'), '<!doctype html>\n');
  const depois = montarSw(pasta);
  assert.deepEqual(lista(depois).filter((item) => !lista(antes).includes(item)), ['./nova/', './nova/index.html', './novo.js']);
  assert.equal(lista(depois).length, lista(antes).length + 3);
  assert.notEqual(versao(depois), versao(antes));
});

test('sw gerado: arquivo removido sai, e a versão muda', (t) => {
  const pasta = copia(t);
  const antes = montarSw(pasta);
  rmSync(join(pasta, 'bosses.js'));
  const depois = montarSw(pasta);
  assert.deepEqual(lista(antes).filter((item) => !lista(depois).includes(item)), ['./bosses.js']);
  assert.notEqual(versao(depois), versao(antes));
});

test('sw gerado: conteúdo ou nome mudado troca a versão', (t) => {
  const mudancas = {
    'texto de um arquivo': (pasta) => acrescentar(pasta, 'calculadora/data.js', '// outro valor\n'),
    'imagem': (pasta) => acrescentar(pasta, 'icons/portal-192.png', 'x'),
    'arquivo renomeado': (pasta) => renameSync(join(pasta, 'bosses.js'), join(pasta, 'chefes.js')),
    'código do próprio sw.js': (pasta) => writeFileSync(join(pasta, 'sw.js'), lerSw(pasta).replace('"Boss Watch"', '"Aviso"'))
  };
  for (const [nome, mudar] of Object.entries(mudancas)) {
    const pasta = copia(t);
    const antes = montarSw(pasta);
    mudar(pasta);
    assert.notEqual(versao(montarSw(pasta)), versao(antes), nome);
  }
});

test('sw gerado: o fim de linha não muda nada', (t) => {
  const pasta = copia(t);
  const textos = readdirSync(pasta, { recursive: true })
    .filter((arquivo) => statSync(join(pasta, arquivo)).isFile() && extname(arquivo) !== '.png');
  const gravar = (fim) => {
    for (const arquivo of textos) {
      const caminho = join(pasta, arquivo);
      writeFileSync(caminho, semCR(readFileSync(caminho, 'utf8')).replaceAll('\n', fim));
    }
    return montarSw(pasta);
  };
  const comLF = gravar('\n');
  assert.equal(gravar('\r\n'), comLF);
  assert.equal(montarSw(publico), comLF);
});

test('sw gerado: o que fica fora do offline não muda nada', (t) => {
  const pasta = copia(t);
  const antes = montarSw(pasta);
  for (const arquivo of ['og.png', 'robots.txt', 'sitemap.xml', '.DS_Store', 'icons/Thumbs.db']) acrescentar(pasta, arquivo, 'outra coisa');
  assert.equal(montarSw(pasta), antes);
});

test('sw gerado: bloco editado à mão é acusado, e gerar desfaz', (t) => {
  const edicoes = {
    'versão trocada': (sw) => sw.replace(versao(sw), '2026-v40'),
    'arquivo tirado da lista': (sw) => sw.replace('  "./app.js",\n', ''),
    'arquivo posto na lista': (sw) => sw.replace('  "./app.js",\n', '  "./app.js",\n  "./og.png",\n')
  };
  for (const [nome, editar] of Object.entries(edicoes)) {
    const pasta = copia(t);
    const certo = montarSw(pasta);
    const editado = editar(certo);
    assert.notEqual(editado, certo, nome);
    writeFileSync(join(pasta, 'sw.js'), editado);
    assert.equal(montarSw(pasta), certo, nome);
  }
});

test('sw gerado: sem as marcas, o gerador para em vez de adivinhar', (t) => {
  const pasta = copia(t);
  writeFileSync(join(pasta, 'sw.js'), lerSw(pasta).replace('// </gerado>\n', ''));
  assert.throws(() => montarSw(pasta), /marcas/);
});

test('sw gerado: tipo de arquivo desconhecido ou nome com espaço, # ou ? param o gerador', (t) => {
  // O Windows não deixa criar arquivo com "?", então os nomes são conferidos direto.
  for (const nome of ['dados.json', 'foto.jpg', 'sem-extensao', 'com espaco.js', 'a#b.js', 'a?b.js', 'pasta nova/a.js']) {
    assert.throws(() => conferir(nome), (erro) => erro.message.includes(nome), nome);
  }
  for (const nome of ['index.html', 'calculadora/calc-core.js', 'icons/portal-192.png']) conferir(nome);
  const pasta = copia(t);
  writeFileSync(join(pasta, 'dados.json'), '{}');
  assert.throws(() => montarSw(pasta), /dados\.json/);
});

test('sw gerado: npm run paginas gera o sw.js depois das páginas', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
  assert.match(scripts.paginas, /gerar-paginas\.mjs && node ferramentas\/gerar-sw\.mjs$/);
});
