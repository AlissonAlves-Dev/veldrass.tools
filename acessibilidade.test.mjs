import { carregar } from './ferramentas/modulos.mjs';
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

test('anúncios: um anunciador por página, e nenhuma seção de resultado anunciada', () => {
  for (const pagina of ['index.html', 'watch/index.html', 'calculadora/index.html', 'pets/index.html', 'forja/index.html', 'pontos/index.html']) {
    const html = readFileSync(new URL(pagina, publico), 'utf8');
    assert.equal(html.split('<p id="anuncio" class="sr-only" role="status"></p>').length - 1, 1, pagina);
    assert.match(html, /<script src="\/anuncio\.js"><\/script>/, pagina);
    assert.doesNotMatch(html, /aria-live/, pagina);
    // Escondido e já com o texto, o leitor de tela pode não falar: esses avisos passam pelo anunciador.
    assert.doesNotMatch(html, /id="(linkbanner|agora-aviso|clock-notice|backup-status)"[^>]*role="status"/, pagina);
  }
  // A mensagem do backup recebe o foco: o nome do grupo é o texto dela, e por isso ela não é região anunciada.
  assert.match(readFileSync(new URL('index.html', publico), 'utf8'), /<div id="backup-status" role="group" aria-labelledby="backup-status"><\/div>/);
  assert.match(readFileSync(new URL('styles.css', publico), 'utf8'), /\.sr-only \{/);
});

// anuncio.js com um relógio falso: `passar` anda o tempo e roda o que venceu.
async function anunciadorFalso() {
  const ouvintes = {}, marcados = new Map(), falas = [];
  let agora = 0, numero = 0, texto = '';
  const alvo = { get textContent() { return texto; }, set textContent(v) { texto = v; if (v) falas.push(v); } };
  const contexto = {
    window: { setTimeout: (fn, ms) => { marcados.set(++numero, { fn, quando: agora + ms }); return numero; }, clearTimeout: (n) => marcados.delete(n) },
    document: { getElementById: () => alvo, addEventListener: (tipo, fn) => { ouvintes[tipo] = fn; } }
  };
  const api = await carregar(['anuncio.js'], { globais: contexto, nomes: 'anunciar, anunciarMudanca' });
  const passar = (ms) => {
    const fim = agora + ms;
    for (;;) {
      const [n, proximo] = [...marcados].sort((a, b) => a[1].quando - b[1].quando)[0] || [];
      if (!proximo || proximo.quando > fim) break;
      marcados.delete(n);
      agora = proximo.quando;
      proximo.fn();
    }
    agora = fim;
  };
  return { anunciar: api.anunciar, anunciarMudanca: api.anunciarMudanca, falas, passar, digitar: () => ouvintes.input(), texto: () => texto };
}

test('anúncios: espera 1 s sem digitação e fala uma vez a última frase', async () => {
  const a = await anunciadorFalso();
  for (const frase of ['um', 'dois', 'três']) { a.anunciar(frase, 'resultado'); a.passar(900); a.digitar(); }
  assert.deepEqual(a.falas, [], 'enquanto digita, nada');
  a.passar(1100);
  assert.deepEqual(a.falas, ['três']);
  a.passar(10000);
  assert.equal(a.texto(), '', 'depois sai da página');
  a.anunciar('três', 'resultado');
  a.passar(1100);
  assert.deepEqual(a.falas, ['três', 'três'], 'a mesma frase é falada de novo');
});

test('anúncios: assuntos diferentes saem juntos, e o resultado só quando a tela muda', async () => {
  const a = await anunciadorFalso();
  a.anunciarMudanca('resultado', 'tela 1', 'abriu');
  a.passar(1100);
  assert.deepEqual(a.falas, [], 'a abertura da página não é anunciada');
  a.anunciarMudanca('resultado', 'tela 1', 'igual');
  a.passar(1100);
  assert.deepEqual(a.falas, []);
  a.anunciarMudanca('resultado', 'tela 2', 'Fique com Hoje.');
  a.anunciarMudanca('resultado', 'tela 2', 'redesenho sem mudança');
  a.anunciar('Link copiado!');
  a.passar(1100);
  assert.deepEqual(a.falas, ['Fique com Hoje. Link copiado!']);
});

// foco.js com um documento falso: só o que guardarFoco usa.
async function focoFalso() {
  const doc = { body: {}, activeElement: null, addEventListener() {}, getElementById: (id) => doc.porId[id] || null, porId: {} };
  const elemento = (id = '') => ({
    id, isConnected: true, disabled: false, visivel: true, tabIndex: null,
    getClientRects() { return this.visivel ? [1] : []; },
    topo: 100,
    getBoundingClientRect() { return { top: this.topo, bottom: this.topo + 20 }; },
    matches() { return false; },
    focus() { doc.activeElement = this; }
  });
  const { guardarFoco: guardar } = await carregar(['foco.js'], { globais: { document: doc, innerHeight: 800 }, nomes: 'guardarFoco' });
  return { doc, elemento, guardar, bloco: { contains: () => true } };
}

test('foco: volta ao controle de mesmo id, vai para a reserva quando ele some e não puxa quem já saiu', async () => {
  const { doc, elemento, guardar, bloco } = await focoFalso();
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
