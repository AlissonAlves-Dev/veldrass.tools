// Confere, nos mesmos estados do comparar-visual.mjs, se dá para usar o site com leitor de tela e só com teclado:
// campo, botão ou link sem nome; <label> solto; dois campos com o mesmo nome no mesmo grupo; coisa que se clica e o
// teclado não alcança; linha de tabela sem cabeçalho; e os botões que abrem campos (▸) respondendo a Enter e espaço.
// Depois, o foco em cada ação que redesenha um pedaço da tela, o link de pular e o cabeçalho e o rodapé fora do <main>.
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
const TIPOS = { nome: 'sem nome', solto: 'label solto', repetido: 'nome repetido', clique: 'clique sem teclado', abre: '▸ sem teclado', linha: 'linha sem cabeçalho' };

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
  // Numa tabela, o leitor de tela precisa saber de que linha é cada número.
  for (const tr of document.querySelectorAll('table tr')) {
    if (tr.cells.length < 2 || !tr.querySelector(':scope > td')) continue;
    if (!tr.querySelector(':scope > [role="rowheader"], :scope > th[scope="row"]')) achados.push(['linha', numero(tr), onde(tr)]);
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
  Espaço: { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }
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
    for (const [tecla, dados] of Object.entries(TECLAS).filter(([t]) => t !== 'Tab')) {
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

// ---------- o foco depois de uma ação ----------
// Cada ação é feita com o foco no controle. Depois dela o foco tem de estar no destino (sem destino: no controle de mesmo
// id) e continuar à vista (quando o conteúdo encolhe a rolagem muda sozinha, então o que se mede é isso) e, se não começou num campo de texto, não pode terminar num: no celular abriria o teclado.
const q = (seletor) => `document.querySelector('${seletor}')`;
const MUDA = `alvo.selectedIndex = (alvo.selectedIndex + 1) % alvo.options.length; alvo.dispatchEvent(new Event('change', { bubbles: true }));`;
const PRONTO = `await ate(() => !document.getElementById('calcular').disabled && document.getElementById('progresso').textContent === 'Pronto.');`;
const ACOES = [
  { nome: 'trocar a classe', cenario: 'calc-cheia', alvo: q('#c-cls'), codigo: MUDA },
  { nome: 'trocar a caçada', cenario: 'calc-cheia', alvo: q('#c-hunt'), codigo: MUDA },
  { nome: 'ativar o outro build', cenario: 'calc-cheia', alvo: q('.sc-activate'), tecla: 'Enter', destino: '#scB h2' },
  { nome: 'desmarcar bônus do pet', cenario: 'calc-cheia', alvo: `[...document.querySelectorAll('#petbonus input')].find((i) => i.checked)`, tecla: 'Espaço' },
  { nome: 'salvar build pelo botão', cenario: 'calc-cheia', alvo: q('.save-form button'), tecla: 'Enter', destino: '#save-ok' },
  { nome: 'salvar build com Enter no nome', cenario: 'calc-cheia', alvo: q('.save-form input'), tecla: 'Enter', destino: '#save-name' },
  { nome: 'excluir build salvo', cenario: 'calc-cheia', alvo: `[...document.querySelectorAll('.save-row button')].find((b) => b.textContent === 'Excluir')`, tecla: 'Enter', destino: '#savesbox summary' },
  { nome: 'trocar o aparelho da importação', cenario: 'calc-importar-meio', alvo: `document.querySelectorAll('.imp-aparelho button')[1]`, tecla: 'Enter', destino: '.imp-aparelho button:nth-child(2)' },
  { nome: 'trocar a raridade do pet', cenario: 'pets-cheia', alvo: q('#rarity0'), codigo: MUDA },
  { nome: 'resetar os status do pet', cenario: 'pets-cheia', alvo: q('#reset0'), tecla: 'Enter' },
  { nome: 'trocar o foco PvE/PvP', cenario: 'pets-cheia', alvo: q('#goal'), codigo: MUDA },
  // O botão fica no fim da lista que ele abre: desce junto, sem ser redesenhado.
  { nome: 'ver mais métodos', cenario: 'forja-metodos', alvo: `(document.getElementById('mais-metodos').click(), document.getElementById('mais-metodos'))`, tecla: 'Enter', podeSair: true },
  { nome: 'calcular os pontos', cenario: 'pontos-vazia', alvo: q('#calcular'), tecla: 'Enter', espera: PRONTO },
  { nome: 'calcular o PvP', cenario: 'pontos-vazia', alvo: q('#pvpgo'), tecla: 'Enter', espera: `await ate(() => /Recalcular/.test(document.getElementById('pvpgo').textContent));`, destino: '#pvpgo, #pvp h2' },
  { nome: 'dispensar o alerta', cenario: 'watch-alertas', alvo: q('#alert-dismiss'), tecla: 'Enter', destino: 'details.alerts:first-of-type summary' },
  { nome: 'mostrar o nível escondido', cenario: 'watch-filtro', alvo: q('#filter-show'), tecla: 'Enter', destino: '#level-10' },
  { nome: 'linha da agenda que passou', cenario: 'watch', alvo: q('.agenda-row button'), codigo: `renderAgenda(Date.parse(alvo.closest('li').querySelector('time').getAttribute('datetime')) + 11 * 60000);`, destino: '#agenda-title' },
  { nome: 'aplicar o backup', cenario: 'inicio-backup', alvo: q('#backup-revisao .button-primary'), tecla: 'Enter', destino: '#backup-status' },
  { nome: 'desfazer o backup', cenario: 'inicio-backup-aplicado', alvo: q('#backup-desfazer button'), tecla: 'Enter', destino: '#backup-status' }
];

const TEXTO = 'textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"])';
async function tecla(pagina, nome) {
  await pagina.enviar('Input.dispatchKeyEvent', { type: 'keyDown', ...TECLAS[nome] });
  await pagina.enviar('Input.dispatchKeyEvent', { type: 'keyUp', ...TECLAS[nome] });
}
const roteiro = (corpo) => `(async () => {
  const ate = async (teste) => { for (let i = 0; i < 600 && !teste(); i++) await new Promise((r) => setTimeout(r, 100)); };
  ${corpo} })()`;

// Devolve o que deu errado, ou null.
async function conferirAcao(pagina, { alvo, codigo, tecla: qual, espera: depois, destino, podeSair }) {
  const antes = await pagina.rodar(`(() => {
    window.confirm = () => true;
    document.querySelectorAll('details').forEach((d) => { d.open = true; });
    const alvo = window.__alvo = ${alvo};
    if (!alvo) return null;
    alvo.scrollIntoView({ block: 'center', behavior: 'instant' });
    alvo.focus({ preventScroll: true });
    return { foco: document.activeElement === alvo, id: alvo.id, texto: alvo.matches(${JSON.stringify(TEXTO)}) };
  })()`);
  if (!antes) return 'não achei o controle';
  if (!antes.foco) return 'o controle não recebe foco';
  if (qual) await tecla(pagina, qual);
  else await pagina.rodar(roteiro(`const alvo = window.__alvo; ${codigo}`));
  if (depois) await pagina.rodar(roteiro(depois));
  await espera(300);
  const fim = await pagina.rodar(`(() => {
    const a = document.activeElement;
    return { perdido: !a || a === document.body, certo: !!a && a.matches(${JSON.stringify(destino || (antes.id ? '#' + antes.id : 'sem-id'))}),
      onde: a ? a.tagName.toLowerCase() + (a.id ? '#' + a.id : '') + ' "' + (a.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 30) + '"' : '',
      texto: !!a && a.matches(${JSON.stringify(TEXTO)}), topo: a ? Math.round(a.getBoundingClientRect().top) : 0,
      fora: !!a && (a.getBoundingClientRect().bottom <= 0 || a.getBoundingClientRect().top >= innerHeight) };
  })()`);
  if (fim.perdido) return 'foco perdido';
  if (!fim.certo) return 'o foco foi para ' + fim.onde;
  if (fim.texto && !antes.texto) return 'o foco foi para um campo de texto';
  if (fim.fora && !podeSair) return `o foco ficou fora da tela (topo em ${fim.topo} px)`;
  return null;
}

// O primeiro Tab chega no link de pular, que leva o foco ao conteúdo sem mudar o endereço; cabeçalho e rodapé ficam fora dele.
async function conferirEstrutura(pagina) {
  const achados = [];
  const dentro = await pagina.rodar(`document.querySelectorAll('main').length !== 1 ? 'não há um só <main>' : document.querySelector('main .topbar, main footer') ? 'cabeçalho ou rodapé dentro do <main>' : ''`);
  if (dentro) achados.push(dentro);
  const ler = () => pagina.rodar(`(() => { const a = document.activeElement, r = a.getBoundingClientRect(); return { pular: a.matches('a.pular'), naTela: r.top >= 0 && r.left >= 0, id: a.id, noConteudo: !!a.closest('#conteudo') && a.id !== 'conteudo', url: location.href }; })()`);
  await tecla(pagina, 'Tab');
  const um = await ler();
  if (!um.pular || !um.naTela) return [...achados, 'o primeiro Tab não mostra o link de pular'];
  await tecla(pagina, 'Enter');
  await espera(100);
  const dois = await ler();
  if (dois.id !== 'conteudo') achados.push('o link de pular não leva o foco ao conteúdo');
  if (dois.url !== um.url) achados.push('o link de pular mudou o endereço');
  await tecla(pagina, 'Tab');
  if (!(await ler()).noConteudo) achados.push('depois de pular, o Tab não segue no conteúdo');
  return achados;
}

const versao = pasta(arg('pasta', join(raiz, 'public')), 'conferir');
const paginas = new Map();
const falhas = [];
let acoes = 0;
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
  const so = arg('so', '');
  console.log('\nFoco depois de cada ação (1280 e 360 px):');
  for (const acao of ACOES.filter((a) => a.cenario.includes(so))) {
    acoes++;
    const erros = [];
    for (const largura of LARGURAS) {
      const pagina = await abrirCenario(CENARIOS.find((c) => c.nome === acao.cenario), { pasta: versao, largura });
      const erro = await conferirAcao(pagina, acao).catch((e) => 'erro: ' + e.message.split('\n')[0].slice(0, 100));
      if (erro) erros.push(largura + ' px: ' + erro);
      await pagina.fechar();
    }
    if (erros.length) falhas.push(acao.nome);
    console.log(`  ${acao.nome.padEnd(34)}${erros.length ? erros.join('; ') : 'ok'}`);
  }

  console.log('\nPular para o conteúdo e cabeçalho e rodapé fora do <main>:');
  for (const nome of ['inicio', 'watch', 'calc-vazia', 'calc-link', 'pets-vazia', 'forja', 'pontos-vazia'].filter((n) => n.includes(so))) {
    const erros = [];
    for (const largura of LARGURAS) {
      const pagina = await abrirCenario(CENARIOS.find((c) => c.nome === nome), { pasta: versao, largura });
      erros.push(...(await conferirEstrutura(pagina)).map((e) => largura + ' px: ' + e));
      await pagina.fechar();
    }
    if (erros.length) falhas.push('estrutura de ' + nome);
    console.log(`  ${nome.padEnd(34)}${erros.length ? erros.join('; ') : 'ok'}`);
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
console.log(`\nAções com o foco conferido: ${acoes}. Falhas de foco ou de estrutura: ${falhas.length}.`);
console.log(total || falhas.length ? `${total + falhas.length} problema(s).` : 'Nenhum problema.');
process.exit(total || falhas.length ? 1 : 0);
