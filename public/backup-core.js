// Backup do que o site guarda no aparelho: gerar o arquivo, conferir, aplicar e desfazer.
// Sem DOM e sem rede (coberto por backup.test.mjs). Usa globais de calculadora/data.js e calculadora/calc-core.js,
// ainda scripts comuns, carregados antes deste módulo.
// `armazem` é o localStorage (ou um substituto com getItem, setItem e removeItem).

const BK_VERSAO = 1; // aumenta sempre que uma chave nova entrar no backup
const BK_MAX_CHARS = 1000000; // um backup cheio tem algumas dezenas de KB
const BK_DESFAZER = 'veldrass-backup-undo-v1';
const BK_CALC = 'veldrass-calc-v1';
const BK_BUILDS = 'veldrass-calc-saves-v1';
const BK_ALERTAS = 'veldrass-boss-alerts-v1';
const BK_DESFAZER_JOGO = 'veldrass-calc-undo-v1'; // "Desfazer importação" do texto do jogo

// ---------- formato de cada valor ----------
const bkObjeto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const bkNumero = (v) => v === null || (typeof v === 'number' && isFinite(v)); // Infinity vira null no JSON
const bkTexto = (v) => typeof v === 'string';
const bkLogico = (v) => typeof v === 'boolean';
const bkListaDe = (confere) => (v) => Array.isArray(v) && v.every(confere);
const bkMapaDe = (confere) => (v) => bkObjeto(v) && Object.values(v).every(confere);
// Campos ausentes são aceitos (dados antigos); presentes, têm de ter o tipo certo.
const bkCampos = (v, campos) => Object.entries(campos).every(([k, confere]) => v[k] === undefined || confere(v[k]));

const bkConjunto = (v) => bkObjeto(v) && bkCampos(v, { atk: bkNumero, def: bkNumero, hp: bkNumero, pas: bkNumero, name: bkTexto });

// O registro da calculadora (snapshot em calc.js).
function bkEstado(v) {
  if (!bkObjeto(v) || !Object.prototype.hasOwnProperty.call(CLASSES, v.cls) || !bkConjunto(v.A) || !bkConjunto(v.B)) return false;
  const campos = { fragments: bkLogico, petKeys: bkListaDe(bkTexto), marks: bkMapaDe(bkMapaDe(bkNumero)), parts: bkMapaDe(bkMapaDe(bkNumero)), partsOn: bkMapaDe(bkLogico) };
  ['hunt', 'boostMon', 'target', 'bossKey', 'huntFood', 'petRarity', 'active'].forEach((k) => { campos[k] = bkTexto; });
  ['level', 'weapon', 'magic', 'magicBonus', 'dmgPct', 'critChance', 'critMult', 'atkSpeed', 'itemsDef', 'shield', 'shieldBonus', 'defPct', 'huntEff', 'potionEff', 'amuletEff', 'xpGlobal', 'lootRate', 'boostXp', 'boostLoot', 'horizon', 'stock', 'petLevel', 'petStars', 'bossN']
    .forEach((k) => { campos[k] = bkNumero; });
  return bkCampos(v, campos);
}
const bkBuild = (v) => bkObjeto(v) && bkTexto(v.name) && bkEstado(v.data);
const bkPet = (v) => bkObjeto(v) && (v.rarity === '' || (v.rarity !== 'none' && Object.prototype.hasOwnProperty.call(PETS, v.rarity))) && bkCampos(v, { level: bkNumero, stars: bkNumero, keys: bkListaDe(bkTexto) });
const bkForja = (v) => bkObjeto(v) && bkCampos(v, { nivel: bkNumero, falta: (x) => x === '' || bkNumero(x), alvo: bkNumero, extra: bkNumero, estrategia: bkTexto, fixoId: bkTexto });
const bkAlerta = (v) => bkObjeto(v) && bkCampos(v, { on: bkLogico, sound: bkLogico, push: bkLogico, bosses: bkListaDe(bkTexto), leads: bkListaDe(bkNumero) });

// Chaves que vão no arquivo. `texto`: guardada como texto puro, sem JSON.
const BK_CHAVES = {
  [BK_CALC]: { nome: 'Personagem', confere: bkEstado },
  [BK_BUILDS]: { nome: 'Builds salvos', confere: bkListaDe(bkBuild) },
  'veldrass-pets-v1': { nome: 'Comparar pets', confere: (v) => Array.isArray(v) && v.length <= 2 && v.every(bkPet) },
  'veldrass-forja-v1': { nome: 'Forja', confere: bkForja },
  [BK_ALERTAS]: { nome: 'Alertas de boss', confere: bkAlerta },
  'veldrass-boss-timer-v1': { nome: 'Contador do Boss Watch', confere: (v) => v === 'entry' || v === 'battle', texto: true }
};
// Chaves que ficam no aparelho, com o motivo. O teste falha se o site ganhar uma chave fora das duas listas.
const BK_FORA = {
  'veldrass-boss-alerts-fired-v1': 'avisos já disparados neste aparelho: copiado, poderia calar um aviso no outro',
  [BK_DESFAZER_JOGO]: 'desfazer da importação do jogo, válido só onde ela foi feita',
  'veldrass-calc-import-draft-v1': 'rascunho da importação do jogo, vence em 30 minutos',
  'veldrass-calc-imported-v1': 'registro de que este aparelho já importou do jogo',
  'veldrass-calc-import-scroll': 'posição da tela depois de recarregar (sessionStorage)',
  [BK_DESFAZER]: 'desfazer do próprio backup',
  'veldrass-boss-view-v1': 'ordem e filtro dos cards do Boss Watch: arrumação da tela deste aparelho'
};

const bkInterpretar = (chave, cru) => {
  if (cru === null) return undefined;
  if (BK_CHAVES[chave].texto) return cru;
  try { return JSON.parse(cru); } catch (e) { return undefined; }
};
const bkSerializar = (chave, valor) => (BK_CHAVES[chave].texto ? valor : JSON.stringify(valor));
const bkLerCru = (armazem, chave) => { try { return armazem.getItem(chave); } catch (e) { return null; } };

// ---------- exportar ----------
// { arquivo, avisos }. `arquivo` é null quando não há nada salvo.
function bkExportar(armazem, agora) {
  const dados = {}, avisos = [];
  Object.entries(BK_CHAVES).forEach(([chave, info]) => {
    const cru = bkLerCru(armazem, chave);
    if (cru === null) return;
    let valor = bkInterpretar(chave, cru);
    // Um build estragado não derruba os outros.
    if (chave === BK_BUILDS && Array.isArray(valor)) {
      const bons = valor.filter(bkBuild);
      if (bons.length < valor.length) avisos.push((valor.length - bons.length) + ' build(s) salvo(s) com problema ficaram fora do arquivo.');
      valor = bons;
    }
    if (valor === undefined || !info.confere(valor)) { avisos.push(info.nome + ': o que está salvo aqui tem um problema e ficou fora do arquivo.'); return; }
    // A inscrição de notificações é do aparelho, não do jogador.
    if (chave === BK_ALERTAS) { valor = { ...valor }; delete valor.push; }
    dados[chave] = valor;
  });
  if (!Object.keys(dados).length) return { arquivo: null, avisos };
  return { arquivo: { app: 'veldrass-tools', tipo: 'backup', versao: BK_VERSAO, exportadoEm: new Date(agora).toISOString(), dados }, avisos };
}

function bkNomeArquivo(agora) {
  const d = new Date(agora), dois = (n) => String(n).padStart(2, '0');
  return 'veldrass-backup-' + d.getFullYear() + '-' + dois(d.getMonth() + 1) + '-' + dois(d.getDate()) + '-' + dois(d.getHours()) + dois(d.getMinutes()) + '.json';
}

// ---------- conferir ----------
const BK_NAO_E = 'Este arquivo não é um backup do Veldrass Tools. Nada foi mudado.';

// { erro } ou { backup }. Nada é gravado aqui: o arquivo é aceito inteiro ou recusado.
function bkLer(texto) {
  if (typeof texto !== 'string' || texto.length > BK_MAX_CHARS) return { erro: BK_NAO_E };
  let a;
  try { a = JSON.parse(texto.replace(/^\uFEFF/, '')); } catch (e) { return { erro: BK_NAO_E }; }
  if (!bkObjeto(a) || a.app !== 'veldrass-tools' || a.tipo !== 'backup' || !Number.isInteger(a.versao) || a.versao < 1) return { erro: BK_NAO_E };
  if (a.versao > BK_VERSAO) return { erro: 'Este backup foi feito por uma versão mais nova do site. Atualize a página e tente de novo. Nada foi mudado.' };
  if (!bkObjeto(a.dados) || !bkTexto(a.exportadoEm) || isNaN(Date.parse(a.exportadoEm))) return { erro: 'O arquivo de backup está incompleto ou corrompido. Nada foi mudado.' };
  const chaves = Object.keys(a.dados);
  const estranhas = chaves.filter((k) => !Object.prototype.hasOwnProperty.call(BK_CHAVES, k));
  if (estranhas.length) return { erro: 'O backup tem um dado que o site não conhece (' + estranhas.map((k) => k.slice(0, 60)).join(', ') + '). Nada foi mudado.' };
  if (!chaves.length) return { erro: 'O backup não traz nenhum dado. Nada foi mudado.' };
  const ruins = chaves.filter((k) => !BK_CHAVES[k].confere(a.dados[k]));
  if (ruins.length) return { erro: 'O backup está corrompido em: ' + ruins.map((k) => BK_CHAVES[k].nome).join(', ') + '. Nada foi mudado.' };
  return { backup: { versao: a.versao, exportadoEm: a.exportadoEm, dados: a.dados } };
}

// ---------- alertas ----------
// Só está inscrito o aparelho que tem os alertas e o "site fechado" ligados (syncPush em alerts.js).
const bkInscrito = (alertas) => !!alertas && alertas.on === true && alertas.push === true;
// Alertas que valem no aparelho: as escolhas vêm de `novo`; a inscrição continua como o aparelho está,
// para o Boss Watch não inscrever nem cancelar nada por causa de um arquivo.
function bkAlertasNoAparelho(doAparelho, novo) {
  const inscrito = bkInscrito(doAparelho);
  return { ...novo, on: inscrito ? true : novo.on === true, push: inscrito };
}

// ---------- gravar ----------
// Grava tudo ou nada. valores: chave → texto, ou null para apagar. Se o navegador falhar no meio, volta o que havia.
function bkGravar(armazem, valores) {
  const feitas = [];
  const por = (chave, v) => (v === null ? armazem.removeItem(chave) : armazem.setItem(chave, v));
  try {
    Object.entries(valores).forEach(([chave, v]) => {
      const antes = armazem.getItem(chave);
      por(chave, v);
      feitas.push([chave, antes]);
    });
    return true;
  } catch (e) {
    // Primeiro libera o espaço do que foi gravado, depois devolve os valores antigos.
    feitas.forEach(([chave]) => { try { armazem.removeItem(chave); } catch (err) {} });
    feitas.forEach(([chave, antes]) => { if (antes !== null) try { armazem.setItem(chave, antes); } catch (err) {} });
    return false;
  }
}

const BK_FALHOU = 'O navegador não deixou gravar. Nada foi mudado.';

// Substitui o que o arquivo traz; o que ele não traz fica como está. Guarda o estado anterior para o desfazer.
function bkAplicar(armazem, backup, agora) {
  const novos = {};
  Object.entries(backup.dados).forEach(([chave, valor]) => {
    if (chave === BK_ALERTAS) valor = bkAlertasNoAparelho(bkInterpretar(chave, bkLerCru(armazem, chave)), valor);
    novos[chave] = bkSerializar(chave, valor);
  });
  // Um "Desfazer importação" antigo passaria por cima do personagem restaurado.
  if (BK_CALC in novos) novos[BK_DESFAZER_JOGO] = null;
  const antes = {};
  Object.keys(novos).forEach((chave) => { antes[chave] = bkLerCru(armazem, chave); });
  const guardado = JSON.stringify({ quando: new Date(agora).toISOString(), antes });
  // O desfazer vai primeiro: sem ele, nada é trocado.
  return bkGravar(armazem, { [BK_DESFAZER]: guardado, ...novos }) ? { ok: true } : { erro: BK_FALHOU };
}

function bkLerDesfazer(armazem) {
  try {
    const g = JSON.parse(armazem.getItem(BK_DESFAZER));
    return g && bkObjeto(g.antes) && bkTexto(g.quando) ? g : null;
  } catch (e) { return null; }
}

function bkDesfazer(armazem) {
  const g = bkLerDesfazer(armazem);
  if (!g) return { erro: 'Não há importação de backup para desfazer.' };
  const valores = {};
  Object.entries(g.antes).forEach(([chave, cru]) => {
    if (!Object.prototype.hasOwnProperty.call(BK_CHAVES, chave) && chave !== BK_DESFAZER_JOGO) return;
    if (cru !== null && !bkTexto(cru)) return;
    if (chave === BK_ALERTAS) {
      const agora = bkInterpretar(chave, bkLerCru(armazem, chave));
      const antes = bkInterpretar(chave, cru);
      if (!bkObjeto(antes)) { if (bkInscrito(agora)) return; }
      else {
        const novo = bkAlertasNoAparelho(agora, antes);
        if (novo.on !== !!antes.on || novo.push !== !!antes.push) cru = JSON.stringify(novo);
      }
    }
    valores[chave] = cru;
  });
  valores[BK_DESFAZER] = null;
  return bkGravar(armazem, valores) ? { ok: true } : { erro: BK_FALHOU };
}

// ---------- revisão ----------
function bkDescrever(chave, v) {
  if (chave === BK_CALC) {
    const caca = HUNTNAMES[v.hunt] || (DATA.hunts[v.hunt] && DATA.hunts[v.hunt].name);
    const pet = PETS[v.petRarity] && v.petRarity !== 'none' ? 'pet ' + PETS[v.petRarity].nome : 'sem pet';
    return [CLASSES[v.cls].nome + (v.level != null ? ', nível ' + v.level : ''), caca, pet].filter(Boolean).join(' · ');
  }
  if (chave === BK_BUILDS) return v.length ? v.length + ': ' + v.map((b) => b.name).join(', ') : 'nenhum';
  if (chave === 'veldrass-pets-v1') return v.filter((p) => p.rarity).map((p) => PETS[p.rarity].nome + ' nível ' + (p.level ?? 1)).join(' e ') || 'nenhum pet escolhido';
  if (chave === 'veldrass-forja-v1') return 'nível ' + (v.nivel ?? 1) + ', meta ' + (v.alvo ?? '—');
  if (chave === BK_ALERTAS) return v.on ? 'ligados, ' + (v.bosses || []).length + ' boss(es)' : 'desligados';
  return v === 'battle' ? 'até a batalha' : 'até a entrada';
}

// Linhas da revisão (parte, o que vem no backup, o que há aqui) e os builds daqui que somem.
function bkRevisao(armazem, backup) {
  const linhas = Object.entries(BK_CHAVES).map(([chave, info]) => {
    const cru = bkLerCru(armazem, chave), atual = bkInterpretar(chave, cru);
    const legivel = atual !== undefined && info.confere(atual);
    return {
      nome: info.nome,
      vem: chave in backup.dados,
      backup: chave in backup.dados ? bkDescrever(chave, backup.dados[chave]) : null,
      aqui: cru === null ? 'nada salvo' : legivel ? bkDescrever(chave, atual) : 'com problema'
    };
  }).filter((l) => l.vem || l.aqui !== 'nada salvo');
  let somem = [];
  const meus = bkInterpretar(BK_BUILDS, bkLerCru(armazem, BK_BUILDS));
  if (backup.dados[BK_BUILDS] && Array.isArray(meus)) {
    const nomes = new Set(backup.dados[BK_BUILDS].map((b) => b.name));
    somem = meus.filter((b) => b && bkTexto(b.name) && !nomes.has(b.name)).map((b) => b.name);
  }
  return { linhas, somem };
}

// O que o jogador precisa saber sobre os alertas neste aparelho.
function bkAvisosDeAlerta(armazem, backup, permissao) {
  const alertas = backup.dados[BK_ALERTAS];
  if (!alertas) return [];
  const aqui = bkInterpretar(BK_ALERTAS, bkLerCru(armazem, BK_ALERTAS));
  const avisos = [];
  if (bkInscrito(aqui)) avisos.push('O aviso com o site fechado deste aparelho continua ligado. Abra o Boss Watch para ele passar a usar os bosses e momentos do backup.');
  else if (alertas.on) avisos.push('O aviso com o site fechado não vem no backup: se quiser neste aparelho, marque a opção no Boss Watch.');
  if (alertas.on && permissao === 'default') avisos.push('Para receber notificações aqui, toque em "Testar alerta" no Boss Watch e permita.');
  return avisos;
}

export { BK_DESFAZER, BK_MAX_CHARS, BK_NAO_E, bkExportar, bkNomeArquivo, bkLer, bkAplicar, bkLerDesfazer, bkDesfazer, bkRevisao, bkAvisosDeAlerta };
export { bkAlertasNoAparelho, BK_CHAVES, BK_FORA, BK_VERSAO }; // só para o teste
