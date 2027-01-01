// Monta os public/**/index.html a partir de paginas/ (template, dados e conteúdo).
// Uso: npm run paginas. A saída vai para o repositório; paginas.test.mjs confere se está em dia.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE } from '../paginas/site.mjs';
import { CLASSICOS } from './modulos.mjs';

const raiz = new URL('../', import.meta.url);
// No Windows o Git entrega os arquivos com CRLF; a montagem trabalha sempre com LF.
export const lerTexto = (caminho) => readFileSync(new URL(caminho, raiz), 'utf8').replace(/\r\n/g, '\n');

const escapar = (texto) => texto.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Uma marca sozinha na linha é trocada pela linha inteira (o bloco já termina em quebra de linha, ou é vazio).
function preencher(modelo, valores) {
  return modelo.replace(/^\{\{(\w+)\}\}\n|\{\{(\w+)\}\}/gm, (tudo, bloco, solta) => {
    const nome = bloco || solta;
    if (!(nome in valores)) throw new Error(`Marca sem valor no template: {{${nome}}}`);
    return valores[nome];
  });
}

// A data da versão do código do jogo, escrita pelo gerar-dados.mjs.
const dataDosDados = () => JSON.parse(lerTexto('paginas/dados-jogo.json')).data;

function fraseDosDados(data) {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  if (!partes) throw new Error(`paginas/dados-jogo.json: data inválida (${data})`);
  const [, ano, mes, dia] = partes;
  return `Dados do jogo de <time datetime="${data}">${dia}/${mes}/${ano}</time>.`;
}

// Página que usa os dados do jogo mostra a data no rodapé: onde a nota dela puser {{dadosDoJogo}}, ou numa nota só com a frase.
function notaDoRodape(nome, nota, dadosDoJogo, data) {
  if (!dadosDoJogo) return nota;
  if (!nota) return `        <p class="footer-note">\n          <span>${fraseDosDados(data)}</span>\n        </p>\n`;
  if (!nota.includes('{{dadosDoJogo}}')) throw new Error(`paginas/conteudo/${nome}.nota.html: falta a marca {{dadosDoJogo}}`);
  return preencher(nota, { dadosDoJogo: fraseDosDados(data) });
}

function montarPagina(site, pagina, data) {
  const { nome, rota, titulo, descricao, classe, estilos = [], scripts, trechos = [], ferramenta = 'Ferramenta', dadosDoJogo } = pagina;
  const marca = { ...site.marca, ...pagina.marca };
  const trecho = (tipo) => (trechos.includes(tipo) ? lerTexto(`paginas/conteudo/${nome}.${tipo}.html`) : '');
  // No topo, cada bloco opcional leva junto a linha em branco que o separa do anterior.
  const separado = (bloco) => (bloco ? '\n' + bloco : '');
  // Cada link leva o ícone e os dois nomes; o CSS escolhe o que aparece em cada largura.
  const links = site.menu.map((item) =>
    `          <a href="${item.rota}"${item.rota === rota ? ' aria-current="page"' : ''} aria-label="${escapar(item.rotulo)}">` +
    `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${item.icone}</svg>` +
    `<span class="longo">${escapar(item.rotulo)}</span><span class="curto">${escapar(item.curto)}</span></a>\n`);
  // O mesmo desenho vai para quem pedir {{icone_<nome>}} no miolo (os cartões da home).
  const icones = Object.fromEntries(site.menu.map((item) => [`icone_${item.nome}`, item.icone]));

  return preencher(lerTexto('paginas/modelo.html'), {
    titulo: escapar(titulo),
    descricao: escapar(descricao),
    url: site.base + rota,
    estilos: ['/styles.css', ...estilos].map((href) => `    <link rel="stylesheet" href="${href}" />\n`).join(''),
    classe: classe ? ` class="${classe}"` : '',
    marcaNome: escapar(marca.nome),
    marcaLema: escapar(marca.lema),
    menu: separado(`        <nav class="site-nav" aria-label="Ferramentas">\n${links.join('')}        </nav>\n`),
    relogio: separado(trecho('relogio')),
    conteudo: preencher(lerTexto(`paginas/conteudo/${nome}.html`), icones),
    rodape: preencher(lerTexto('paginas/rodape.html'), { nota: notaDoRodape(nome, trecho('nota'), dadosDoJogo, data), ferramenta }),
    aviso: trecho('aviso'),
    // O que ainda é script comum vai com defer; o que já é módulo, com type="module" (que também espera o HTML).
    scripts: scripts.map((src) => `    <script src="${src}" ${CLASSICOS.has(src.slice(1)) ? 'defer' : 'type="module"'}></script>\n`).join('')
  });
}

// Caminho do arquivo (a partir da raiz do projeto) → HTML da página.
export function montar(site = SITE, data = dataDosDados()) {
  return new Map(site.paginas.map((pagina) => [`public${pagina.rota}index.html`, montarPagina(site, pagina, data)]));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let mudaram = 0;
  for (const [arquivo, html] of montar()) {
    let atual = null;
    try { atual = lerTexto(arquivo); } catch (erro) { if (erro.code !== 'ENOENT') throw erro; }
    if (atual === html) continue; // não toca no que já está em dia
    writeFileSync(new URL(arquivo, raiz), html);
    console.log('gerado:', arquivo);
    mudaram++;
  }
  console.log(mudaram ? `${mudaram} página(s) atualizada(s).` : 'Páginas já em dia.');
}
