// Confere se as 6 páginas funcionam sem rede: deixa o service worker instalar, derruba o servidor e abre cada uma de novo.
// Uso: node ferramentas/conferir-offline.mjs [--pasta public]
// --pasta aceita uma pasta ou uma referência do git. Precisa do Chrome (ou CHROME=caminho).
// Sai com código 1 se faltar arquivo no cache, se uma página não abrir ou não rodar sem rede, ou se algo der erro dentro dela.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { aba, ERROS, espera, fechar, origem, pasta, raiz, servir } from './navegador.mjs';
import { SITE } from '../paginas/site.mjs';

const arg = (nome, padrao) => { const i = process.argv.indexOf('--' + nome); return i > 0 ? process.argv[i + 1] : padrao; };
const versao = pasta(arg('pasta', join(raiz, 'public')), 'offline');
const lista = JSON.parse(readFileSync(join(versao, 'sw.js'), 'utf8').match(/const APP_SHELL = (\[[\s\S]*?\]);/)[1]);

// Só existe se o script da página rodou: o HTML publicado não traz isso.
const RODOU = {
  '/': `document.getElementById('agora-nome')?.textContent !== 'Sincronizando horário…'`,
  '/watch/': `document.querySelectorAll('#boss-grid .boss-card').length === 5 && [14, 15].includes(document.querySelectorAll('#agenda-list .agenda-row').length)`,
  '/calculadora/': `!!document.querySelector('#char input')`,
  '/pets/': `!!document.querySelector('#pet1 select')`,
  '/forja/': `!!document.querySelector('#setup input, #setup select')`,
  '/pontos/': `!!document.querySelector('#setup h2')`
};
const semSinal = SITE.paginas.filter(({ rota }) => !RODOU[rota]).map(({ rota }) => rota);
if (semSinal.length) throw new Error('Página nova sem sinal em RODOU: ' + semSinal.join(' '));

// A agenda do Boss Watch tem 14 ou 15 linhas conforme a hora, cada uma com um botão, e a hora sem rede é outra: as
// linhas ficam fora da contagem de controles, e o sinal do Boss Watch confere se elas apareceram.
const CONTROLES = `[...document.querySelectorAll('input, select, button, textarea')].filter((e) => !e.closest('#agenda-list')).length`;

const falhas = [];
servir({ pasta: versao, hora: Date.now(), fora: false });
const pagina = await aba('offline');
const abrir = async (rota) => {
  await pagina.enviar('Page.navigate', { url: origem + rota });
  await espera(300);
  await pagina.rodar(`new Promise((r) => (document.readyState === 'complete' ? r() : addEventListener('load', r)))`);
  await espera(700);
};

try {
  await pagina.enviar('Page.enable');
  await pagina.enviar('Network.enable');
  await abrir('/');
  // O cache é preenchido na instalação; o navigator.serviceWorker.ready só resolve depois dela.
  const guardados = await pagina.rodar(`navigator.serviceWorker.ready.then(async () => {
    const nome = (await caches.keys())[0];
    return (await (await caches.open(nome)).keys()).map((pedido) => new URL(pedido.url).pathname);
  })`);
  const faltam = lista.map((caminho) => caminho.slice(1)).filter((caminho) => !guardados.includes(caminho));
  console.log(`Cache offline: ${lista.length - faltam.length} de ${lista.length} arquivos.`);
  if (faltam.length) falhas.push('fora do cache: ' + faltam.join(', '));

  // O que a página mostra: se o sinal apareceu, quantos controles há e se o service worker é quem a serve.
  const estado = async (rota) => {
    await abrir(rota);
    return pagina.rodar(`({ rodou: !!(${RODOU[rota]}), controles: ${CONTROLES}, sw: !!navigator.serviceWorker.controller })`);
  };
  const online = {};
  for (const { rota } of SITE.paginas) online[rota] = await estado(rota);

  servir({ fora: true });
  // Prova de que a rede caiu mesmo: o robots.txt não está no cache e não pode vir.
  const caiu = await pagina.rodar(`fetch('/robots.txt', { cache: 'no-store' }).then(() => false, () => true)`);
  if (!caiu) falhas.push('o servidor de teste continuou respondendo');

  console.log(`\n${'página'.padEnd(16)}com rede        sem rede`);
  for (const { rota } of SITE.paginas) {
    const antes = online[rota], agora = await estado(rota);
    const erros = [!antes.rodou && 'o script não rodou nem com rede', !agora.sw && 'sem service worker', !agora.rodou && 'o script não rodou',
      agora.controles !== antes.controles && `${antes.controles} controles viraram ${agora.controles}`].filter(Boolean);
    console.log(`${rota.padEnd(16)}${(antes.controles + ' controles').padEnd(16)}${agora.controles} controles  ${erros.length ? erros.join('; ') : 'ok'}`);
    if (erros.length) falhas.push(`${rota}: ${erros.join('; ')}`);
  }
} finally {
  await fechar();
}

console.log(`\nErros dentro das páginas: ${ERROS.length}${ERROS.length ? '\n  ' + [...new Set(ERROS)].slice(0, 20).join('\n  ') : ''}`);
console.log(falhas.length || ERROS.length ? `Falhou:\n  ${falhas.join('\n  ') || 'erros nas páginas'}` : 'As 6 páginas abrem sem rede.');
process.exit(falhas.length || ERROS.length ? 1 : 0);
