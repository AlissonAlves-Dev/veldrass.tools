// Importação por texto colado do jogo: leitura das duas telas e conta inversa da arma e dos itens.
// Sem DOM e sem rede (coberto por importar.test.mjs). Usa globais de data.js e calc-core.js, ainda scripts comuns.
// Privacidade: daqui só sai a lista fechada de campos abaixo. O nome do personagem, a bio e o resto do texto são ignorados.

const IMP_LINGUAS = {
  pt: {
    nivel: 'Nível', habilidades: 'Todas as habilidades', pet: 'Mascote equipado', semPet: 'Nenhum mascote equipado.',
    abaArena: 'Poder de Combate', ganhos: 'Ganhos', aplicados: 'Aplicados', ativa: 'Ativa',
    pontos: /^([\d.]+) pontos? distribuídos?$/,
    painel: { 'Vida': 'hp', 'Ataque': 'attack', 'Defesa': 'defense', 'Velocidade de ataque': 'atkSpeed', 'Dano crítico': 'critDmg', 'Chance crítica': 'critChance', 'Passiva': 'passive', 'Esquiva': 'dodge', 'Contra-ataque': 'counter' },
    atributos: { 'Ataque': 'atk', 'Defesa': 'def', 'Vida': 'hp', 'Passiva': 'pas' },
    habilidade: { 'Espada': 'sword', 'Arqueria': 'archery', 'Magia': 'magic', 'Escudo': 'shield', 'Caça': 'hunting' },
    bonusPet: { 'Ataque': 'attack', 'Defesa': 'defense', 'Chance crítica': 'critical_chance_percent', 'Dano crítico': 'critical_damage_percent', 'Velocidade de ataque': 'attack_speed_percent', 'Habilidade de ataque': 'attack_skill', 'Habilidade de defesa': 'defense_skill' }
  },
  en: {
    nivel: 'Level', habilidades: 'All skills', pet: 'Equipped pet', semPet: 'No pet equipped.',
    abaArena: 'Combat Power', ganhos: 'Earned', aplicados: 'Applied', ativa: 'Active',
    pontos: /^([\d,]+) points? distributed$/,
    painel: { 'HP': 'hp', 'Attack': 'attack', 'Defense': 'defense', 'Attack Speed': 'atkSpeed', 'Critical Damage': 'critDmg', 'Critical Chance': 'critChance', 'Passive': 'passive', 'Dodge': 'dodge', 'Counterattack': 'counter' },
    atributos: { 'Attack': 'atk', 'Defense': 'def', 'Health': 'hp', 'Passive': 'pas' },
    habilidade: { 'Sword': 'sword', 'Archery': 'archery', 'Magic': 'magic', 'Shielding': 'shield', 'Hunting': 'hunting' },
    bonusPet: { 'Attack': 'attack', 'Defense': 'defense', 'Critical chance': 'critical_chance_percent', 'Critical damage': 'critical_damage_percent', 'Attack speed': 'attack_speed_percent', 'Attack skill': 'attack_skill', 'Defense skill': 'defense_skill' }
  }
};
const IMP_CLASSES = { 'Guerreiro': 'warrior', 'Arqueiro': 'archer', 'Mago': 'wizard', 'Warrior': 'warrior', 'Archer': 'archer', 'Wizard': 'wizard', 'Mage': 'wizard' };
const IMP_RARIDADES = { 'Incomum': 'Uncommon', 'Raro': 'Rare', 'Épico': 'Epic', 'Lendário': 'Legendary', 'Uncommon': 'Uncommon', 'Rare': 'Rare', 'Epic': 'Epic', 'Legendary': 'Legendary' };
const IMP_ARMA = { warrior: 'sword', archer: 'archery', wizard: 'magic' };
const IMP_MAX_CHARS = 100000; // uma página inteira do jogo tem poucos milhares de caracteres

const impLinhas = (texto) => String(texto || '').slice(0, IMP_MAX_CHARS).split('\n').map((l) => l.trim()).filter(Boolean);
const impArredonda = (n) => Math.round(n * 100) / 100;

// Número como o painel escreve no idioma (1.234,5 ou 1,234.5). Fora do formato: null, nunca um palpite.
function impNumeroLocal(texto, lingua) {
  const [milhar, decimal] = lingua === 'pt' ? ['.', ','] : [',', '.'];
  const formato = new RegExp('^(\\d{1,3}(\\' + milhar + '\\d{3})+|\\d+)(\\' + decimal + '\\d+)?$');
  if (!formato.test(texto || '')) return null;
  return Number(texto.split(milhar).join('').replace(decimal, '.'));
}

// Em qual idioma o texto está, pelos rótulos que só as telas usadas têm.
function impLingua(linhas) {
  const tem = (s) => linhas.includes(s);
  const achou = Object.entries(IMP_LINGUAS).filter(([, r]) => tem(r.abaArena) || tem(r.habilidades) || (tem(r.ganhos) && tem(r.aplicados))).map(([k]) => k);
  return achou.length === 1 ? achou[0] : (achou.length ? 'misturado' : null);
}

// Nível pelo cartão do perfil; na tela de Atributos do celular só há a linha "Lv. N".
function impNivel(linhas, r) {
  const i = linhas.findIndex((l, k) => l === r.nivel && /^Lv\. \d+$/.test(linhas[k + 1] || ''));
  if (i >= 0) return Number(linhas[i + 1].slice(4));
  const solta = linhas.find((l) => /^Lv\. \d+$/.test(l));
  return solta ? Number(solta.slice(4)) : null;
}

function impVidaMax(linhas) {
  for (const l of linhas) { const m = l.match(/\/ (\d+) (?:Vida|HP)$/); if (m) return Number(m[1]); }
  return null;
}

// Painel "Poder": pares rótulo/valor logo depois das duas abas.
function impPainel(linhas, lingua) {
  const r = IMP_LINGUAS[lingua];
  const inicio = linhas.lastIndexOf(r.abaArena);
  if (inicio < 0 || r.painel[linhas[inicio + 1]] !== 'hp') return null;
  const painel = {};
  for (let i = inicio + 1; r.painel[linhas[i]]; i += 2) {
    const campo = r.painel[linhas[i]], valor = String(linhas[i + 1] || '');
    const percentual = !['hp', 'attack', 'defense'].includes(campo);
    if (percentual !== valor.endsWith('%')) continue;
    const n = impNumeroLocal(percentual ? valor.slice(0, -1) : valor, lingua);
    // Vida, Ataque e Defesa são inteiros: "2,345" num painel em português não é lido como 2,345.
    if (n !== null && (percentual || Number.isInteger(n))) painel[campo] = n;
  }
  return painel;
}

// Cartão de habilidade: "Nome", "Lv N" e, até o próximo cartão, a linha de efeito e os selos.
function impHabilidade(linhas, inicio, nome) {
  const nivelDe = (k) => (linhas[k] || '').match(/^Lv (\d+)$/);
  for (let i = inicio; i < linhas.length; i++) {
    if (linhas[i] !== nome || !nivelDe(i + 1)) continue;
    const corpo = [];
    for (let j = i + 2; j < linhas.length && !nivelDe(j) && !nivelDe(j + 1) && corpo.length < 8; j++) corpo.push(linhas[j]);
    return { lv: Number(nivelDe(i + 1)[1]), corpo: corpo.join('\n') };
  }
  return null;
}

// Espada, Arqueria, Magia e Escudo: o efeito é (nível + itens + poção) × 1,5%, então confere o nível lido.
function impHabilidadeDeCombate(cartao) {
  if (!cartao) return null;
  const equip = Number((cartao.corpo.match(/\+(\d+) skill/) || [])[1] || 0);
  const pocao = Number((cartao.corpo.match(/\+(\d+) (?:poção|potion)/) || [])[1] || 0);
  const efeito = cartao.corpo.match(/\+([\d.]+)% (?:Ataque|Attack|Magic attack|Defesa|Defense)/);
  const confere = !efeito || Math.round(Number(efeito[1]) / 1.5) === cartao.lv + equip + pocao;
  return { lv: cartao.lv, equip, pocao, confere };
}

// A primeira "Eficiência +N" é o efeito do nível de Caça; as seguintes são selos de bônus.
function impCaca(cartao) {
  if (!cartao) return null;
  const todas = [...cartao.corpo.matchAll(/(?:Eficiência|Efficiency) \+([\d.]+)(%?)/g)];
  if (!todas.length || todas[0][2]) return null;
  return { efeito: Number(todas[0][1]), extras: todas.length > 1 };
}

// null: não achou o bloco; { nenhum: true }: sem pet; senão os dados do pet equipado.
function impPet(linhas, lingua) {
  const r = IMP_LINGUAS[lingua];
  const inicio = linhas.indexOf(r.pet);
  if (inicio < 0) return null;
  if (linhas[inicio + 1] === r.semPet) return { nenhum: true };
  const formato = /^(\S+) · (?:Nv|Lv)\. (\d+)$/;
  let i = inicio + 1, estrelas = 0;
  for (; i < inicio + 15 && !formato.test(linhas[i] || ''); i++) if (/^★+$/.test(linhas[i] || '')) estrelas += linhas[i].length;
  const m = (linhas[i] || '').match(formato);
  if (!m || !IMP_RARIDADES[m[1]] || estrelas > 5) return null;
  const pet = { rarity: IMP_RARIDADES[m[1]], level: Number(m[2]), stars: estrelas, hp: null, bonus: {} };
  for (i++; i < linhas.length; i++) {
    const vida = linhas[i].match(/^(\d+) \/ \d+$/);
    if (vida) { pet.hp = Number(vida[1]); continue; }
    const chave = r.bonusPet[linhas[i]];
    const valor = (linhas[i + 1] || '').match(/^\+ ?(\d+(?:\.\d+)?)%?$/);
    if (chave && valor) { pet.bonus[chave] = Number(valor[1]); i++; continue; }
    if (!/^(Vida|HP|Health)$/.test(linhas[i])) break; // acabou o cartão do mascote
  }
  return pet.hp === null ? null : pet;
}

// Tela de Atributos: conjunto ativo, pontos ganhos/aplicados e os quatro atributos.
function impAtributos(linhas, lingua) {
  const r = IMP_LINGUAS[lingua];
  const inicio = linhas.lastIndexOf(r.ganhos);
  if (inicio < 0 || !linhas.includes(r.aplicados)) return null;
  const inteiro = (s) => (/^\d+$/.test(s || '') ? Number(s) : null);
  const aplicados = linhas.indexOf(r.aplicados, inicio);
  const atributos = { ganhos: inteiro(linhas[inicio + 1]), aplicados: aplicados < 0 ? null : inteiro(linhas[aplicados + 1]), pontos: {}, conjunto: null };
  for (let i = inicio; i < linhas.length; i++) {
    const campo = r.atributos[linhas[i]], m = (linhas[i + 1] || '').match(r.pontos);
    if (campo && m && !(campo in atributos.pontos)) atributos.pontos[campo] = Number(m[1].replace(/[.,]/g, ''));
  }
  // "46 / 46" seguido de "Ativa" (no computador vem colado: "46 / 46Ativa"); o nome está na linha de cima.
  for (let i = 1; i < inicio; i++) {
    const m = linhas[i].match(/^\d+ \/ \d+\s*(.*)$/);
    if (m && (m[1] === r.ativa || (!m[1] && linhas[i + 1] === r.ativa))) { atributos.conjunto = linhas[i - 1].slice(0, 9); break; }
  }
  return atributos;
}

// Lê um texto colado e diz que telas ele contém.
function lerColado(texto) {
  const linhas = impLinhas(texto);
  const lingua = impLingua(linhas);
  if (!lingua) return { vazio: !linhas.length, lingua: null };
  if (lingua === 'misturado') return { lingua };
  const r = IMP_LINGUAS[lingua];
  const painel = impPainel(linhas, lingua), atributos = impAtributos(linhas, lingua);
  const lido = { lingua, painel, atributos, nivel: impNivel(linhas, r), vidaMax: impVidaMax(linhas) };
  const inicio = linhas.indexOf(r.habilidades);
  if (inicio >= 0) {
    const cartao = (chave) => impHabilidade(linhas, inicio, Object.keys(r.habilidade).find((n) => r.habilidade[n] === chave));
    lido.habilidades = { sword: cartao('sword'), archery: cartao('archery'), magic: cartao('magic'), shield: cartao('shield'), hunting: cartao('hunting') };
  }
  // A classe é a linha mais próxima acima do cartão de nível (entre elas pode vir a bio, que é texto livre).
  const card = linhas.findIndex((l, k) => l === r.nivel && /^Lv\. \d+$/.test(linhas[k + 1] || ''));
  for (let i = card - 1; i >= 0 && i > card - 30; i--) if (IMP_CLASSES[linhas[i]]) { lido.cls = IMP_CLASSES[linhas[i]]; break; }
  lido.pet = impPet(linhas, lingua);
  return lido;
}

// Junta as duas colagens, em qualquer ordem. Devolve { erro } ou { dados, erros, avisos }; com erros, nada é aplicado.
function juntarColados(textoA, textoB) {
  return juntarLidos([lerColado(textoA), lerColado(textoB)]);
}

// O mesmo, com as duas telas já lidas (saídas de lerColado).
function juntarLidos(lidos) {
  for (let i = 0; i < 2; i++) {
    if (lidos[i].vazio) return { erro: 'Cole os dois textos: um do painel Poder e um da tela de Atributos.' };
    if (lidos[i].lingua === 'misturado') return { erro: 'O texto da caixa ' + (i + 1) + ' mistura português e inglês. Copie de novo.' };
    if (!lidos[i].lingua) return { erro: 'Não reconheci o texto da caixa ' + (i + 1) + ' como uma tela do Veldrass.' };
    if (!lidos[i].painel && !lidos[i].atributos) return { erro: 'O texto da caixa ' + (i + 1) + ' é do jogo, mas não tem o painel Poder aberto nem a tela de Atributos.' };
  }
  const iPoder = lidos.findIndex((l) => l.painel);
  const iAtr = lidos.findIndex((l, i) => l.atributos && i !== iPoder);
  if (iPoder < 0) return { erro: 'Você colou a tela de Atributos duas vezes. Falta o painel Poder.' };
  if (iAtr < 0) return { erro: 'Você colou o painel Poder duas vezes. Falta a tela de Atributos.' };
  const poder = lidos[iPoder], outro = lidos[iAtr];
  if ((outro.nivel && poder.nivel && outro.nivel !== poder.nivel) || (outro.vidaMax && poder.painel.hp && outro.vidaMax !== poder.painel.hp))
    return { erro: 'As duas telas não combinam (nível ou Vida máxima diferentes). Copie as duas de novo, uma em seguida da outra.' };

  const faltas = [], erros = [], avisos = [];
  const { painel } = poder, atr = outro.atributos, hab = poder.habilidades || {};
  if (!poder.cls) faltas.push('classe');
  if (!poder.nivel) faltas.push('nível');
  [['hp', 'Vida'], ['attack', 'Ataque'], ['defense', 'Defesa'], ['atkSpeed', 'Velocidade de ataque'], ['critDmg', 'Dano crítico'], ['critChance', 'Chance crítica'], ['passive', 'Passiva']]
    .forEach(([k, nome]) => { if (painel[k] === undefined) faltas.push(nome + ' (painel Poder)'); });
  const arma = poder.cls ? impHabilidadeDeCombate(hab[IMP_ARMA[poder.cls]]) : null;
  const escudo = impHabilidadeDeCombate(hab.shield);
  const caca = impCaca(hab.hunting);
  if (poder.cls && !arma) faltas.push('habilidade da arma');
  if (!escudo) faltas.push('habilidade de Escudo');
  if (!poder.pet) faltas.push('mascote equipado');
  if (atr.ganhos === null || atr.aplicados === null) faltas.push('pontos ganhos e aplicados (Atributos)');
  [['atk', 'Ataque'], ['def', 'Defesa'], ['hp', 'Vida'], ['pas', 'Passiva']].forEach(([k, nome]) => { if (atr.pontos[k] === undefined) faltas.push('pontos em ' + nome + ' (Atributos)'); });
  if (faltas.length) return { erro: 'Não li: ' + faltas.join(', ') + '. Copie a tela inteira (Ctrl+A ou "Selecionar tudo") e cole de novo.' };

  const pet = poder.pet.nenhum ? null : poder.pet;
  if (painel.dodge !== undefined || painel.counter !== undefined) erros.push('O painel foi copiado na aba "Poder de Combate" (há Esquiva ou Contra-ataque). Copie de novo com a aba "Poder" aberta.');
  if (!arma.confere || !escudo.confere) erros.push('O nível de habilidade não bate com o efeito mostrado no cartão. Copie o Perfil de novo.');
  const pts = atr.pontos, classe = CLASSES[poder.cls];
  if (pts.atk + pts.def + pts.hp + pts.pas !== atr.aplicados) erros.push('A soma dos pontos não bate com os pontos aplicados.');
  const vida = classe.hpBase + classe.hpLvl * (Math.max(1, poder.nivel) - 1) + pts.hp * RULES.hpPerPoint;
  if (vida !== painel.hp) erros.push('A Vida não bate (esperada ' + vida + ', no jogo ' + painel.hp + '). A configuração de atributos aberta pode não ser a ativa.');
  if (Math.abs(classe.passiva.chance + pts.pas * RULES.passivePerPoint - painel.passive) > 0.05) erros.push('A Passiva não bate com os pontos lidos. A configuração de atributos aberta pode não ser a ativa.');

  const dados = {
    lingua: poder.lingua, cls: poder.cls, level: poder.nivel, conjunto: atr.conjunto,
    magic: arma.lv, magicBonus: arma.equip, shield: escudo.lv + escudo.equip, huntEff: caca ? caca.efeito : null,
    pocao: { magic: arma.pocao, shield: escudo.pocao },
    pet: null, painel: { hp: painel.hp, attack: painel.attack, defense: painel.defense, atkSpeed: painel.atkSpeed, critDmg: painel.critDmg, critChance: painel.critChance, passive: painel.passive },
    pontos: { atk: pts.atk, def: pts.def, hp: pts.hp, pas: pts.pas }
  };
  let bonusPet = {};
  if (pet) {
    const chaves = Object.keys(pet.bonus), eff = pet.level + pet.stars * 10;
    if (!pet.hp) erros.push('O mascote está morto: os bônus dele não entram nos totais. Reviva-o e copie de novo.');
    if (chaves.length !== PETS[pet.rarity].bonusCount) erros.push('Não li todos os bônus do mascote (' + chaves.length + ' de ' + PETS[pet.rarity].bonusCount + ').');
    bonusPet = petBonusValues(pet.rarity, eff, chaves);
    const razoes = chaves.map((k) => pet.bonus[k] / bonusPet[k]);
    if (razoes.every((x) => Math.abs(x - 1) < 0.002)) { /* confere */ }
    else if (razoes.every((x) => Math.abs(x - 1.1) < 0.002)) avisos.push('Os bônus do mascote estão 10% acima do normal (amuleto que aumenta os atributos do pet). A calculadora não modela esse amuleto.');
    else erros.push('Os bônus do mascote não conferem com a raridade, o nível e as estrelas lidos.');
    dados.pet = { rarity: pet.rarity, level: pet.level, stars: pet.stars, keys: chaves };
  }
  if (dados.pocao.magic || dados.pocao.shield) avisos.push('Há poção de habilidade ativa. Ela entra na conta, mas não é gravada.');
  if (!caca) avisos.push('Não li a eficiência de Caça; o valor atual fica como está.');
  else if (caca.extras) avisos.push('Há bônus extras de eficiência de Caça (item, propriedade, fogueira ou poção). Só o da habilidade é importado.');
  if (painel.critChance - (bonusPet.critical_chance_percent || 0) < 0 || painel.critDmg - (bonusPet.critical_damage_percent || 0) < 0 || painel.atkSpeed - (bonusPet.attack_speed_percent || 0) < -0.001)
    erros.push('Crítico ou velocidade do painel ficaram menores que o bônus do mascote. Copie as telas de novo.');
  return { dados, erros, avisos };
}

// Valores que seriam gravados (sem a arma e os itens, que saem da conta inversa). Dano % e Defesa % de encanto não aparecem no texto.
function valoresIniciais(dados, atual) {
  const bonus = dados.pet ? petBonusValues(dados.pet.rarity, dados.pet.level + dados.pet.stars * 10, dados.pet.keys) : {};
  const semPet = (total, chave) => Math.max(0, impArredonda(total - (bonus[chave] || 0)));
  return {
    level: dados.level, magic: dados.magic, magicBonus: dados.magicBonus, shield: dados.shield,
    huntEff: dados.huntEff === null ? Number(atual.huntEff) || 0 : dados.huntEff,
    dmgPct: Number(atual.dmgPct) || 0, defPct: Number(atual.defPct) || 0,
    critChance: semPet(dados.painel.critChance, 'critical_chance_percent'),
    critMult: semPet(dados.painel.critDmg, 'critical_damage_percent'),
    atkSpeed: semPet(dados.painel.atkSpeed, 'attack_speed_percent'),
    petLevel: dados.pet ? dados.pet.level : 0, petStars: dados.pet ? dados.pet.stars : 0,
    atk: dados.pontos.atk, def: dados.pontos.def, hp: dados.pontos.hp, pas: dados.pontos.pas
  };
}

// Roda a própria fórmula da calculadora (derive) com os valores dados e devolve o estado S como estava.
function impDerivar(dados, v, arma, itens) {
  const eff = (v.petLevel || 0) + Math.min(5, v.petStars || 0) * 10;
  const pet = dados.pet ? petBonusValues(dados.pet.rarity, eff, dados.pet.keys) : {};
  const troca = {
    cls: dados.cls, level: v.level, magic: v.magic, magicBonus: v.magicBonus + dados.pocao.magic, shield: v.shield + dados.pocao.shield, shieldBonus: 0,
    weapon: arma, itemsDef: itens, dmgPct: v.dmgPct, defPct: v.defPct,
    petAtk: pet.attack || 0, petDef: pet.defense || 0, petAtkSkill: pet.attack_skill || 0, petDefSkill: pet.defense_skill || 0
  };
  const antes = {};
  Object.keys(troca).forEach((k) => { antes[k] = S[k]; });
  Object.assign(S, troca);
  try { return derive({ atk: v.atk, def: v.def, hp: v.hp, pas: v.pas, marks: {} }); } finally { Object.assign(S, antes); }
}

// Conta inversa: o inteiro que faz a calculadora chegar no total do jogo (ou o mais próximo, se nenhum fecha).
function calcularArmaEItens(dados, v) {
  const procurar = (valor, alvo) => { // valor(n) não diminui quando n cresce
    let de = 0, ate = 100000;
    while (de < ate) { const meio = (de + ate) >> 1; if (valor(meio) < alvo) de = meio + 1; else ate = meio; }
    return de > 0 && Math.abs(valor(de - 1) - alvo) < Math.abs(valor(de) - alvo) ? de - 1 : de;
  };
  return {
    weapon: procurar((n) => impDerivar(dados, v, n, 0).D, dados.painel.attack),
    itemsDef: procurar((n) => impDerivar(dados, v, 0, n).effDef, dados.painel.defense)
  };
}

// Totais da calculadora com esses valores, lado a lado com os do jogo.
function conferirTotais(dados, v, arma, itens) {
  const r = impDerivar(dados, v, arma, itens);
  const linhas = [['Ataque', r.D, dados.painel.attack], ['Defesa', r.effDef, dados.painel.defense], ['Vida', r.maxHp, dados.painel.hp]]
    .map(([nome, calc, jogo]) => ({ nome, calc, jogo, ok: calc === jogo }));
  return { linhas, ok: linhas.every((l) => l.ok) };
}

// Novo registro da calculadora: o atual com os campos importados. O outro conjunto, os nomes e as marcas não mudam.
function montarEstado(atual, dados, v, arma, itens) {
  const novo = JSON.parse(JSON.stringify(atual));
  Object.assign(novo, {
    cls: dados.cls, level: v.level, weapon: arma, itemsDef: itens, magic: v.magic, magicBonus: v.magicBonus, shield: v.shield, shieldBonus: 0,
    dmgPct: v.dmgPct, critChance: v.critChance, critMult: v.critMult, atkSpeed: v.atkSpeed, huntEff: v.huntEff,
    petRarity: dados.pet ? dados.pet.rarity : 'none', petLevel: v.petLevel, petStars: v.petStars, petKeys: dados.pet ? [...dados.pet.keys] : []
  });
  const id = novo.active === 'B' ? 'B' : 'A';
  novo[id] = Object.assign({}, novo[id], { atk: v.atk, def: v.def, hp: v.hp, pas: v.pas });
  // Somas por equipamento abertas sobrescreveriam os valores importados ao recarregar.
  novo.partsOn = Object.assign({}, novo.partsOn, { itemsDef: false, magicBonus: false, critChance: false });
  return novo;
}

export { IMP_ARMA, lerColado, juntarLidos, valoresIniciais, calcularArmaEItens, conferirTotais, montarEstado };
export { juntarColados }; // só para o teste
