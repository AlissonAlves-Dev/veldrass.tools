// O que as conferências de navegador (visual, acessibilidade e offline) dividem: as versões de public/, o servidor local
// e o Chrome sem janela, com relógio e sorteios fixos. Nada sai do computador. Precisa do Chrome (ou CHROME=caminho).
// Toda exceção solta numa página, e todo script que não carrega, entra em ERROS: quem usa confere no fim.
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HORA } from './cenarios.mjs';

export const raiz = fileURLToPath(new URL('../', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'visual-'));
export const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Uma pasta, ou o public/ de uma referência do git copiado para um lugar temporário.
export function pasta(origem, nome) {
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
// ---------- servidor: a mesma origem para as duas versões, trocando a pasta ----------
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const servindo = { pasta: '', hora: 0, semHora: false, fora: false };
const servidor = createServer((req, res) => {
  if (servindo.fora) return req.socket.destroy(); // para o navegador, é como ficar sem rede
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
export const origem = `http://127.0.0.1:${servidor.address().port}`;
// Para quem navega sem o abrirCenario: de que pasta servir, e se o servidor está no ar.
export const servir = (mudancas) => Object.assign(servindo, mudancas);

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
// O que deu errado dentro de qualquer página, com o rótulo de quem a abriu.
export const ERROS = [];
const rotulos = new Map(); // sessão do Chrome -> rótulo da aba
const pedidos = new Map(); // pedido de script em andamento -> caminho
function anotar({ method, params, sessionId }) {
  const rotulo = rotulos.get(sessionId);
  if (method === 'Runtime.exceptionThrown') {
    const { exception, text } = params.exceptionDetails;
    ERROS.push(`${rotulo}: ${(exception?.description || exception?.value || text).toString().split('\n')[0]}`);
  } else if (method === 'Network.requestWillBeSent' && params.type === 'Script') {
    pedidos.set(params.requestId, new URL(params.request.url).pathname);
  } else if (method === 'Network.responseReceived' && params.type === 'Script' && params.response.status >= 400) {
    ERROS.push(`${rotulo}: script ${new URL(params.response.url).pathname} respondeu ${params.response.status}`);
  } else if (method === 'Network.loadingFailed' && params.type === 'Script' && !params.canceled) {
    ERROS.push(`${rotulo}: script ${pedidos.get(params.requestId)} não carregou (${params.errorText})`);
  }
}
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.method) return anotar(m);
  const p = pendentes.get(m.id);
  if (!p) return;
  pendentes.delete(m.id);
  if (m.error) p.erro(new Error(`${p.metodo}: ${m.error.message}`)); else p.ok(m.result);
};
const cdp = (metodo, params = {}, sessionId) => new Promise((ok, erro) => {
  pendentes.set(++proximo, { ok, erro, metodo });
  ws.send(JSON.stringify({ id: proximo, method: metodo, params, sessionId }));
});

export async function aba(rotulo = 'aba') {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const enviar = (metodo, params) => cdp(metodo, params, sessionId);
  const rodar = async (expressao) => {
    const r = await enviar('Runtime.evaluate', { expression: expressao, awaitPromise: true, returnByValue: true, timeout: 120000 });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  rotulos.set(sessionId, rotulo);
  await enviar('Runtime.enable');
  return { enviar, rodar, fechar: () => cdp('Target.closeTarget', { targetId }) };
}

// ---------- o que roda antes da página: relógio e sorteios fixos, dados salvos ----------
const preparoFixo = (agora, dados, css) => `(() => {
  const D = Date, AGORA = ${agora};
  window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [AGORA])); } static now() { return AGORA; } };
  performance.now = () => 1000 + (window.__passou || 0); // uma ferramenta anda o relógio somando a __passou
  let s = 1; Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const st = window.setTimeout.bind(window);
  window.setTimeout = (f, ms, ...a) => (ms >= 3000 ? 0 : st(f, ms, ...a)); // o aviso flutuante não some no meio da captura
  window.__tiques = []; // os de 1 s ficam guardados, para a ferramenta rodar quando quiser
  window.setInterval = (f, ms) => { if (ms === 1000) window.__tiques.push(f); return 0; };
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
    const e = document.createElement('style'); e.dataset.comparar = ''; e.textContent = ${JSON.stringify('*{caret-color:transparent!important}' + css)}; document.head.appendChild(e);
  });
})();`;

// Espera a página parar de mudar.
export async function parada(pagina) {
  let antes = '', iguais = 0;
  for (let i = 0; i < 100 && iguais < 3; i++) {
    await espera(80);
    const agora = await pagina.rodar('document.body.innerHTML.length + " " + document.documentElement.scrollHeight');
    iguais = agora === antes ? iguais + 1 : 0;
    antes = agora;
  }
}

// Uma aba nova já no estado do cenário, com a versão pedida de public/.
export async function abrirCenario(cenario, { pasta: servir, largura = 1280, css = '', antes = '' }) {
  servindo.pasta = servir;
  servindo.hora = cenario.hora || HORA;
  servindo.semHora = !!cenario.semHora;
  const pagina = await aba(`${cenario.nome || cenario.url} (${basename(servir)})`);
  await pagina.enviar('Page.enable');
  await pagina.enviar('Network.enable');
  await pagina.enviar('Network.setBypassServiceWorker', { bypass: true });
  await pagina.enviar('Emulation.setTimezoneOverride', { timezoneId: 'America/Sao_Paulo' });
  await pagina.enviar('Page.addScriptToEvaluateOnNewDocument', { source: preparoFixo(servindo.hora, cenario.dados || {}, css) + antes });
  await pagina.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: 800, deviceScaleFactor: 1, mobile: largura <= 500 });
  if (cenario.toque) await pagina.enviar('Emulation.setTouchEmulationEnabled', { enabled: true });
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
  return pagina;
}

export async function fechar() {
  await cdp('Browser.close').catch(() => processo.kill());
  servidor.close();
  await espera(500);
  try { rmSync(temp, { recursive: true, force: true }); } catch { /* o Chrome ainda está soltando o perfil */ }
}
