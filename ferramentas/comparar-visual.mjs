// Compara o visual de duas versões de public/: o estilo calculado de cada elemento e a captura da página inteira.
// Uso: node ferramentas/comparar-visual.mjs [--antes main] [--depois public] [--saida pasta] [--so calc] [--ignorar seletor] [--css regras]
// --antes e --depois aceitam uma pasta ou uma referência do git. Precisa do Chrome instalado (ou CHROME=caminho).
// Sai com código 1 se houver diferença ou erro dentro de uma página. O relatório com as capturas lado a lado fica em <saida>/comparacao.html.
// --ignorar: para marcação nova que ainda não aparece. Os elementos do seletor, e o que há dentro deles, ficam fora
// da leitura de estilo e do hover e foco forçados (um <span> não recebe foco, e forçado ele ganharia contorno);
// a captura da página continua valendo, então o que aparecer na tela ainda é apontado.
// --css: regras aplicadas nas duas versões, para neutralizar uma parte que mudou de propósito e provar que o resto não mudou.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { CENARIOS } from './cenarios.mjs';
import { aba, abrirCenario, ERROS, espera, fechar, parada, pasta, raiz } from './navegador.mjs';

const arg = (nome, padrao) => { const i = process.argv.indexOf('--' + nome); return i > 0 ? process.argv[i + 1] : padrao; };
const saida = resolve(arg('saida', join(tmpdir(), 'veldrass-visual')));
const LARGURAS = [1280, 900, 761, 760, 700, 500, 360]; // 761 e 760 cercam o corte do CSS
const IGNORAR = arg('ignorar', '');
const CSS_NAS_DUAS = arg('css', '');
const versoes = { antes: pasta(arg('antes', 'main'), 'antes'), depois: pasta(arg('depois', join(raiz, 'public')), 'depois') };

// ---------- estilo calculado de cada elemento ----------
const ESTILOS = `(() => {
  const saida = [];
  const ignorar = ${JSON.stringify(IGNORAR)};
  let ignorados = 0;
  const nome = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...e.classList].map((c) => '.' + c).join('');
  const ler = (e, pseudo) => {
    const s = getComputedStyle(e, pseudo);
    let t = '';
    for (const p of s) if (!p.startsWith('--')) t += p + ':' + s.getPropertyValue(p) + ';';
    return t;
  };
  const andar = (e, caminho) => {
    if (ignorar && e.matches(ignorar)) { ignorados++; return; }
    const r = e.getBoundingClientRect();
    let estilo = ler(e);
    // Posição na grade só tem efeito quando o pai é uma grade; fora dela não é diferença visual.
    if (e.parentElement && !getComputedStyle(e.parentElement).display.includes('grid')) estilo = estilo.replace(/grid-(column|row)-(start|end):[^;]*;/g, '');
    saida.push([caminho, 'caixa:' + [r.x, r.y, r.width, r.height].map((n) => n.toFixed(2)).join(' ') + ';' + estilo]);
    for (const p of ['::before', '::after']) if (!['none', 'normal'].includes(getComputedStyle(e, p).content)) saida.push([caminho + p, ler(e, p)]);
    if (e.placeholder) saida.push([caminho + '::placeholder', ler(e, '::placeholder')]);
    if (getComputedStyle(e).display === 'list-item') saida.push([caminho + '::marker', ler(e, '::marker')]);
    [...e.children].forEach((f, i) => { if (!['SCRIPT', 'STYLE'].includes(f.tagName)) andar(f, caminho + ' > ' + nome(f) + ':' + i); });
  };
  andar(document.body, 'body');
  return { saida, ignorados };
})()`;

// Seletores das folhas de estilo que acharam algum elemento: o resto a comparação não cobre.
const COBERTURA = `(() => {
  const tudo = [], achados = [];
  const andar = (arquivo, regras) => { for (const r of regras) {
    if (r.cssRules && !r.selectorText) andar(arquivo, r.cssRules);
    else if (r.selectorText) for (const s of r.selectorText.split(/,(?![^(]*\\))/)) {
      const chave = arquivo + ' | ' + s.trim();
      tudo.push(chave);
      const limpo = s.replace(/::?(hover|focus-visible|focus|before|after|placeholder|marker|-webkit-details-marker)/g, '').trim();
      if (document.querySelector(!limpo || /[>+~]$/.test(limpo) ? limpo + ' *' : limpo)) achados.push(chave);
    }
  } };
  for (const f of document.styleSheets) if (f.href) andar(new URL(f.href).pathname, f.cssRules);
  return { tudo, achados };
})()`;

// ---------- captura ----------
async function fotografar(pagina, largura, cenario, versao) {
  const janela = (altura) => pagina.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: largura <= 500 });
  const doisQuadros = () => pagina.rodar('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
  if (cenario.campo) await pagina.rodar('document.activeElement.blur()'); // a altura cheia é medida sem campo em foco
  await janela(800);
  await doisQuadros();
  await parada(pagina);
  if (cenario.campo) {
    await pagina.rodar(`document.querySelector(${JSON.stringify(cenario.campo)}).focus({ preventScroll: true })`);
    await doisQuadros();
    if (cenario.altura) await janela(cenario.altura);
    await doisQuadros();
    await parada(pagina);
  }
  await pagina.rodar(`document.querySelectorAll('*').forEach((e) => { if (e.scrollTop || e.scrollLeft) e.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }); scrollTo({ top: 0, left: 0, behavior: 'instant' });`);
  // Uma rolagem suave ainda em andamento deslocaria as medidas: espera a página ficar parada no topo.
  await pagina.rodar(`new Promise((r) => { let n = 0; const f = () => { if (scrollX || scrollY) { scrollTo({ top: 0, left: 0, behavior: 'instant' }); n = 0; } else n++; if (n >= 10) r(); else requestAnimationFrame(f); }; f(); })`);
  await espera(120);
  // Transição pela metade daria diferença falsa: leva todas ao fim antes de ler.
  await pagina.rodar('document.getAnimations().forEach((a) => a.finish())');
  if (cenario.exige && largura <= 760 && !await pagina.rodar(`!!document.querySelector(${JSON.stringify(cenario.exige)})`)) {
    ERROS.push(`${cenario.nome} (${versao}, ${largura} px): o estado não mostrou ${cenario.exige}`);
  }
  const { saida: estilos, ignorados } = await pagina.rodar(ESTILOS);
  if (!cenario.janela) {
    const { cssContentSize: t } = await pagina.enviar('Page.getLayoutMetrics');
    // Janela na altura da página, em vez de "capturar além da tela": assim o Chrome desenha também o cabeçalho fixo das tabelas.
    await janela(Math.ceil(t.height));
    await doisQuadros();
    await pagina.rodar('document.getAnimations().forEach((a) => a.finish())');
  }
  const { data } = await pagina.enviar('Page.captureScreenshot', { format: 'png' });
  return { estilos, ignorados, png: data };
}

async function percorrer(versao, cenario, cobertura) {
  const pagina = await abrirCenario(cenario, { pasta: versoes[versao], largura: LARGURAS[0], css: CSS_NAS_DUAS });
  const fotos = {};
  const todas = async (sufixo) => {
    for (const largura of LARGURAS) {
      fotos[largura + sufixo] = await fotografar(pagina, largura, cenario, versao);
      if (cobertura) { const c = await pagina.rodar(COBERTURA); c.tudo.forEach((s) => cobertura.tudo.add(s)); c.achados.forEach((s) => cobertura.achados.add(s)); }
    }
  };
  await todas('');
  // prefers-reduced-motion, numa largura só.
  await pagina.enviar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  fotos['1280-sem-movimento'] = await fotografar(pagina, 1280, cenario, versao);
  await pagina.enviar('Emulation.setEmulatedMedia', { features: [] });
  // Todos os elementos ao mesmo tempo com o mouse em cima e com o foco do teclado.
  await pagina.enviar('DOM.enable');
  await pagina.enviar('CSS.enable');
  const { root } = await pagina.enviar('DOM.getDocument', { depth: -1 });
  const { nodeIds } = await pagina.enviar('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'body *:not(script)' + (IGNORAR ? `:not(:is(${IGNORAR}), :is(${IGNORAR}) *)` : '') });
  await Promise.all(nodeIds.map((nodeId) => pagina.enviar('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover', 'focus', 'focus-visible'] })));
  await todas('-hover-foco');
  await pagina.fechar();
  return fotos;
}

// ---------- comparação ----------
function diferencasDeEstilo(a, b) {
  const lista = [];
  if (a.length !== b.length) lista.push(`elementos: ${a.length} -> ${b.length}`);
  const depois = new Map(b);
  for (const [caminho, estilo] of a) {
    const outro = depois.get(caminho);
    if (outro === undefined) lista.push(`${caminho}: sumiu`);
    else if (outro !== estilo) {
      const mapa = (t) => new Map(t.split(';').filter(Boolean).map((d) => [d.slice(0, d.indexOf(':')), d.slice(d.indexOf(':') + 1)]));
      const [x, y] = [mapa(estilo), mapa(outro)];
      const mudou = [...new Set([...x.keys(), ...y.keys()])].filter((p) => x.get(p) !== y.get(p));
      lista.push(`${caminho}: ${mudou.slice(0, 3).map((p) => `${p} ${x.get(p)} -> ${y.get(p)}`).join(', ')}`);
    }
  }
  return lista;
}

const comparador = await aba();
const pixelsDiferentes = async (a, b) => {
  if (a === b) return 0;
  return comparador.rodar(`(async () => {
    const abrir = async (d) => createImageBitmap(await (await fetch('data:image/png;base64,' + d)).blob());
    const [a, b] = [await abrir('${a}'), await abrir('${b}')];
    if (a.width !== b.width || a.height !== b.height) return 'tamanho ' + a.width + 'x' + a.height + ' -> ' + b.width + 'x' + b.height;
    const ler = (i) => { const c = new OffscreenCanvas(i.width, i.height).getContext('2d', { willReadFrequently: true }); c.drawImage(i, 0, 0); return new Uint32Array(c.getImageData(0, 0, i.width, i.height).data.buffer); };
    const [x, y] = [ler(a), ler(b)];
    let n = 0; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) n++;
    return n;
  })()`);
};

mkdirSync(saida, { recursive: true });
// Apaga só o que uma rodada anterior gravou: a pasta pode ter outras coisas.
for (const f of readdirSync(saida)) if (/-(antes|depois)\.png$|^comparacao\.html$/.test(f)) rmSync(join(saida, f));
const resultados = [];
const repetidas = [];
const cobertura = { tudo: new Set(), achados: new Set() };
try {
  for (const cenario of CENARIOS.filter((c) => c.nome.includes(arg('so', '')))) {
    const comparar = async () => {
      const antes = await percorrer('antes', cenario);
      const depois = await percorrer('depois', cenario, cobertura);
      const r = {};
      for (const chave of Object.keys(antes)) {
        r[chave] = { antes, depois, estilos: diferencasDeEstilo(antes[chave].estilos, depois[chave].estilos), ignorados: [antes[chave].ignorados, depois[chave].ignorados], pixels: await pixelsDiferentes(antes[chave].png, depois[chave].png) };
      }
      return r;
    };
    const feito = await comparar();
    // Estilos iguais com pixel diferente pode ser falha de desenho do Chrome: refaz até quatro vezes.
    // Uma diferença de verdade se repete; a repetição fica contada no resumo.
    const soPixel = () => Object.keys(feito).filter((k) => feito[k].pixels !== 0 && !feito[k].estilos.length);
    for (let i = 0; i < 4 && soPixel().length; i++) {
      const refeito = await comparar();
      for (const chave of soPixel()) if (refeito[chave].pixels === 0 && !refeito[chave].estilos.length) { feito[chave] = refeito[chave]; repetidas.push(`${cenario.nome}-${chave}`); }
    }
    for (const [chave, { antes, depois, estilos, ignorados, pixels }] of Object.entries(feito)) {
      const nome = `${cenario.nome}-${chave}`;
      for (const [v, f] of [['antes', antes], ['depois', depois]]) writeFileSync(join(saida, `${nome}-${v}.png`), Buffer.from(f[chave].png, 'base64'));
      resultados.push({ cenario: cenario.nome, pagina: cenario.url.split('#')[0], chave, nome, estilos, pixels, ignorados, elementos: antes[chave].estilos.length });
    }
    const ruins = resultados.filter((r) => r.cenario === cenario.nome && (r.pixels !== 0 || r.estilos.length));
    console.log(`${cenario.nome.padEnd(24)} ${ruins.length ? 'DIFERENTE em ' + ruins.map((r) => r.chave).join(', ') : 'igual'}`);
  }
} finally {
  await fechar();
}

const ruins = resultados.filter((r) => r.pixels !== 0 || r.estilos.length);
const semElemento = [...cobertura.tudo].filter((s) => !cobertura.achados.has(s));
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const somaIgnorados = (i) => resultados.reduce((n, r) => n + r.ignorados[i], 0);
const fora = [CSS_NAS_DUAS && `CSS aplicado nas duas versões (--css): ${CSS_NAS_DUAS}`, IGNORAR && `Fora da leitura de estilo (--ignorar "${IGNORAR}"): ${somaIgnorados(0)} elementos no antes e ${somaIgnorados(1)} no depois.`].filter(Boolean).join('\n');
writeFileSync(join(saida, 'comparacao.html'), `<!doctype html><meta charset="utf-8"><title>Antes e depois</title>
<style>body{font:14px system-ui;margin:20px;background:#222;color:#eee}a{color:#f1d18a}.par{display:flex;gap:12px;align-items:flex-start}.par figure{margin:0;flex:1;min-width:0}img{max-width:100%;border:1px solid #555}
.sobre{display:grid}.sobre img{grid-area:1/1}.sobre img+img{mix-blend-mode:difference}summary{cursor:pointer;padding:4px 0}.ruim{color:#ef6a62}</style>
<h1>${ruins.length ? ruins.length + ' comparações com diferença' : 'Nenhuma diferença'} em ${resultados.length}</h1>
<p>Na terceira imagem, preto quer dizer igual. ${esc(fora)}</p>
${resultados.map((r) => `<details${r.pixels !== 0 || r.estilos.length ? ' open' : ''}><summary class="${r.pixels !== 0 || r.estilos.length ? 'ruim' : ''}">${r.pagina} · ${r.cenario} · ${r.chave} · pixels diferentes: ${r.pixels} · estilos diferentes: ${r.estilos.length}</summary>
<pre>${esc(r.estilos.slice(0, 20).join('\n'))}</pre><div class="par"><figure><figcaption>antes</figcaption><img loading="lazy" src="${r.nome}-antes.png"></figure><figure><figcaption>depois</figcaption><img loading="lazy" src="${r.nome}-depois.png"></figure>
<figure><figcaption>diferença</figcaption><div class="sobre"><img loading="lazy" src="${r.nome}-antes.png"><img loading="lazy" src="${r.nome}-depois.png"></div></figure></div></details>`).join('\n')}`);

console.log(`\n${resultados.length} comparações (${new Set(resultados.map((r) => r.pagina)).size} páginas, ${new Set(resultados.map((r) => r.cenario)).size} estados, larguras ${LARGURAS.join('/')}), ${resultados.reduce((n, r) => n + r.elementos, 0)} estilos de elemento lidos.`);
console.log(`Com diferença: ${ruins.length}.`);
if (fora) console.log(fora);
console.log(`Refeitas por falha de desenho (iguais na segunda vez): ${repetidas.length}${repetidas.length ? ' — ' + repetidas.join(', ') : ''}.`);
for (const r of ruins.slice(0, 8)) console.log(`- ${r.nome}: pixels ${r.pixels}; ${r.estilos.length} estilos; ${r.estilos.slice(0, 2).join(' | ')}`);
console.log(`Seletores sem nenhum elemento em nenhum estado (não cobertos): ${semElemento.length}${semElemento.length ? '\n  ' + semElemento.join('\n  ') : ''}`);
console.log(`Erros dentro das páginas: ${ERROS.length}${ERROS.length ? '\n  ' + [...new Set(ERROS)].slice(0, 20).join('\n  ') : ''}`);
console.log(`Relatório: ${join(saida, 'comparacao.html')}`);
process.exit(ruins.length || ERROS.length ? 1 : 0);
