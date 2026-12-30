// Reescreve o bloco marcado do public/sw.js: a lista do cache offline e a versão do cache.
// Uso: npm run paginas (que roda este depois das páginas). sw-gerador.test.mjs confere se está em dia.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLICO = fileURLToPath(new URL('../public/', import.meta.url));

// Ficam fora do offline. Do sw.js, o que conta para a versão é o código fora do bloco.
const FORA = new Set(['sw.js', 'og.png', 'robots.txt', 'sitemap.xml']);
// Lixo do sistema, que o .gitignore já segura.
const LIXO = /(^|\/)(\.DS_Store|Thumbs\.db)$/;
// Os mesmos tipos que o server.mjs serve. Nos de texto, CRLF conta como LF.
const TEXTO = new Set(['.html', '.css', '.js', '.svg', '.webmanifest', '.txt', '.xml']);
const BINARIO = new Set(['.png']);

const BLOCO = /^\/\/ <gerado>.*\n[\s\S]*?^\/\/ <\/gerado>\n/gm;
const semCR = (texto) => texto.replace(/\r\n/g, '\n');

// Para com erro no que o gerador não sabe tratar, em vez de publicar um offline quebrado.
export function conferir(arquivo) {
  if (/[\s#?]/.test(arquivo)) throw new Error(`public/${arquivo}: nome com espaço, "#" ou "?". Renomeie o arquivo.`);
  const tipo = extname(arquivo);
  if (!TEXTO.has(tipo) && !BINARIO.has(tipo)) {
    throw new Error(`public/${arquivo}: tipo de arquivo desconhecido. Declare a extensão em ferramentas/gerar-sw.mjs (TEXTO ou BINARIO) e no server.mjs.`);
  }
}

function arquivosDoOffline(pasta) {
  const arquivos = readdirSync(pasta, { recursive: true })
    .map((arquivo) => arquivo.replaceAll('\\', '/'))
    .filter((arquivo) => statSync(join(pasta, arquivo)).isFile() && !LIXO.test(arquivo) && !FORA.has(arquivo))
    .sort();
  arquivos.forEach(conferir);
  return arquivos;
}

// O sw.js que a pasta deveria ter: o atual, com o bloco refeito.
export function montarSw(pasta = PUBLICO) {
  const atual = semCR(readFileSync(join(pasta, 'sw.js'), 'utf8'));
  if (atual.match(BLOCO)?.length !== 1) throw new Error('public/sw.js precisa ter um, e só um, bloco entre as marcas // <gerado> e // </gerado>.');

  const arquivos = arquivosDoOffline(pasta);
  const hash = createHash('sha256');
  // Nome e tamanho entram junto, para renomear ou mover conteúdo entre arquivos também contar.
  const somar = (nome, conteudo) => hash.update(`${nome}\0${conteudo.length}\0`).update(conteudo);
  somar('sw.js', Buffer.from(atual.replace(BLOCO, '')));
  for (const arquivo of arquivos) {
    const bytes = readFileSync(join(pasta, arquivo));
    somar(arquivo, TEXTO.has(extname(arquivo)) ? Buffer.from(semCR(bytes.toString('utf8'))) : bytes);
  }
  const versao = hash.digest('hex').slice(0, 12);

  // Cada index.html entra também pelo endereço da pasta, que é o que o navegador pede.
  const enderecos = arquivos.map((arquivo) => './' + arquivo)
    .flatMap((endereco) => (endereco.endsWith('/index.html') ? [endereco.slice(0, -'index.html'.length), endereco] : [endereco]))
    .sort();

  const bloco = [
    '// <gerado> por ferramentas/gerar-sw.mjs: não edite à mão; rode `npm run paginas`.',
    `const CACHE_NAME = PREFIX + "${versao}";`,
    'const APP_SHELL = [',
    enderecos.map((endereco) => `  ${JSON.stringify(endereco)}`).join(',\n'),
    '];',
    '// </gerado>',
    ''
  ].join('\n');
  return atual.replace(BLOCO, () => bloco);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arquivo = join(PUBLICO, 'sw.js');
  const novo = montarSw();
  if (semCR(readFileSync(arquivo, 'utf8')) === novo) console.log('sw.js já em dia.');
  else {
    writeFileSync(arquivo, novo);
    console.log('gerado: public/sw.js');
  }
}
