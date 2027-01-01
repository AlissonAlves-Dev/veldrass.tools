// Guarda da passagem para módulos ES: o que ainda é script comum está numa lista (ferramentas/modulos.mjs),
// o resto é módulo de verdade, e nenhum arquivo volta a criar global por `window`. Também testa o carregador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Script } from 'node:vm';
import { carregar, CLASSICOS, ligarModulos, PUBLICO, recorte, WORKERS } from './ferramentas/modulos.mjs';
import { SITE } from './paginas/site.mjs';

const ler = (nome) => readFileSync(new URL(nome, PUBLICO), 'utf8');
const scripts = readdirSync(PUBLICO, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.js'));
const dePagina = scripts.filter((f) => !WORKERS.has(f));

test('módulos: a lista de exceções só tem scripts de página que existem', () => {
  assert.deepEqual([...CLASSICOS].filter((f) => !dePagina.includes(f)), []);
});

test('módulos: o que está na lista de exceções ainda não tem import nem export', () => {
  // Compilar como script comum falha com import ou export: quem virou módulo tem de sair da lista.
  for (const arquivo of CLASSICOS) assert.doesNotThrow(() => new Script(ler(arquivo)), `${arquivo}: virou módulo? Tire de CLASSICOS.`);
});

test('módulos: nas páginas, só o que está na lista de exceções vai sem type="module", e não há script escrito no HTML', () => {
  for (const { rota } of SITE.paginas) {
    const tags = [...ler(`.${rota}index.html`).matchAll(/<script\b([^>]*)>/g)].map(([, atributos]) => atributos);
    assert.ok(tags.length, rota);
    for (const atributos of tags) {
      const src = /\ssrc="\/([^"]+)"/.exec(atributos)?.[1];
      assert.ok(src, `${rota}: <script> sem src`);
      assert.equal(/\stype="module"/.test(atributos), !CLASSICOS.has(src), `${rota}: ${src}`);
    }
  }
});

test('módulos: todo import aponta para um módulo e para um nome que ele exporta', async () => {
  await ligarModulos(dePagina.filter((f) => !CLASSICOS.has(f)));
});

test('módulos: nenhum script de página cria global por window, globalThis ou self', () => {
  const ATRIBUI = /\b(?:window|globalThis|self)\s*(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*=(?!=)|Object\.(?:assign|defineProperty|defineProperties)\(\s*(?:window|globalThis|self)\b/;
  assert.deepEqual(dePagina.filter((f) => ATRIBUI.test(ler(f))), []);
});

// ---------- o carregador, com arquivos inventados ----------
async function comArquivos(arquivos, fazer) {
  const dir = mkdtempSync(join(tmpdir(), 'modulos-'));
  try {
    for (const [nome, texto] of Object.entries(arquivos)) writeFileSync(join(dir, nome), texto);
    await fazer(pathToFileURL(dir + sep));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const INVENTADOS = {
  'base.js': "const BASE = 10;\n",
  'nucleo.js': "export let vezes = 0;\nexport function contar() { vezes += 1; return BASE + passo; }\n",
  'tela.js': "import { contar } from './nucleo.js';\nconst dobro = () => contar() * 2;\nexport { dobro };\n",
};

test('carregador: módulo vê o global do script comum e o do teste, o let exportado anda e cada chamada é um mundo novo', () =>
  comArquivos(INVENTADOS, async (pasta) => {
    const abrir = (passo) => carregar(['tela.js', 'base.js', 'nucleo.js'], { pasta, classicos: new Set(['base.js']), globais: { passo }, nomes: 'dobro, vezes, BASE' });
    const a = await abrir(1), b = await abrir(5);
    assert.equal(a.dobro(), 22);
    assert.equal(a.vezes, 1);
    assert.equal(b.vezes, 0);
    assert.equal(b.dobro(), 30);
    assert.equal(a.BASE, 10);
  }));

test('carregador: o recorte roda depois, enxerga o que foi exportado e perde as linhas de import e export', () =>
  comArquivos({ ...INVENTADOS, 'grande.js': "import { contar } from './nucleo.js';\nconst soma = () => contar() + 1;\n// ---------- tela\nexport { soma };\n" }, async (pasta) => {
    const trecho = recorte('grande.js', { ate: '// ---------- tela', pasta });
    const c = await carregar(['base.js', 'nucleo.js'], { pasta, classicos: new Set(['base.js']), globais: { passo: 1 }, recortes: [trecho], nomes: 'soma' });
    assert.equal(c.soma(), 12);
    assert.throws(() => recorte('grande.js', { ate: 'marca que não existe', pasta }), /não achei o trecho/);
  }));

test('carregador: nome que ninguém exporta, import que não existe e import de script comum falham', () =>
  comArquivos({
    ...INVENTADOS,
    'errado.js': "import { naoExiste } from './nucleo.js';\nexport const x = naoExiste;\n",
    'preso.js': "import { BASE } from './base.js';\nexport const y = BASE;\n",
  }, async (pasta) => {
    const classicos = new Set(['base.js']);
    await assert.rejects(carregar(['nucleo.js'], { pasta, classicos, nomes: 'fantasma' }), /fantasma is not defined/);
    await assert.rejects(ligarModulos(['errado.js'], { pasta, classicos }), /naoExiste/);
    await assert.rejects(ligarModulos(['preso.js'], { pasta, classicos }), /ainda é script comum/);
  }));
