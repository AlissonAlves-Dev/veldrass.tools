// Compara o visual de duas versões de public/: o estilo calculado de cada elemento e a captura da página inteira.
// Uso: node ferramentas/comparar-visual.mjs [--antes main] [--depois public] [--saida pasta] [--so calc] [--ignorar seletor] [--css regras]
// --antes e --depois aceitam uma pasta ou uma referência do git. Precisa do Chrome instalado (ou CHROME=caminho).
// Sai com código 1 se houver diferença. O relatório com as capturas lado a lado fica em <saida>/comparacao.html.
// --ignorar: para marcação nova que ainda não aparece. Os elementos do seletor, e o que há dentro deles, ficam fora
// da leitura de estilo e do hover e foco forçados (um <span> não recebe foco, e forçado ele ganharia contorno);
// a captura da página continua valendo, então o que aparecer na tela ainda é apontado.
// --css: regras aplicadas nas duas versões, para neutralizar uma parte que mudou de propósito e provar que o resto não mudou.
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const arg = (nome, padrao) => { const i = process.argv.indexOf('--' + nome); return i > 0 ? process.argv[i + 1] : padrao; };
const temp = mkdtempSync(join(tmpdir(), 'visual-'));
const saida = resolve(arg('saida', join(tmpdir(), 'veldrass-visual')));
const LARGURAS = [1280, 900, 761, 760, 700, 500, 360]; // 761 e 760 cercam o corte do CSS
const IGNORAR = arg('ignorar', '');
const CSS_NAS_DUAS = arg('css', '');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- as duas versões ----------
function pasta(origem, nome) {
  if (existsSync(origem) && statSync(origem).isDirectory()) return resolve(origem);
  const destino = join(temp, nome);
  const git = (...a) => execFileSync('git', ['-C', raiz, ...a], { maxBuffer: 1 << 26 });
  for (const arquivo of git('ls-tree', '-r', '--name-only', origem, 'public/').toString().split('\n').filter(Boolean)) {
    const alvo = join(destino, arquivo.slice('public/'.length));
    mkdirSync(dirname(alvo), { recursive: true });
    writeFileSync(alvo, git('show', `${origem}:${arquivo}`));
  }
  return destino;
}
const versoes = { antes: pasta(arg('antes', 'main'), 'antes'), depois: pasta(arg('depois', join(raiz, 'public')), 'depois') };

// ---------- servidor: a mesma origem para as duas versões, trocando a pasta ----------
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const servindo = { pasta: versoes.antes, hora: 0, semHora: false };
const servidor = createServer((req, res) => {
  let caminho = new URL(req.url, 'http://x').pathname;
  if (caminho === '/api/time') {
    res.writeHead(servindo.semHora ? 500 : 200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ timestamp: servindo.hora }));
  }
  if (caminho.endsWith('/')) caminho += 'index.html';
  try {
    const corpo = readFileSync(join(servindo.pasta, normalize(caminho)));
    res.writeHead(200, { 'Content-Type': TIPOS[extname(caminho)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(corpo);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
const origem = `http://127.0.0.1:${servidor.address().port}`;

// ---------- Chrome pela porta de depuração ----------
const chrome = process.env.CHROME || [
  `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'
].find(existsSync);
const perfil = join(temp, 'chrome');
const processo = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--no-first-run', '--lang=pt-BR',
  // Desenho repetível: sem eles sobram pixels soltos diferentes entre duas capturas da mesma página.
  '--disable-partial-raster', '--disable-skia-runtime-opts', '--disable-threaded-animation', '--disable-threaded-scrolling', '--disable-checker-imaging', '--num-raster-threads=1', '--force-color-profile=srgb',
  '--remote-debugging-port=0', `--user-data-dir=${perfil}`,
  // Nada sai do computador: o Boss Watch não pode falar com o servidor de alertas de verdade.
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'], { stdio: 'ignore' });
let porta;
for (let i = 0; i < 100 && !porta; i++) {
  await espera(100);
  try { porta = readFileSync(join(perfil, 'DevToolsActivePort'), 'utf8').split('\n'); } catch { /* ainda abrindo */ }
}
const ws = new WebSocket(`ws://127.0.0.1:${porta[0]}${porta[1]}`);
await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = erro; });
let proximo = 0;
const pendentes = new Map();
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  const p = pendentes.get(m.id);
  if (!p) return;
  pendentes.delete(m.id);
  if (m.error) p.erro(new Error(`${p.metodo}: ${m.error.message}`)); else p.ok(m.result);
};
const cdp = (metodo, params = {}, sessionId) => new Promise((ok, erro) => {
  pendentes.set(++proximo, { ok, erro, metodo });
  ws.send(JSON.stringify({ id: proximo, method: metodo, params, sessionId }));
});

async function aba() {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const enviar = (metodo, params) => cdp(metodo, params, sessionId);
  const rodar = async (expressao) => {
    const r = await enviar('Runtime.evaluate', { expression: expressao, awaitPromise: true, returnByValue: true, timeout: 120000 });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  return { enviar, rodar, fechar: () => cdp('Target.closeTarget', { targetId }) };
}

// ---------- o que roda antes da página: relógio e sorteios fixos, dados salvos ----------
const preparoFixo = (agora, dados) => `(() => {
  const D = Date, AGORA = ${agora};
  window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [AGORA])); } static now() { return AGORA; } };
  performance.now = () => 1000;
  let s = 1; Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const st = window.setTimeout.bind(window);
  window.setTimeout = (f, ms, ...a) => (ms >= 3000 ? 0 : st(f, ms, ...a)); // o aviso flutuante não some no meio da captura
  window.setInterval = () => 0;
  delete window.Worker;
  window.confirm = () => true;
  window.alert = () => {};
  if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.resolve();
  if (!sessionStorage.getItem('semeado')) {
    localStorage.clear();
    Object.entries(${JSON.stringify(dados)}).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v)));
    sessionStorage.setItem('semeado', '1');
  }
  addEventListener('DOMContentLoaded', () => {
    const e = document.createElement('style'); e.dataset.comparar = ''; e.textContent = ${JSON.stringify('*{caret-color:transparent!important}' + CSS_NAS_DUAS)}; document.head.appendChild(e);
  });
})();`;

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

// ---------- cenários ----------
const HORA = Date.parse('2026-12-29T12:00:00-03:00');
const PERSONAGEM = {
  cls: 'wizard', level: 74, weapon: 143, magic: 41, magicBonus: 7, itemsDef: 101, shield: 39, huntEff: 14.4, hunt: 'forgotten_keep', stock: 400,
  critChance: 6.2, critMult: 151.5, petRarity: 'Rare', petLevel: 34, petStars: 2, petKeys: ['attack', 'critical_damage_percent', 'attack_speed_percent'], active: 'A',
  A: { atk: 12, def: 9, hp: 5, pas: 2, name: 'Hoje' }, B: { atk: 24, def: 4, hp: 0, pas: 0, name: 'Teste' },
  marks: { stone_golem: { dmg: 2, xp: 1, stage: 3 }, death_mage: { xp: 2 } }
};
const FRACO = { cls: 'warrior', level: 10, weapon: 5, itemsDef: 0, magic: 1, shield: 1, hunt: 'infernal_depths', stock: 10, active: 'B', petRarity: 'Uncommon', petLevel: 1, petKeys: ['defense'] };
const BUILDS = [{ name: 'Mago da Fortaleza', data: PERSONAGEM }, { name: 'Guerreiro novo', data: FRACO }];
const dadosCalc = { 'veldrass-calc-v1': PERSONAGEM, 'veldrass-calc-saves-v1': BUILDS };
const PETS_SALVOS = [
  { rarity: 'Rare', level: 34, stars: 2, keys: ['attack', 'critical_damage_percent', 'attack_speed_percent'] },
  { rarity: 'Rare', level: 40, stars: 5, keys: ['defense', 'attack_skill', 'defense_skill'] }
];
const ABRIR = `document.querySelectorAll('details').forEach((d) => { d.open = true; });`;

// Os textos colados da importação saem dos mesmos exemplos inventados do teste.
const teste = readFileSync(join(raiz, 'importar.test.mjs'), 'utf8');
const [de, ate] = [teste.indexOf('const NOME = '), teste.indexOf('const ATUAL = ')];
if (de < 0 || ate < 0) throw new Error('Não achei os textos de exemplo em importar.test.mjs.');
const colagens = runInNewContext(teste.slice(de, ate) + ';[colarPoder(), colarAtributos()]');
// Mascote morto: a conferência mostra um erro.
const comErro = runInNewContext(teste.slice(de, ate) + ';const p = { ...BASE, pet: { ...BASE.pet, hp: 0 } };[colarPoder(p), colarAtributos(p)]');
const colar = (texto) => `{ const a = document.getElementById('impTexto'); a.value = ${JSON.stringify(texto)}; a.dispatchEvent(new Event('change')); await espera(200); }`;

const BACKUP = `
  ${ABRIR}
  const arquivo = JSON.stringify(bkExportar(localStorage, Date.now()).arquivo);
  const builds = JSON.parse(localStorage.getItem('veldrass-calc-saves-v1'));
  localStorage.setItem('veldrass-calc-saves-v1', JSON.stringify([...builds, { name: 'Só neste aparelho', data: builds[0].data }]));
  localStorage.setItem('veldrass-boss-timer-v1', 'battle'); // parte que não vem no arquivo
  const t = new DataTransfer(); t.items.add(new File([arquivo], 'backup.json'));
  const entrada = document.getElementById('backup-arquivo'); entrada.files = t.files; entrada.dispatchEvent(new Event('change'));
  await ate(() => document.querySelector('#backup-revisao table'));`;

const CENARIOS = [
  { nome: 'inicio', url: '/' },
  { nome: 'inicio-backup', url: '/', dados: dadosCalc, roteiro: BACKUP },
  { nome: 'inicio-backup-aplicado', url: '/', dados: dadosCalc, roteiro: BACKUP + `document.querySelector('#backup-revisao .button-primary').click();` },
  { nome: 'inicio-entrada', url: '/', hora: HORA + 48.5 * 60000 },
  { nome: 'inicio-batalha', url: '/', hora: HORA + 58.5 * 60000 },
  { nome: 'inicio-sem-servidor', url: '/', semHora: true },
  { nome: 'watch', url: '/watch/' },
  { nome: 'watch-alertas', url: '/watch/', hora: HORA + 48.5 * 60000, // um boss com a entrada aberta
    dados: { 'veldrass-boss-alerts-v1': { on: true, sound: false, bosses: ['darius', 'varkhan'], leads: [5, 0] } },
    roteiro: `${ABRIR} document.getElementById('alert-test').click(); await ate(() => !document.getElementById('alert-banner').hidden);` },
  { nome: 'watch-filtro', url: '/watch/', // níveis escondidos, um deles com alerta: aparece o aviso do filtro
    dados: { 'veldrass-boss-alerts-v1': { on: true, sound: false, bosses: ['darius'], leads: [5, 0] }, 'veldrass-boss-view-v1': { order: 'spawn', hidden: [10, 20] } },
    roteiro: ABRIR },
  { nome: 'watch-sem-servidor', url: '/watch/', hora: HORA + 58.5 * 60000, semHora: true, // um boss em batalha
   
    roteiro: `${ABRIR} dispatchEvent(new Event('beforeinstallprompt', { cancelable: true })); await espera(300); document.querySelector('.toast').classList.add('visible');` },
  { nome: 'calc-vazia', url: '/calculadora/', roteiro: ABRIR },
  { nome: 'calc-cheia', url: '/calculadora/', dados: dadosCalc, roteiro: `${ABRIR} document.querySelectorAll('.partlabel').forEach((p) => p.click()); ${ABRIR} await espera(300);` },
  { nome: 'calc-morre', url: '/calculadora/', dados: { 'veldrass-calc-v1': FRACO }, roteiro: ABRIR },
  { nome: 'calc-link', url: '/calculadora/#s=' + Buffer.from(JSON.stringify(FRACO)).toString('base64'), dados: dadosCalc },
  { nome: 'calc-importar', url: '/calculadora/', dados: dadosCalc, roteiro: `${ABRIR} ${colar(colagens[0])} ${colar(colagens[1])} await ate(() => document.querySelector('.imp-tabela'));` },
  { nome: 'calc-importar-erro', url: '/calculadora/', dados: dadosCalc, roteiro: `${ABRIR} ${colar(comErro[0])} ${colar(comErro[1])} await ate(() => document.querySelector('.imp-erro'));` },
  { nome: 'calc-importar-meio', url: '/calculadora/', roteiro: `document.querySelector('#importbox details').open = true; ${colar(colagens[0])} ${colar('texto que não é do jogo, colado por engano')}` },
  { nome: 'calc-importado', url: '/calculadora/', dados: { ...dadosCalc, 'veldrass-calc-undo-v1': { quando: '29/12/2026, 12:00', data: FRACO } }, roteiro: ABRIR },
  { nome: 'pets-vazia', url: '/pets/' },
  { nome: 'pets-sem-status', url: '/pets/', dados: { 'veldrass-pets-v1': [{ rarity: 'Epic', level: 10, stars: 0, keys: [] }] } },
  { nome: 'pets-cheia', url: '/pets/', dados: { ...dadosCalc, 'veldrass-pets-v1': PETS_SALVOS }, roteiro: `await ate(() => document.querySelector('.advice')); ${ABRIR}` },
  // Um pet só com os melhores status para o foco aparece como "ideal".
  { nome: 'pets-ideal', url: '/pets/', dados: { ...dadosCalc, 'veldrass-pets-v1': PETS_SALVOS }, roteiro: `await ate(() => document.querySelector('.advice'));
    pets[0].keys = ranking().slice(0, pets[0].keys.length).map((r) => r.k); buildPet(0); renderUpgrade(); await ate(() => document.querySelector('.grade.good'));` },
  { nome: 'forja', url: '/forja/' },
  { nome: 'forja-metodos', url: '/forja/', dados: { 'veldrass-forja-v1': { nivel: 30, falta: 500, alvo: 60, extra: 10, estrategia: 'fixo', fixoId: 'arco:iron' } },
    roteiro: `${ABRIR} document.getElementById('mais-metodos').click();` },
  { nome: 'forja-alvo-baixo', url: '/forja/', roteiro: `const n = document.getElementById('nivel'); n.value = 50; n.dispatchEvent(new Event('input')); const a = document.getElementById('alvo'); a.value = 2; a.dispatchEvent(new Event('input'));` },
  { nome: 'pontos-vazia', url: '/pontos/' },
  { nome: 'pontos-ocupada', url: '/pontos/', roteiro: `document.getElementById('calcular').disabled = true;` },
  { nome: 'pontos-calculada', url: '/pontos/', dados: dadosCalc, roteiro: `
    document.getElementById('calcular').click(); await ate(() => document.getElementById('progresso')?.textContent === 'Pronto.' || document.querySelector('#bestiario details'));
    await ate(() => !document.getElementById('calcular').disabled);
    document.getElementById('pvpgo').click(); await ate(() => /Recalcular/.test(document.getElementById('pvpgo').textContent));
    ${ABRIR}` }
].filter((c) => c.nome.includes(arg('so', '')));

// ---------- captura ----------
async function parada(pagina) {
  let antes = '', iguais = 0;
  for (let i = 0; i < 100 && iguais < 3; i++) {
    await espera(80);
    const agora = await pagina.rodar('document.body.innerHTML.length + " " + document.documentElement.scrollHeight');
    iguais = agora === antes ? iguais + 1 : 0;
    antes = agora;
  }
}

async function fotografar(pagina, largura) {
  await pagina.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: 800, deviceScaleFactor: 1, mobile: largura <= 500 });
  await pagina.rodar('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
  await parada(pagina);
  await pagina.rodar(`document.querySelectorAll('*').forEach((e) => { if (e.scrollTop || e.scrollLeft) e.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }); scrollTo({ top: 0, left: 0, behavior: 'instant' });`);
  // Uma rolagem suave ainda em andamento deslocaria as medidas: espera a página ficar parada no topo.
  await pagina.rodar(`new Promise((r) => { let n = 0; const f = () => { if (scrollX || scrollY) { scrollTo({ top: 0, left: 0, behavior: 'instant' }); n = 0; } else n++; if (n >= 10) r(); else requestAnimationFrame(f); }; f(); })`);
  await espera(120);
  // Transição pela metade daria diferença falsa: leva todas ao fim antes de ler.
  await pagina.rodar('document.getAnimations().forEach((a) => a.finish())');
  const { saida: estilos, ignorados } = await pagina.rodar(ESTILOS);
  const { cssContentSize: t } = await pagina.enviar('Page.getLayoutMetrics');
  // Janela na altura da página, em vez de "capturar além da tela": assim o Chrome desenha também o cabeçalho fixo das tabelas.
  await pagina.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: Math.ceil(t.height), deviceScaleFactor: 1, mobile: largura <= 500 });
  await pagina.rodar('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
  await pagina.rodar('document.getAnimations().forEach((a) => a.finish())');
  const { data } = await pagina.enviar('Page.captureScreenshot', { format: 'png' });
  return { estilos, ignorados, png: data };
}

async function percorrer(versao, cenario, cobertura) {
  servindo.pasta = versoes[versao];
  servindo.hora = cenario.hora || HORA;
  servindo.semHora = !!cenario.semHora;
  const pagina = await aba();
  await pagina.enviar('Page.enable');
  await pagina.enviar('Network.enable');
  await pagina.enviar('Network.setBypassServiceWorker', { bypass: true });
  await pagina.enviar('Emulation.setTimezoneOverride', { timezoneId: 'America/Sao_Paulo' });
  await pagina.enviar('Page.addScriptToEvaluateOnNewDocument', { source: preparoFixo(servindo.hora, cenario.dados || {}) });
  await pagina.enviar('Emulation.setDeviceMetricsOverride', { width: LARGURAS[0], height: 800, deviceScaleFactor: 1, mobile: false });
  await pagina.enviar('Page.navigate', { url: origem + cenario.url });
  await espera(300);
  await pagina.rodar(`new Promise((r) => (document.readyState === 'complete' ? r() : addEventListener('load', r)))`);
  await parada(pagina);
  if (cenario.roteiro) {
    await pagina.rodar(`(async () => {
      const espera = (ms) => new Promise((r) => setTimeout(r, ms));
      const ate = async (f) => { for (let i = 0; i < 600; i++) { if (f()) return; await espera(100); } throw new Error('tempo esgotado: ' + f); };
      ${cenario.roteiro}
    })()`);
  }
  const fotos = {};
  const todas = async (sufixo) => {
    for (const largura of LARGURAS) {
      fotos[largura + sufixo] = await fotografar(pagina, largura);
      if (cobertura) { const c = await pagina.rodar(COBERTURA); c.tudo.forEach((s) => cobertura.tudo.add(s)); c.achados.forEach((s) => cobertura.achados.add(s)); }
    }
  };
  await todas('');
  // prefers-reduced-motion, numa largura só.
  await pagina.enviar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  fotos['1280-sem-movimento'] = await fotografar(pagina, 1280);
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
  for (const cenario of CENARIOS) {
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
      resultados.push({ cenario: cenario.nome, pagina: new URL(cenario.url, origem).pathname, chave, nome, estilos, pixels, ignorados, elementos: antes[chave].estilos.length });
    }
    const ruins = resultados.filter((r) => r.cenario === cenario.nome && (r.pixels !== 0 || r.estilos.length));
    console.log(`${cenario.nome.padEnd(24)} ${ruins.length ? 'DIFERENTE em ' + ruins.map((r) => r.chave).join(', ') : 'igual'}`);
  }
} finally {
  await cdp('Browser.close').catch(() => processo.kill());
  servidor.close();
  await espera(500);
  try { rmSync(temp, { recursive: true, force: true }); } catch { /* o Chrome ainda está soltando o perfil */ }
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

console.log(`\n${resultados.length} comparações (${new Set(resultados.map((r) => r.pagina)).size} páginas, ${CENARIOS.length} estados, larguras ${LARGURAS.join('/')}), ${resultados.reduce((n, r) => n + r.elementos, 0)} estilos de elemento lidos.`);
console.log(`Com diferença: ${ruins.length}.`);
if (fora) console.log(fora);
console.log(`Refeitas por falha de desenho (iguais na segunda vez): ${repetidas.length}${repetidas.length ? ' — ' + repetidas.join(', ') : ''}.`);
for (const r of ruins.slice(0, 8)) console.log(`- ${r.nome}: pixels ${r.pixels}; ${r.estilos.length} estilos; ${r.estilos.slice(0, 2).join(' | ')}`);
console.log(`Seletores sem nenhum elemento em nenhum estado (não cobertos): ${semElemento.length}${semElemento.length ? '\n  ' + semElemento.join('\n  ') : ''}`);
console.log(`Relatório: ${join(saida, 'comparacao.html')}`);
process.exit(ruins.length ? 1 : 0);
