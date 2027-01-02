// Assistente da importação: reconhece cada colagem, monta as mensagens e o rascunho.
// Sem DOM e sem rede (coberto por importar.test.mjs).
// Privacidade: o rascunho leva só o que a conta usa; o texto colado nunca é guardado.

import { IMP_ARMA, lerColado, juntarLidos } from './importar-core.js';

const IMP_RASCUNHO = 'veldrass-calc-import-draft-v1';
const IMP_PRAZO_MS = 30 * 60 * 1000;
const IMP_NOMES = { poder: 'o painel Poder', atributos: 'a tela de Atributos' };

// Do cartão de habilidade, só os trechos que a conta lê: o resto é texto solto da página.
const IMP_SELOS = /\+\d+ skill|\+\d+ (?:poção|potion)|\+[\d.]+% (?:Ataque|Attack|Magic attack|Defesa|Defense)|(?:Eficiência|Efficiency) \+[\d.]+%?/g;
const impSoSelos = (cartao) => cartao && { lv: cartao.lv, corpo: (cartao.corpo.match(IMP_SELOS) || []).join('\n') };

function impResumirTela(tipo, lido) {
  const base = { lingua: lido.lingua, nivel: lido.nivel, vidaMax: lido.vidaMax };
  if (tipo === 'atributos') {
    const a = lido.atributos;
    return { ...base, painel: null, atributos: { ganhos: a.ganhos, aplicados: a.aplicados, pontos: { ...a.pontos }, conjunto: a.conjunto } };
  }
  const h = lido.habilidades || {};
  const habilidades = {};
  ['sword', 'archery', 'magic', 'shield', 'hunting'].forEach((k) => { habilidades[k] = impSoSelos(h[k]); });
  return { ...base, atributos: null, painel: { ...lido.painel }, cls: lido.cls, pet: lido.pet, habilidades };
}

// Uma colagem: { tipo, tela } ou { erro }.
function analisarColagem(texto) {
  const lido = lerColado(texto);
  if (lido.vazio) return { erro: 'Nada foi colado.' };
  if (lido.lingua === 'misturado') return { erro: 'O texto mistura português e inglês. Copie de novo.' };
  if (!lido.lingua) return { erro: 'Não reconheci este texto como uma tela do Veldrass.' };
  const tipo = lido.painel ? 'poder' : lido.atributos ? 'atributos' : null;
  if (!tipo) {
    return { erro: lido.habilidades
      ? 'É o seu Perfil, mas o painel Poder está fechado. Toque no ícone de olho do cartão "Poder" e copie de novo.'
      : 'O texto é do jogo, mas não é o painel Poder nem a tela de Atributos.' };
  }

  const faltas = [];
  if (tipo === 'poder') {
    const painel = lido.painel, hab = lido.habilidades || {};
    if (painel.dodge !== undefined || painel.counter !== undefined) return { erro: 'Você copiou a aba "Poder de Combate". Toque na aba "Poder" e copie de novo.' };
    if (!lido.cls) faltas.push('classe');
    if (!lido.nivel) faltas.push('nível');
    [['hp', 'Vida'], ['attack', 'Ataque'], ['defense', 'Defesa'], ['atkSpeed', 'Velocidade de ataque'], ['critDmg', 'Dano crítico'], ['critChance', 'Chance crítica'], ['passive', 'Passiva']]
      .forEach(([k, nome]) => { if (painel[k] === undefined) faltas.push(nome + ' (painel Poder)'); });
    if (lido.cls && !hab[IMP_ARMA[lido.cls]]) faltas.push('habilidade da arma');
    if (!hab.shield) faltas.push('habilidade de Escudo');
    if (!lido.pet) faltas.push('mascote equipado');
  } else {
    const a = lido.atributos;
    if (a.ganhos === null || a.aplicados === null) faltas.push('pontos ganhos e aplicados');
    [['atk', 'Ataque'], ['def', 'Defesa'], ['hp', 'Vida'], ['pas', 'Passiva']].forEach(([k, nome]) => { if (a.pontos[k] === undefined) faltas.push('pontos em ' + nome); });
  }
  if (faltas.length) return { erro: 'Não li: ' + faltas.join(', ') + '. Copie a tela inteira ("Selecionar tudo" ou Ctrl+A) e cole de novo.' };
  return { tipo, tela: impResumirTela(tipo, lido) };
}

// em: quando a tela foi colada. Um relógio que voltou no tempo não estica o prazo.
const impNoPrazo = (item, agora) => agora - item.em < IMP_PRAZO_MS && item.em <= agora + 60000;

// Lê o rascunho guardado, descartando o que venceu ou não tem o formato esperado.
function lerRascunho(json, agora) {
  const r = { telas: {}, expirou: false };
  let guardado;
  try { guardado = JSON.parse(json); } catch (e) { return r; }
  ['poder', 'atributos'].forEach((tipo) => {
    const item = guardado && guardado.telas && guardado.telas[tipo];
    if (!item || typeof item.em !== 'number' || !item.tela || !item.tela[tipo === 'poder' ? 'painel' : 'atributos']) return;
    if (!impNoPrazo(item, agora)) { r.expirou = true; return; }
    r.telas[tipo] = item;
  });
  return r;
}

// Junta a colagem ao que já havia. Devolve { telas, erro } ou { telas, aviso, revisao }.
function receberColagem(telas, texto, agora) {
  const validas = {};
  Object.entries(telas).forEach(([k, item]) => { if (impNoPrazo(item, agora)) validas[k] = item; });
  const lida = analisarColagem(texto);
  if (lida.erro) return { telas: validas, erro: lida.erro };

  const { tipo } = lida, outra = tipo === 'poder' ? 'atributos' : 'poder';
  const repetida = !!validas[tipo];
  const item = { em: agora, tela: lida.tela };
  const novas = { ...validas, [tipo]: item };

  if (!novas[outra]) {
    let aviso = tipo === 'poder' ? 'Painel Poder lido. Agora a tela de Atributos.' : 'Essa era a tela de Atributos: guardei no passo 2. Falta o painel Poder.';
    if (repetida) aviso = 'Você colou ' + IMP_NOMES[tipo] + ' de novo: fiquei com a cópia mais nova. Falta ' + IMP_NOMES[outra] + '.';
    return { telas: novas, aviso };
  }

  const revisao = juntarLidos([novas.poder.tela, novas.atributos.tela]);
  if (revisao.erro) return { telas: { [tipo]: item }, erro: revisao.erro + ' Fiquei com a que você acabou de colar: copie de novo ' + IMP_NOMES[outra] + '.' };
  return { telas: novas, aviso: repetida ? 'Atualizei ' + IMP_NOMES[tipo] + '. Confira antes de aplicar.' : 'As duas telas foram lidas. Confira antes de aplicar.', revisao };
}

export { IMP_RASCUNHO, IMP_NOMES, lerRascunho, receberColagem };
export { analisarColagem }; // só para o teste
