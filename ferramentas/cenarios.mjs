// Os estados das 6 páginas que o comparar-visual.mjs fotografa e o conferir-acessibilidade.mjs confere.
// Cada um diz o endereço, os dados salvos no navegador e o roteiro que leva a página até o estado.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const raiz = new URL('../', import.meta.url);

// ---------- cenários ----------
export const HORA = Date.parse('2026-12-29T12:00:00-03:00');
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
const teste = readFileSync(new URL('importar.test.mjs', raiz), 'utf8');
const [de, ate] = [teste.indexOf('const NOME = '), teste.indexOf('const ATUAL = ')];
if (de < 0 || ate < 0) throw new Error('Não achei os textos de exemplo em importar.test.mjs.');
const colagens = runInNewContext(teste.slice(de, ate) + ';[colarPoder(), colarAtributos()]');
// Mascote morto: a conferência mostra um erro.
const comErro = runInNewContext(teste.slice(de, ate) + ';const p = { ...BASE, pet: { ...BASE.pet, hp: 0 } };[colarPoder(p), colarAtributos(p)]');
const colar = (texto) => `{ const a = document.getElementById('impTexto'); a.value = ${JSON.stringify(texto)}; a.dispatchEvent(new Event('change')); await espera(200); }`;

const BACKUP = `
  ${ABRIR}
  // O arquivo sai do botão Exportar, numa segunda cópia da página: nada muda na tela que será fotografada.
  const quadro = document.createElement('iframe');
  quadro.src = '/';
  await new Promise((r) => { quadro.onload = r; document.body.appendChild(quadro); });
  const dentro = quadro.contentWindow;
  let criado;
  dentro.URL.createObjectURL = (blob) => { criado = blob; return 'blob:backup'; };
  dentro.HTMLAnchorElement.prototype.click = () => {}; // não baixa nada
  dentro.document.getElementById('backup-exportar').click();
  await ate(() => criado);
  const arquivo = await criado.text();
  quadro.remove();
  const builds = JSON.parse(localStorage.getItem('veldrass-calc-saves-v1'));
  localStorage.setItem('veldrass-calc-saves-v1', JSON.stringify([...builds, { name: 'Só neste aparelho', data: builds[0].data }]));
  localStorage.setItem('veldrass-boss-timer-v1', 'battle'); // parte que não vem no arquivo
  const t = new DataTransfer(); t.items.add(new File([arquivo], 'backup.json'));
  const entrada = document.getElementById('backup-arquivo'); entrada.files = t.files; entrada.dispatchEvent(new Event('change'));
  await ate(() => document.querySelector('#backup-revisao table'));`;

// A faixa do celular é presa no pé da janela e some quando o resumo aparece: nestes estados a captura é só da janela,
// não da página inteira. `exige`: o que tem de estar na tela até 760 px, para o estado não passar vazio.
// `campo`: fica em foco (digitando); com `toque` e `altura`, a janela encolhe como se o teclado abrisse.
const FAIXA = { url: '/calculadora/', janela: true, soVisual: true, exige: '#faixa:not([hidden])' };
const NIVEL = '#char input[data-key="level"]';
const IGUAIS = { atk: 5, def: 5, hp: 0, pas: 0 };

export const CENARIOS = [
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
  { ...FAIXA, nome: 'calc-faixa-risco', dados: dadosCalc },
  { ...FAIXA, nome: 'calc-faixa-vence' },
  { ...FAIXA, nome: 'calc-faixa-empate', dados: { 'veldrass-calc-v1': { A: IGUAIS, B: IGUAIS } }, exige: '#faixa[data-tom="empate"]:not([hidden])' },
  { ...FAIXA, nome: 'calc-faixa-digitando', dados: dadosCalc, campo: NIVEL, exige: '#faixa.digitando:not([hidden])' },
  { ...FAIXA, nome: 'calc-faixa-teclado', dados: dadosCalc, campo: NIVEL, toque: true, altura: 500, exige: '#faixa.teclado:not([hidden])' },
  { nome: 'pets-vazia', url: '/pets/' },
  { nome: 'pets-sem-status', url: '/pets/', dados: { 'veldrass-pets-v1': [{ rarity: 'Epic', level: 10, stars: 0, keys: [] }] } },
  { nome: 'pets-cheia', url: '/pets/', dados: { ...dadosCalc, 'veldrass-pets-v1': PETS_SALVOS }, roteiro: `await ate(() => document.querySelector('.advice')); ${ABRIR}` },
  // Um pet só com os melhores status para o foco aparece como "ideal".
  { nome: 'pets-ideal', url: '/pets/', dados: { ...dadosCalc, 'veldrass-pets-v1': PETS_SALVOS }, roteiro: `await ate(() => document.querySelector('.advice'));
    // A ordem dos status está escrita na tela: marca no Pet 1 os primeiros dela, pelos campos.
    const ordem = [...document.querySelectorAll('#upgrade .hint')].pop().textContent.split(': ')[1].split(' (')[0].split(/, | ≈ /);
    const marcados = document.querySelectorAll('#pet1 .pet-check input:checked').length;
    document.getElementById('reset0').click();
    for (const nome of ordem.slice(0, marcados)) [...document.querySelectorAll('#pet1 .pet-check')].find((r) => r.firstElementChild.textContent === nome).querySelector('input').click();
    await ate(() => document.querySelector('.grade.good'));` },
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
];
