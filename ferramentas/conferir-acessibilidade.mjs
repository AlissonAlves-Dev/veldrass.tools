// Confere, nos mesmos estados do comparar-visual.mjs, se dá para usar o site com leitor de tela e só com teclado:
// campo, botão ou link sem nome; <label> solto; dois campos com o mesmo nome no mesmo grupo; coisa que se clica e o
// teclado não alcança; e os botões que abrem campos (▸) respondendo a Enter e espaço.
// Uso: node ferramentas/conferir-acessibilidade.mjs [--pasta public] [--so calc]
// --pasta aceita uma pasta ou uma referência do git (--pasta main mostra como estava). Precisa do Chrome (ou CHROME=caminho).
// Sai com código 1 se achar algum problema.
import { join } from 'node:path';
import { CENARIOS } from './cenarios.mjs';
import { abrirCenario, espera, fechar, pasta, raiz } from './navegador.mjs';

const arg = (nome, padrao) => { const i = process.argv.indexOf('--' + nome); return i > 0 ? process.argv[i + 1] : padrao; };
const LARGURAS = [1280, 360];
const CAMPOS = ['textbox', 'searchbox', 'spinbutton', 'combobox', 'listbox', 'checkbox', 'radio', 'slider', 'switch'];
const CONTROLES = [...CAMPOS, 'button', 'link', 'DisclosureTriangle'];
const TIPOS = { nome: 'sem nome', solto: 'label solto', repetido: 'nome repetido', clique: 'clique sem teclado', abre: '▸ sem teclado' };

// Como achar o elemento no relatório. O número identifica o elemento dentro do estado: o mesmo, visto duas vezes, conta uma.
const ONDE = `const numero = (e) => { const m = (window.__numeros ||= new Map()); if (!m.has(e)) m.set(e, m.size); return m.get(e); };
const onde = (e) => {
  const bloco = e.closest('section[id], details, header, footer, nav');
  const linha = e.closest('.row, tr');
  const texto = (linha ? linha.textContent : e.closest('label')?.textContent || e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
  return (bloco?.id ? '#' + bloco.id : bloco?.tagName.toLowerCase() || 'body') + ' ' + e.tagName.toLowerCase() + (e.type ? '[' + e.type + ']' : '') + (e.id ? '#' + e.id : '') + ' "' + texto + '"';
};`;

// O que dá para ver no documento, inclusive o que está escondido no momento.
const NO_DOCUMENTO = `(() => {
  ${ONDE}
  const campos = [...document.querySelectorAll('input:not([type="hidden"], [type="file"]), select, textarea')];
  const achados = [];
  for (const e of campos) if (!e.labels.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby')) achados.push(['nome', numero(e), onde(e)]);
  for (const l of document.querySelectorAll('label')) if (!l.control) achados.push(['solto', numero(l), onde(l)]);
  // Mão em cima quer dizer "clique aqui": o alvo precisa ser algo que o teclado alcance.
  for (const e of document.querySelectorAll('body *')) {
    const s = getComputedStyle(e);
    if (!e.onclick && !(s.cursor === 'pointer' && getComputedStyle(e.parentElement).cursor !== 'pointer')) continue;
    if (e.closest('button, a[href], input, select, textarea, summary') || e.closest('label')?.control) continue;
    achados.push(['clique', numero(e), onde(e)]);
  }
  return { campos: campos.length, achados };
})()`;

// Os nomes como o Chrome entrega ao leitor de tela.
async function nomes(pagina) {
  await pagina.enviar('DOM.enable');
  await pagina.enviar('Accessibility.enable');
  const { nodes } = await pagina.enviar('Accessibility.getFullAXTree', {});
  const achados = [], vistos = new Map();
  for (const no of nodes) {
    const papel = no.role?.value;
    if (no.ignored || !CONTROLES.includes(papel) || !no.backendDOMNodeId) continue;
    const { object } = await pagina.enviar('DOM.resolveNode', { backendNodeId: no.backendDOMNodeId });
    const { result } = await pagina.enviar('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true, functionDeclaration: `function () {
      ${ONDE}
      const e = this.nodeType === 1 ? this : this.parentElement;
      const grupos = [];
      for (let g = e.parentElement; g; g = g.parentElement) {
        if (g.matches('fieldset')) grupos.unshift(g.querySelector('legend')?.textContent || '');
        else if (g.matches('[role="group"]')) grupos.unshift(g.getAttribute('aria-label') || '');
      }
      return { numero: numero(e), onde: onde(e), grupos: grupos.join(' / ') };
    }` });
    const nome = (no.name?.value || '').trim();
    // Dica (title) ou texto de exemplo (placeholder) não contam como nome de campo.
    const fonte = no.name?.sources?.find((s) => s.value && !s.superseded);
    const fraco = CAMPOS.includes(papel) && ['title', 'placeholder'].includes(fonte?.attribute);
    if (!nome || fraco) achados.push(['nome', result.value.numero, result.value.onde]);
    else if (CAMPOS.includes(papel)) {
      const chave = `${result.value.grupos} > ${nome}`;
      if (vistos.has(chave)) achados.push(['repetido', result.value.numero, `"${chave}" em ${vistos.get(chave)} e em ${result.value.onde}`]);
      else vistos.set(chave, result.value.onde);
    }
  }
  return achados;
}

const TECLAS = {
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Espaço: { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' }
};

// Os botões que abrem e fecham um bloco de campos: Enter abre (ou fecha), espaço desfaz.
async function abrir(pagina) {
  const achados = [];
  const total = await pagina.rodar(`document.querySelectorAll('button[aria-expanded][aria-controls]').length`);
  for (let i = 0; i < total; i++) {
    const botao = `document.querySelectorAll('button[aria-expanded][aria-controls]')[${i}]`;
    const ler = () => pagina.rodar(`(() => { ${ONDE} const b = ${botao}; return { numero: numero(b), onde: onde(b), foco: document.activeElement === b, aberto: b.getAttribute('aria-expanded'), escondido: document.getElementById(b.getAttribute('aria-controls')).hidden }; })()`);
    await pagina.rodar(`${botao}.focus()`);
    let antes = await ler();
    if (!antes.foco) { achados.push(['abre', antes.numero, antes.onde + ': não recebe foco']); continue; }
    for (const [tecla, dados] of Object.entries(TECLAS)) {
      await pagina.enviar('Input.dispatchKeyEvent', { type: 'keyDown', ...dados });
      await pagina.enviar('Input.dispatchKeyEvent', { type: 'keyUp', ...dados });
      await espera(30);
      const depois = await ler();
      if (depois.aberto === antes.aberto || depois.escondido === antes.escondido) achados.push(['abre', antes.numero, `${antes.onde}: ${tecla} não abre nem fecha`]);
      antes = depois;
    }
  }
  return { total, achados };
}

const versao = pasta(arg('pasta', join(raiz, 'public')), 'conferir');
const paginas = new Map();
try {
  for (const cenario of CENARIOS.filter((c) => c.nome.includes(arg('so', '')))) {
    const rota = cenario.url.split('#')[0];
    if (!paginas.has(rota)) paginas.set(rota, { campos: 0, botoes: 0, achados: new Map(Object.keys(TIPOS).map((t) => [t, []])) });
    const p = paginas.get(rota);
    let doCenario = 0;
    for (const largura of LARGURAS) {
      const pagina = await abrirCenario(cenario, { pasta: versao, largura });
      // O que está dentro de um bloco recolhido o leitor de tela não recebe: abre todos para conferir.
      await pagina.rodar(`document.querySelectorAll('details').forEach((d) => { d.open = true; })`);
      await espera(200);
      const doc = await pagina.rodar(NO_DOCUMENTO);
      const achados = [...doc.achados, ...await nomes(pagina)];
      if (largura === LARGURAS[0]) {
        const teclado = await abrir(pagina);
        p.botoes = Math.max(p.botoes, teclado.total);
        achados.push(...teclado.achados);
      }
      p.campos = Math.max(p.campos, doc.campos);
      // De cada tipo, fica a lista do estado em que há mais: é a contagem da página.
      for (const tipo of Object.keys(TIPOS)) {
        const lista = [...new Map(achados.filter(([t]) => t === tipo).map(([, n, texto]) => [n, texto])).values()];
        doCenario = Math.max(doCenario, lista.length);
        if (lista.length > p.achados.get(tipo).length) p.achados.set(tipo, lista);
      }
      await pagina.fechar();
    }
    console.log(`${cenario.nome.padEnd(24)} ${doCenario ? 'com problema' : 'sem problema'}`);
  }
} finally {
  await fechar();
}

console.log(`\nDe cada tipo, a contagem no estado em que a página tem mais.\n${'página'.padEnd(16)}campos  ${Object.values(TIPOS).join('  ')}  ▸ conferidos`);
let total = 0;
for (const [rota, p] of paginas) {
  const contas = Object.entries(TIPOS).map(([tipo, titulo]) => { total += p.achados.get(tipo).length; return String(p.achados.get(tipo).length).padEnd(titulo.length); });
  console.log(`${rota.padEnd(16)}${String(p.campos).padEnd(8)}${contas.join('  ')}  ${p.botoes}`);
}
for (const [rota, p] of paginas) for (const [tipo, titulo] of Object.entries(TIPOS)) {
  const lista = p.achados.get(tipo);
  if (lista.length) console.log(`\n${rota} · ${titulo}:\n  ${lista.slice(0, 8).join('\n  ')}${lista.length > 8 ? `\n  … e mais ${lista.length - 8}` : ''}`);
}
console.log(total ? `\n${total} problema(s).` : '\nNenhum problema.');
process.exit(total ? 1 : 0);
