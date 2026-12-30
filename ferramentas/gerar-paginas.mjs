// Monta os public/**/index.html a partir de paginas/ (template, dados e conteúdo).
// Uso: npm run paginas. A saída vai para o repositório; paginas.test.mjs confere se está em dia.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE } from '../paginas/site.mjs';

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

function montarPagina(site, pagina) {
  const { nome, rota, titulo, descricao, classe, estilos = [], scripts, trechos = [], menu = true } = pagina;
  const marca = { ...site.marca, ...pagina.marca };
  const trecho = (tipo) => (trechos.includes(tipo) ? lerTexto(`paginas/conteudo/${nome}.${tipo}.html`) : '');
  // No topo, cada bloco opcional leva junto a linha em branco que o separa do anterior.
  const separado = (bloco) => (bloco ? '\n' + bloco : '');
  const links = site.menu.map((item) =>
    `          <a href="${item.rota}"${item.rota === rota ? ' aria-current="page"' : ''}>${escapar(item.rotulo)}</a>\n`);

  return preencher(lerTexto('paginas/modelo.html'), {
    titulo: escapar(titulo),
    descricao: escapar(descricao),
    url: site.base + rota,
    estilos: ['/styles.css', ...estilos].map((href) => `    <link rel="stylesheet" href="${href}" />\n`).join(''),
    classe: classe ? ` class="${classe}"` : '',
    marcaNome: escapar(marca.nome),
    marcaLema: escapar(marca.lema),
    marcaRotulo: escapar(marca.rotulo),
    menu: separado(menu ? `        <nav class="site-nav" aria-label="Ferramentas">\n${links.join('')}        </nav>\n` : ''),
    relogio: separado(trecho('relogio')),
    conteudo: lerTexto(`paginas/conteudo/${nome}.html`),
    rodape: trecho('rodape') || preencher(lerTexto('paginas/rodape.html'), { nota: trecho('nota') }),
    aviso: trecho('aviso'),
    scripts: scripts.map((src) => `    <script src="${src}" defer></script>\n`).join('')
  });
}

// Caminho do arquivo (a partir da raiz do projeto) → HTML da página.
export function montar(site = SITE) {
  return new Map(site.paginas.map((pagina) => [`public${pagina.rota}index.html`, montarPagina(site, pagina)]));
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
