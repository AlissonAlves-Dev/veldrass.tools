// Carrega scripts de public/ num contexto isolado, com os globais de mentira que o teste passar.
// Os de CLASSICOS rodam como script comum; os outros, como módulo, com import e export de verdade.
// O vm.SourceTextModule é experimental no Node e pede --experimental-vm-modules, que o `npm test` passa.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

export const PUBLICO = new URL('../public/', import.meta.url);

// A lista de exceções: os scripts de página que ainda não viraram módulo. Cada PR tira os seus, e no fim ela fica vazia.
export const CLASSICOS = new Set([
  'alerts.js', 'anuncio.js', 'app.js', 'backup-core.js', 'backup.js', 'boss-core.js', 'bosses.js', 'foco.js', 'home.js', 'registrar-sw.js',
  'calculadora/boss.js', 'calculadora/calc-core.js', 'calculadora/calc.js', 'calculadora/data.js', 'calculadora/importar-core.js',
  'calculadora/importar-guia.js', 'calculadora/importar.js', 'calculadora/salvo.js',
  'forja/data.js', 'forja/forja-core.js', 'forja/forja.js',
  'pets/pets-core.js', 'pets/pets.js',
  'pontos/pontos-core.js', 'pontos/pontos.js',
  'watch/agenda-core.js', 'watch/share-core.js', 'watch/watch-core.js'
]);
// Rodam fora das páginas (service worker e worker do relógio) e continuam scripts comuns.
export const WORKERS = new Set(['sw.js', 'alerts-tick.js']);

// Os módulos de um contexto: cada arquivo vira um só, e o import de um deles traz os outros.
function criarLigador(contexto, pasta, classicos) {
  const modulos = new Map();
  const criar = (url) => {
    if (!modulos.has(url.href)) {
      if (!vm.SourceTextModule) throw new Error('Para carregar módulos, rode com `npm test` (o Node precisa de --experimental-vm-modules).');
      modulos.set(url.href, new vm.SourceTextModule(readFileSync(url, 'utf8'), { context: contexto, identifier: url.href }));
    }
    return modulos.get(url.href);
  };
  const ligar = (pedido, de) => {
    const url = new URL(pedido, de.identifier);
    if (classicos.has(url.href.slice(pasta.href.length))) throw new Error(`${de.identifier} importa ${pedido}, que ainda é script comum`);
    return criar(url);
  };
  return { modulos, criar, ligar };
}

// Liga os módulos pedidos sem rodar nada: falha se um import não existe, se o nome não é exportado
// ou se ele aponta para um script comum. Não precisa de navegador.
export async function ligarModulos(arquivos, { pasta = PUBLICO, classicos = CLASSICOS } = {}) {
  const { criar, ligar } = criarLigador(vm.createContext({}), pasta, classicos);
  for (const arquivo of arquivos) {
    const modulo = criar(new URL(arquivo, pasta));
    if (modulo.status === 'unlinked') await modulo.link(ligar);
  }
}

// O pedaço de um arquivo até a marca `ate` (ou de `de` até ela), sem as linhas de import e export, para rodar como script.
export function recorte(arquivo, { de, ate, pasta = PUBLICO }) {
  const texto = readFileSync(new URL(arquivo, pasta), 'utf8');
  const inicio = de === undefined ? 0 : texto.indexOf(de);
  const fim = texto.indexOf(ate);
  if (inicio < 0 || fim < inicio) throw new Error(`${arquivo}: não achei o trecho entre ${JSON.stringify(de)} e ${JSON.stringify(ate)}`);
  return texto.slice(inicio, fim).replace(/^(import|export) .*$/gm, '');
}

// arquivos: caminhos a partir de public/, na ordem em que os scripts comuns têm de rodar.
// nomes: o que o teste quer ler, separado por vírgula (exportado por um módulo, ou global de um script comum).
// recortes: trechos que rodam por último, como script, e enxergam o que os módulos exportam.
// Cada chamada é um mundo novo: nada do que um teste muda vaza para outro.
export async function carregar(arquivos, { nomes = '', globais = {}, recortes = [], pasta = PUBLICO, classicos = CLASSICOS } = {}) {
  const contexto = vm.createContext(globais);
  const { modulos, criar, ligar } = criarLigador(contexto, pasta, classicos);
  const urls = arquivos.map((arquivo) => ({ url: new URL(arquivo, pasta), classico: classicos.has(arquivo) }));

  // Os scripts comuns primeiro: no navegador, um módulo só enxerga o global de um script que vem antes dele.
  for (const { url } of urls.filter((a) => a.classico)) new vm.Script(readFileSync(url, 'utf8'), { filename: url.href }).runInContext(contexto);
  for (const { url } of urls.filter((a) => !a.classico)) {
    const modulo = criar(url);
    if (modulo.status === 'unlinked') await modulo.link(ligar);
    await modulo.evaluate();
  }

  const exportados = new Map([...modulos.values()].flatMap((modulo) => Object.keys(modulo.namespace).map((nome) => [nome, modulo.namespace])));
  if (recortes.length) {
    for (const [nome, espaco] of exportados) Object.defineProperty(contexto, nome, { get: () => espaco[nome], configurable: true });
    for (const codigo of recortes) new vm.Script(codigo, { filename: 'recorte' }).runInContext(contexto);
  }

  const saida = {};
  for (const nome of nomes.split(',').map((n) => n.trim()).filter(Boolean)) {
    const espaco = exportados.get(nome);
    const doContexto = espaco ? null : new vm.Script(nome, { filename: 'pedido' });
    doContexto?.runInContext(contexto); // nome que não existe falha aqui, e não só no teste que o usar
    // Lê na hora do uso, para um `let` que muda depois aparecer atualizado.
    Object.defineProperty(saida, nome, { enumerable: true, get: espaco ? () => espaco[nome] : () => doContexto.runInContext(contexto) });
  }
  return saida;
}
