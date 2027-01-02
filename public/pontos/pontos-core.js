// Dicas de pontos de atributo (PvE e PvP) e de marcas do Bestiário.
// Usa globais de data.js, calc-core.js e boss.js (ainda scripts comuns). Sem acesso ao DOM: é coberto por pontos.test.mjs.
// O personagem (itens, skills, pet, comida) vem de S; aqui só se varia a distribuição dos pontos e as marcas.

import { fighterFromState, maxOpponent, arenaRound } from '../pets/pets-core.js';

// encontros: quantos encontros simular em cada avaliação (a mesma semente em todas: as comparações não dependem de sorte).
// toleranciaXp: diferença de XP/h abaixo de 0,5% é ruído (mesmo limite do resumo da calculadora e da comparação de pets).
const PONTOS = Object.freeze({ encontros: 1500, toleranciaXp: 0.005, toleranciaEconomia: 0.03, mortesMax: 0.1, pesoComida: 0.25, margemTrocaComida: 0.05, ganhoMinimoXp: 0.5, economiaMinima: 2 });
const pontosCede = () => new Promise(r => setTimeout(r, 0));

// Uma distribuição de pontos nas marcas dadas, numa caçada de 8 h: XP/h, ouro/h, mortes/h e comidas (jogador + pet).
function pontosAvaliar(aloc, marcas, N = PONTOS.encontros) {
  const sc = { atk: aloc.atk, def: aloc.def, hp: aloc.hp, pas: aloc.pas, marks: marcas };
  const m = metrics(sc, RULES.cycleOverheadSec, N), H = RULES.maxHuntHours;
  const cf = countFoods(m.r, FOODS[S.huntFood].heal, m.dv.maxHp), pet = petFoodsOver(cf, m.encH * m.r.actsPerEnc, H);
  return { aloc: { atk: aloc.atk, def: aloc.def, hp: aloc.hp, pas: aloc.pas }, xpH: m.xpH, ouroH: m.totalGoldH, deathsH: cf.playerDeaths * m.encH,
    foods: cf.player * m.encH * H + pet.foods, dano: m.dv.D, defesa: m.dv.effDef, vida: m.dv.maxHp, passiva: m.dv.passivePct };
}

// Escolhe na lista (um item por quantidade de pontos de ataque, o resto em defesa):
// 1) quem não morre; 2) se der, quem cabe no estoque de comida; 3) o XP/h máximo (com 0,5% de tolerância); 4) a menor comida; 5) o menor ataque.
function pontosEscolher(lista, estoque) {
  let ok = lista.filter(r => r.deathsH <= PONTOS.mortesMax);
  if (!ok.length) { const menor = Math.min(...lista.map(r => r.deathsH)); ok = lista.filter(r => r.deathsH <= menor + 0.05); }
  const cabe = ok.filter(r => r.foods <= estoque); if (cabe.length) ok = cabe;
  const maxXp = Math.max(...ok.map(r => r.xpH));
  const perto = ok.filter(r => r.xpH >= maxXp * (1 - PONTOS.toleranciaXp));
  const minComida = Math.min(...perto.map(r => r.foods));
  return perto.filter(r => r.foods <= minComida * 1.01 + 0.5).sort((a, b) => a.aloc.atk - b.aloc.atk)[0];
}

// Critério para trocar o resto dos pontos de defesa por vida ou passiva: mesma ordem da comparação de pets (morrer menos, XP/h, comida),
// mas com margens maiores (1% de XP e 5% de comida), porque a passiva sorteia e uma diferença pequena pode ser só ruído da simulação.
function pontosMelhorQue(a, b) {
  if (Math.abs(a.deathsH - b.deathsH) > PONTOS.mortesMax) return a.deathsH < b.deathsH;
  if (Math.abs(a.xpH - b.xpH) > Math.max(a.xpH, b.xpH) * 2 * PONTOS.toleranciaXp) return a.xpH > b.xpH;
  return b.foods - a.foods >= Math.max(1, b.foods * PONTOS.margemTrocaComida);
}

// Melhor distribuição dos pontos para a caçada atual com as `marcas`.
// Varre o ataque de 0 a todos os pontos (o resto em defesa), escolhe, e então testa trocar o resto por vida ou passiva.
async function pontosOtimizar(marcas, op = {}) {
  const P = op.pontos ?? earned(), N = op.encontros ?? PONTOS.encontros, estoque = op.estoque ?? S.stock, lista = [];
  for (let a = 0; a <= P; a++) { lista.push(pontosAvaliar({ atk: a, def: P - a, hp: 0, pas: 0 }, marcas, N)); if (op.aoProgresso) op.aoProgresso(); await pontosCede(); }
  let melhor = pontosEscolher(lista, estoque);
  const a = melhor.aloc.atk, R = P - a, meio = Math.floor(R / 2);
  const outros = [{ atk: a, def: 0, hp: R, pas: 0 }, { atk: a, def: 0, hp: 0, pas: R }, { atk: a, def: meio, hp: R - meio, pas: 0 }, { atk: a, def: meio, hp: 0, pas: R - meio }]
    .filter(x => R > 0);
  for (const x of outros) { const r = pontosAvaliar(x, marcas, N); if (pontosMelhorQue(r, melhor)) melhor = r; if (op.aoProgresso) op.aoProgresso(); await pontosCede(); }
  const maxXp = Math.max(...lista.filter(r => r.deathsH <= PONTOS.mortesMax).map(r => r.xpH), 0);
  // Mais econômica: a menor comida entre as que perdem até 3% do XP máximo (só vale mostrar se for diferente da recomendada).
  const baratas = lista.filter(r => r.deathsH <= PONTOS.mortesMax && r.xpH >= maxXp * (1 - PONTOS.toleranciaEconomia));
  const barata = baratas.sort((x, y) => x.foods - y.foods || y.xpH - x.xpH)[0];
  const economica = barata && barata.aloc.atk < melhor.aloc.atk && barata.foods < melhor.foods * 0.97 ? barata : null;
  const atuais = (op.atuais || []).map(({ id, aloc }) => ({ id, ...pontosAvaliar(aloc, marcas, N) }));
  return { pontos: P, lista, recomendada: melhor, economica, tudoAtaque: lista[P], atuais, estoque };
}

// Menor ataque que já chega ao XP/h máximo: acima disso, cada ponto a mais em ataque não faz o monstro cair em menos golpes.
function pontosDegrau(lista) {
  const ok = lista.filter(r => r.deathsH <= PONTOS.mortesMax), max = Math.max(...ok.map(r => r.xpH));
  return ok.filter(r => r.xpH >= max * (1 - PONTOS.toleranciaXp)).map(r => r.aloc.atk).sort((a, b) => a - b)[0];
}

// Linhas da curva em que o XP/h muda (os "degraus"), para mostrar numa tabela curta.
function pontosCurva(lista) {
  const out = []; let ref = null;
  lista.forEach((r, i) => { if (ref === null || r.xpH > ref * (1 + PONTOS.toleranciaXp)) { out.push(r); ref = r.xpH; } });
  return out;
}

// ---------- Bestiário ----------
// Ganho de cada marca possível (monstro × tipo × nível) sozinha, com a distribuição `aloc` fixa.
// valor = ganho de XP/h (%) + um quarto da comida economizada (%): a defesa do Bestiário só poupa comida.
// Marca que não dá pelo menos 0,5% de XP/h nem 2% de comida é tratada como sem efeito (abaixo disso é ruído da simulação).
async function pontosMarcasRanking(aloc, op = {}) {
  const N = op.encontros ?? PONTOS.encontros, base = pontosAvaliar(aloc, emptyMarks(), N), out = [];
  for (const m of monsKeys()) for (const t of MARK_TYPES) for (let l = 1; l <= 3; l++) {
    const marcas = emptyMarks(); marcas[m][t] = l;
    const r = pontosAvaliar(aloc, marcas, N);
    const ganhoXp = (r.xpH / base.xpH - 1) * 100, economia = base.foods > 0 ? (1 - r.foods / base.foods) * 100 : 0;
    const util = ganhoXp >= PONTOS.ganhoMinimoXp || economia >= PONTOS.economiaMinima;
    out.push({ monstro: m, tipo: t, nivel: l, custo: COST[l], ganhoXp, economia, bruto: ganhoXp + PONTOS.pesoComida * economia, valor: util ? Math.max(0, ganhoXp) + PONTOS.pesoComida * Math.max(0, economia) : 0 });
    if (op.aoProgresso) op.aoProgresso(); await pontosCede();
  }
  return { base, itens: out };
}

// Melhor conjunto de marcas dentro do orçamento (pontos do Bestiário): até 2 por monstro, um nível por tipo em cada monstro,
// cada (tipo, nível) em um monstro só. Soma o valor de cada marca (as interações só aparecem na reavaliação do plano).
// Gasta o orçamento todo que for possível: primeiro vale o valor medido; depois o ganho bruto (mesmo abaixo do ruído); depois gastar mais.
// Uma marca sem efeito medido só ocupa o lugar de pontos que sobrariam (marca nunca piora o personagem).
function pontosMarcasPlano(itens, orcamento) {
  const pontuar = i => i.valor * 1000 + (i.bruto ?? i.valor), mons = monsKeys(), val = new Map(itens.map(i => [i.monstro + '|' + i.tipo + '|' + i.nivel, i]));
  const opcoes = m => {
    const marcas = [...val.values()].filter(i => i.monstro === m), out = [{ itens: [], valor: 0, custo: 0 }];
    marcas.forEach(a => out.push({ itens: [a], valor: pontuar(a), custo: a.custo }));
    marcas.forEach((a, i) => marcas.slice(i + 1).forEach(b => { if (a.tipo !== b.tipo) out.push({ itens: [a, b], valor: pontuar(a) + pontuar(b), custo: a.custo + b.custo }); }));
    return out;
  };
  const por = mons.map(opcoes);
  let melhor = { valor: 0, custo: 0, itens: [] };
  const rec = (i, usados, valor, custo, itens) => {
    if (custo > orcamento) return;
    if (i === mons.length) { if (valor > melhor.valor + 1e-9 || (Math.abs(valor - melhor.valor) < 1e-9 && custo > melhor.custo)) melhor = { valor, custo, itens }; return; }
    for (const o of por[i]) {
      const chaves = o.itens.map(x => x.tipo + x.nivel);
      if (chaves.some(k => usados.has(k))) continue;
      chaves.forEach(k => usados.add(k));
      rec(i + 1, usados, valor + o.valor, custo + o.custo, itens.concat(o.itens));
      chaves.forEach(k => usados.delete(k));
    }
  };
  rec(0, new Set(), 0, 0, []);
  const marcas = emptyMarks(); melhor.itens.forEach(i => { marcas[i.monstro][i.tipo] = i.nivel; });
  return { marcas, itens: melhor.itens.sort((a, b) => (b.valor - a.valor) || ((b.bruto ?? 0) - (a.bruto ?? 0))), custo: melhor.custo, valor: melhor.itens.reduce((s, i) => s + i.valor, 0), orcamento };
}

// ---------- PvP (Grand Arena) ----------
// Candidatos: o ataque, a defesa e a vida repartidos em quartos (15 combinações). Passiva de classe não vale na arena.
function pontosPvpCandidatos(P) {
  const q = 4, seen = new Set(), out = [];
  for (let i = 0; i <= q; i++) for (let j = 0; i + j <= q; j++) {
    const a = Math.round(i * P / q), d = Math.min(P - a, Math.round(j * P / q)), k = a + '/' + d;
    if (!seen.has(k)) { seen.add(k); out.push({ atk: a, def: d, hp: P - a - d, pas: 0 }); }
  }
  return out;
}

// Todos contra todos (melhor de 3). "campo" é a média de vitórias contra as outras distribuições; "contraMax" é contra o oponente máximo.
async function pontosPvp(op = {}) {
  const P = op.pontos ?? earned(), N = op.encontros ?? 800, cands = pontosPvpCandidatos(P);
  const lut = cands.map(a => fighterFromState({ ...a, marks: S.A.marks })), score = cands.map(() => 0);
  const melhorDe3 = p => p * p * (3 - 2 * p);
  for (let i = 0; i < lut.length; i++) for (let j = i + 1; j < lut.length; j++) {
    const rnd = mulberry32(20261207 + i * 101 + j); let w = 0;
    for (let n = 0; n < N; n++) w += arenaRound(lut[i], lut[j], rnd);
    const m = melhorDe3(w / N); score[i] += m; score[j] += 1 - m;
    if (op.aoProgresso) op.aoProgresso(); await pontosCede();
  }
  const foe = maxOpponent();
  const lista = cands.map((a, i) => {
    const rnd = mulberry32(20261208 + i); let w = 0; for (let n = 0; n < N; n++) w += arenaRound(lut[i], foe, rnd);
    return { aloc: a, ataque: lut[i].attack, defesa: lut[i].defense, vida: lut[i].hp, campo: score[i] / (cands.length - 1), contraMax: melhorDe3(w / N) };
  }).sort((a, b) => b.campo - a.campo);
  return { pontos: P, lista, melhor: lista[0] };
}

export { PONTOS, pontosOtimizar, pontosDegrau, pontosCurva, pontosMarcasRanking, pontosMarcasPlano, pontosPvp };
export { pontosAvaliar, pontosEscolher, pontosPvpCandidatos }; // só para o teste
