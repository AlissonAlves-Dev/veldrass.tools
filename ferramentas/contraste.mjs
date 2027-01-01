// Contraste de cada texto da página, com o fundo lido dos pixels: a página é fotografada com o texto transparente.
// Usado pelo conferir-acessibilidade.mjs. A conta é a da WCAG: 4,5 para texto pequeno e 3 para texto grande.
import { espera } from './navegador.mjs';

// Os textos à vista, com a cor, o tamanho e onde estão. "dentro" limita a um pedaço da página.
const textos = (dentro) => `(() => {
  const saida = [];
  const DENTRO = ${JSON.stringify(dentro || '')};
  const opac = (e) => { let o = 1; for (; e; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; };
  const sig = (e) => e.tagName.toLowerCase() + (e.id && !/\\d/.test(e.id) ? '#' + e.id : '') + [...e.classList].filter((c) => c !== 'alt').map((c) => '.' + c).join('');
  const recorte = (e, r) => {
    let x0 = r.left, y0 = r.top, x1 = r.right, y1 = r.bottom;
    for (let a = e; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.overflow !== 'visible' || s.overflowX !== 'visible') { const b = a.getBoundingClientRect(); x0 = Math.max(x0, b.left); y0 = Math.max(y0, b.top); x1 = Math.min(x1, b.right); y1 = Math.min(y1, b.bottom); }
    }
    return x1 - x0 > 1 && y1 - y0 > 1 ? [x0, y0, x1, y1] : null;
  };
  const juntar = (e, rects, cor, fs, peso, texto, pseudo) => {
    if (DENTRO && !e.closest(DENTRO)) return;
    if (getComputedStyle(e).visibility !== 'visible' || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || (!DENTRO && e.closest('.toast'))) return;
    const o = opac(e); if (o < 0.05) return;
    const caixas = rects.map((r) => recorte(e, r)).filter(Boolean);
    if (!caixas.length) return;
    const pai = e.closest('section[id], details, header, footer, nav, button');
    saida.push({ sel: (pai && pai !== e ? sig(pai) + ' ' : '') + sig(e) + (pseudo || ''), cor, o, fs: parseFloat(fs), peso: +peso, texto: texto.slice(0, 60), caixas });
  };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const e = n.parentElement, t = n.textContent.trim();
    if (!t || e.closest('script, style, option, noscript, .sr-only, svg, textarea')) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    const s = getComputedStyle(e);
    juntar(e, [...r.getClientRects()], s.color, s.fontSize, s.fontWeight, t);
  }
  for (const e of document.querySelectorAll('input, select, textarea')) {
    if (['checkbox', 'radio', 'file', 'hidden'].includes(e.type)) continue;
    const s = getComputedStyle(e), vazio = !e.value && e.placeholder;
    const ps = vazio ? getComputedStyle(e, '::placeholder') : s;
    const b = e.getBoundingClientRect(); if (!b.width) continue;
    const v = vazio ? e.placeholder : e.tagName === 'SELECT' ? e.selectedOptions[0]?.text || '' : e.value;
    if (v) juntar(e, [new DOMRect(b.x + 4, b.y + 4, b.width - 8, b.height - 8)], ps.color, s.fontSize, s.fontWeight, v, vazio ? '::placeholder' : ':valor');
  }
  for (const e of document.querySelectorAll('body *')) for (const pe of ['::before', '::after']) {
    const s = getComputedStyle(e, pe); const c = s.content;
    if (['none', 'normal', '""'].includes(c) || s.display === 'none') continue;
    const b = e.getBoundingClientRect(); if (!b.width) continue;
    juntar(e, [new DOMRect(b.x + 2, b.y + 2, Math.min(40, b.width - 4), b.height - 4)], s.color, s.fontSize, s.fontWeight, c, pe);
  }
  return saida;
})()`;

const SEM_TEXTO = '*,*::before,*::after,*::placeholder{-webkit-text-fill-color:transparent!important;text-shadow:none!important;transition:none!important;caret-color:transparent!important;text-decoration-color:transparent!important}';

const medir = (foto, lista) => `(async () => {
  const img = await createImageBitmap(await (await fetch('data:image/png;base64,${foto}')).blob());
  const c = new OffscreenCanvas(img.width, img.height).getContext('2d', { willReadFrequently: true }); c.drawImage(img, 0, 0);
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const hex = (a) => '#' + a.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  return ${JSON.stringify(lista)}.map((t) => {
    const [r, g, b, a = 1] = t.cor.match(/[\\d.]+/g).map(Number);
    const alfa = a * t.o; let pior = null;
    for (const [x0, y0, x1, y1] of t.caixas) {
      const x = Math.max(0, Math.floor(x0)), y = Math.max(0, Math.floor(y0)), w = Math.min(img.width - x, Math.ceil(x1 - x0)), h = Math.min(img.height - y, Math.ceil(y1 - y0));
      if (w < 1 || h < 1) continue;
      const d = c.getImageData(x, y, w, h).data;
      const conta = new Map();
      for (let i = 0; i < d.length; i += 4) { const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; conta.set(k, (conta.get(k) || 0) + 1); }
      const total = d.length / 4;
      // Fundo: as cores que ocupam ao menos 8% da caixa; vale a pior delas (bordas e pontos soltos ficam de fora).
      let cores = [...conta].filter(([, n]) => n >= total * 0.08).map(([k]) => k);
      if (!cores.length) cores = [[...conta].sort((p, q) => q[1] - p[1])[0][0]];
      for (const k of cores) {
        const bg = [k >> 16, (k >> 8) & 255, k & 255];
        const fg = [r, g, b].map((v, i) => v * alfa + bg[i] * (1 - alfa));
        const [hi, lo] = [L(fg), L(bg)].sort((p, q) => q - p);
        const razao = (hi + 0.05) / (lo + 0.05);
        if (!pior || razao < pior.razao) pior = { razao, fg: hex(fg), bg: hex(bg) };
      }
    }
    const grande = t.fs >= 24 || (t.fs >= 18.66 && t.peso >= 700);
    return pior && { sel: t.sel, texto: t.texto, min: grande ? 3 : 4.5, ...pior };
  }).filter(Boolean);
})()`;

// Sem "dentro", mede a página inteira (a janela fica da altura dela). Com "dentro", mede só o que está na janela agora.
export async function contraste(pagina, largura, dentro) {
  if (!dentro) {
    const { cssContentSize: t } = await pagina.enviar('Page.getLayoutMetrics');
    await pagina.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: Math.ceil(t.height), deviceScaleFactor: 1, mobile: largura <= 500 });
    await espera(200);
    await pagina.rodar('scrollTo(0, 0)');
  }
  await pagina.rodar('document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* sem fim */ } })');
  const lista = await pagina.rodar(textos(dentro));
  if (!lista.length) return [];
  // O aviso flutuante fica por cima da página: fora dela, some da foto.
  const esconder = SEM_TEXTO + (dentro ? '' : '.toast{display:none!important}');
  await pagina.rodar(`{ const s = document.createElement('style'); s.id = 'sem-texto'; s.textContent = ${JSON.stringify(esconder)}; document.head.appendChild(s); }`);
  await espera(120);
  const { data } = await pagina.enviar('Page.captureScreenshot', { format: 'png' });
  const medidos = await pagina.rodar(medir(data, lista));
  await pagina.rodar(`document.getElementById('sem-texto').remove()`);
  return medidos;
}

// O mesmo com o mouse em cima de tudo o que muda com ele: só os textos de dentro desses elementos.
export async function contrasteComMouse(pagina, largura) {
  const alvos = await pagina.rodar(`(() => {
    const bases = [];
    const andar = (regras) => { for (const r of regras) {
      if (r.cssRules && !r.selectorText) andar(r.cssRules);
      else if (r.selectorText) for (const s of r.selectorText.split(/,(?![^(]*\\))/)) if (s.includes(':hover')) bases.push(s.slice(0, s.indexOf(':hover')).trim());
    } };
    for (const f of document.styleSheets) if (f.href) andar(f.cssRules);
    let n = 0;
    for (const base of bases) document.querySelectorAll(base || '*').forEach((e) => { e.dataset.mouse = ''; n++; });
    return { bases, n };
  })()`);
  if (!alvos.n) return [];
  await pagina.enviar('DOM.enable');
  await pagina.enviar('CSS.enable');
  const { root } = await pagina.enviar('DOM.getDocument', { depth: -1 });
  const { nodeIds } = await pagina.enviar('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-mouse]' });
  for (const nodeId of nodeIds) await pagina.enviar('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] });
  const medidos = await contraste(pagina, largura, '[data-mouse]');
  for (const nodeId of nodeIds) await pagina.enviar('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
  return medidos;
}
