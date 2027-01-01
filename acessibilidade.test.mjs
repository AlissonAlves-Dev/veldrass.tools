import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const publico = new URL('./public/', import.meta.url);
const arquivos = readdirSync(publico, { recursive: true }).map((file) => file.replaceAll('\\', '/')).filter((file) => /\.(html|js)$/.test(file));

// Todo <label> escrito no HTML ou dentro de um texto no JS precisa apontar o campo (for) ou ter o campo logo dentro.
// Os criados com createElement e o resto (nomes, teclado) quem confere é ferramentas/conferir-acessibilidade.mjs,
// que precisa do Chrome e por isso fica fora daqui.
const soltos = (texto) => [...texto.matchAll(/<label\b([^>]*)>(\s*<input\b)?/g)]
  .filter(([, atributos, campoDentro]) => !/\sfor=/.test(atributos) && !campoDentro)
  .map((achado) => `linha ${texto.slice(0, achado.index).split('\n').length}: ${achado[0]}`);

test('acessibilidade: a busca por <label> solto acha o que deve', () => {
  assert.deepEqual(soltos(`r.innerHTML='<label>Classe</label>';`), ['linha 1: <label>']);
  assert.deepEqual(soltos('<label class="x">Nível</label>\n<input />'), ['linha 1: <label class="x">']);
  assert.deepEqual(soltos('<label for="nivel">Nível</label> <label><input type="radio"> Ordem</label>'), []);
});

test('acessibilidade: nenhum <label> solto em public/', () => {
  const achados = arquivos.flatMap((file) => soltos(readFileSync(new URL(file, publico), 'utf8')).map((onde) => `${file}, ${onde}`));
  assert.deepEqual(achados, []);
});
