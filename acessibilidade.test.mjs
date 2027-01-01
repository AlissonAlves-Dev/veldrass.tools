import { runInNewContext } from 'node:vm';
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

test('acessibilidade: toda página começa pelo link de pular, com o cabeçalho e o rodapé fora do <main>', () => {
  for (const pagina of ['index.html', 'watch/index.html', 'calculadora/index.html', 'pets/index.html', 'forja/index.html', 'pontos/index.html']) {
    const html = readFileSync(new URL('./public/' + pagina, import.meta.url), 'utf8');
    assert.match(html, /<body[^>]*>\s*<a class="pular" href="#conteudo">/, pagina);
    const miolo = /<main id="conteudo" tabindex="-1">([\s\S]*)<\/main>/.exec(html);
    assert.ok(miolo, pagina + ': sem <main id="conteudo">');
    assert.doesNotMatch(miolo[1], /class="topbar"|<footer/, pagina);
    assert.match(html, /<script src="\/foco\.js"><\/script>/, pagina);
  }
});

// foco.js com um documento falso: só o que guardarFoco usa.
function focoFalso() {
  const doc = { body: {}, activeElement: null, addEventListener() {}, getElementById: (id) => doc.porId[id] || null, porId: {} };
  const elemento = (id = '') => ({
    id, isConnected: true, disabled: false, visivel: true, tabIndex: null,
    getClientRects() { return this.visivel ? [1] : []; },
    topo: 100,
    getBoundingClientRect() { return { top: this.topo, bottom: this.topo + 20 }; },
    matches() { return false; },
    focus() { doc.activeElement = this; }
  });
  const guardar = runInNewContext(readFileSync(new URL('./public/foco.js', import.meta.url), 'utf8') + ';guardarFoco', { document: doc, innerHeight: 800 });
  return { doc, elemento, guardar, bloco: { contains: () => true } };
}

test('foco: volta ao controle de mesmo id, vai para a reserva quando ele some e não puxa quem já saiu', () => {
  const { doc, elemento, guardar, bloco } = focoFalso();
  const redesenhar = (de) => { de.isConnected = false; doc.activeElement = doc.body; };

  let antes = elemento('botao'), depois = elemento('botao'), titulo = elemento();
  antes.focus();
  let volta = guardar(bloco);
  redesenhar(antes);
  doc.porId.botao = depois;
  volta(() => titulo);
  assert.equal(doc.activeElement, depois);

  volta = guardar(bloco);
  redesenhar(depois);
  doc.porId = {};
  volta(() => titulo);
  assert.equal(doc.activeElement, titulo);
  assert.equal(titulo.tabIndex, -1, 'um título precisa de tabindex para receber foco');

  // O controle novo nasceu longe dali e a tela não rola: vai para o título.
  antes = elemento('pvp');
  depois = elemento('pvp');
  depois.topo = 2000;
  antes.focus();
  volta = guardar(bloco);
  redesenhar(antes);
  doc.porId = { pvp: depois };
  volta(() => titulo);
  assert.equal(doc.activeElement, titulo);

  antes = elemento('calcular');
  antes.focus();
  volta = guardar(bloco);
  const outro = elemento('outro');
  outro.focus(); // a pessoa seguiu adiante enquanto calculava
  volta(() => titulo);
  assert.equal(doc.activeElement, outro);

  doc.activeElement = doc.body;
  guardar(bloco)(() => titulo);
  assert.equal(doc.activeElement, doc.body, 'sem foco no bloco, nada muda');
});
