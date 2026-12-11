// Cálculos da forja: XP por nível, tempo e materiais. Depende de data.js (FORJA). Sem DOM: é coberto por forja.test.mjs.
// Regras (GameMath, GameConfigService, ForgeService do jogo):
//  - XP para subir do nível L: round(base × multiplicador^(L-1)).
//  - Eficiência: 0,2% por nível de forja (máx. 20%) + bônus de fogueira/propriedade; no máximo 90%.
//    Cada fabricação dura ceil(segundos × (1 − eficiência)).
//  - Uma peça precisa das barras: cada barra é uma fundição (com o próprio XP e tempo) feita antes.
const FORJA_NIVEL_MAX = 100;
const forjaLimite = L => Math.round(FORJA.curva.base * Math.pow(FORJA.curva.multiplier, Math.max(1, L) - 1));
const forjaAcumulado = L => { let s = 0; for (let i = 1; i < L; i++) s += forjaLimite(i); return s; };
const forjaEficiencia = (nivel, extra) => Math.min(90, Math.min(20, nivel * 0.2) + Math.max(0, extra || 0));
const forjaSegundos = (base, ef) => Math.max(1, Math.ceil(base * (1 - ef / 100)));

const forjaNomeMetal = m => FORJA.itens[m + '_ore']?.[0].replace('Minério de ', '') ?? m;

// Todos os métodos: fundir barra (um por metal), peças e ferramentas de pedra.
const FORJA_METODOS = [
  ...Object.entries(FORJA.barras).map(([chave, b]) => ({ id: 'barra:' + b.metal, tipo: 'barra', metal: b.metal, nivel: b.nivel, xp: b.xp, s: b.s, m: b.m, v: FORJA.itens[chave][1], ex: [] })),
  ...FORJA.metodos
];
const forjaMetodo = id => FORJA_METODOS.find(m => m.id === id);
const forjaTipos = { barra: 'Fundir barra', arco: 'Arco ou cajado', espada: 'Espada ou escudo', pedra: 'Ferramenta de pedra' };
const forjaRotulo = m => (m.tipo === 'pedra' ? forjaTipos.pedra : forjaTipos[m.tipo] + ' de ' + forjaNomeMetal(m.metal));

// Uma fabricação completa do método, contando as fundições das barras que ela gasta.
// Devolve XP, tempo, materiais crus (minério, carvão, madeira...) e o valor dos itens.
function forjaCusto(metodo, nivel, extra) {
  const ef = forjaEficiencia(nivel, extra), mats = {};
  const soma = (k, q) => { mats[k] = (mats[k] || 0) + q; };
  let xp = metodo.xp, s = forjaSegundos(metodo.s, ef), minerios = 0;
  for (const [item, q] of metodo.m) {
    const barra = FORJA.barras[item];
    if (!barra) { soma(item, q); continue; }
    xp += barra.xp * q; s += forjaSegundos(barra.s, ef) * q;
    for (const [bi, bq] of barra.m) { soma(bi, bq * q); if (bi.endsWith('_ore')) minerios += bq * q; }
  }
  const gasto = Object.entries(mats).reduce((a, [k, q]) => a + q * FORJA.itens[k][1], 0);
  return { xp, s, xph: xp / s * 3600, mats, minerios, xpPorMinerio: minerios ? xp / minerios : null, venda: metodo.v, gasto };
}

const forjaDisponiveis = nivel => FORJA_METODOS.filter(m => m.nivel <= nivel);
const forjaMelhor = (lista, nivel, extra) => lista.reduce((a, m) => (forjaCusto(m, nivel, extra).xph > forjaCusto(a, nivel, extra).xph ? m : a));

// Estratégias: 'arco' (recomendada: arco/cajado ou ferramenta de pedra), 'rapido' (qualquer método, inclusive barra de ouro)
// ou 'fixo' (um método escolhido; antes de liberar, usa a recomendada).
function forjaEscolher(estrategia, fixoId, nivel, extra) {
  const livres = forjaDisponiveis(nivel);
  if (estrategia === 'fixo') { const f = forjaMetodo(fixoId); if (f && f.nivel <= nivel) return f; }
  if (estrategia === 'rapido') return forjaMelhor(livres, nivel, extra);
  return forjaMelhor(livres.filter(m => m.tipo === 'arco' || m.tipo === 'pedra'), nivel, extra);
}

// Do nível/XP atuais até o nível desejado. Devolve as etapas (níveis seguidos com o mesmo método) e os totais.
function forjaPlano({ nivel, xpAtual = 0, alvo, estrategia = 'arco', fixoId = '', extra = 0 }) {
  const out = { etapas: [], segundos: 0, xp: 0, fabricacoes: 0, mats: {}, venda: 0, gasto: 0 };
  let L = nivel, xpNo = Math.min(Math.max(0, xpAtual), forjaLimite(nivel) - 1), etapa = null;
  while (L < alvo) {
    const m = forjaEscolher(estrategia, fixoId, L, extra), c = forjaCusto(m, L, extra);
    const falta = forjaLimite(L) - xpNo, n = Math.max(1, Math.ceil(falta / c.xp));
    if (!etapa || etapa.metodo !== m) { etapa = { de: L, ate: L + 1, metodo: m, fabricacoes: 0, segundos: 0, xp: 0 }; out.etapas.push(etapa); }
    etapa.ate = L + 1; etapa.fabricacoes += n; etapa.segundos += n * c.s; etapa.xp += n * c.xp;
    out.segundos += n * c.s; out.xp += n * c.xp; out.fabricacoes += n; out.venda += n * c.venda; out.gasto += n * c.gasto;
    for (const [k, q] of Object.entries(c.mats)) out.mats[k] = (out.mats[k] || 0) + q * n;
    xpNo += n * c.xp - forjaLimite(L); L++;
    while (L < alvo && xpNo >= forjaLimite(L)) { xpNo -= forjaLimite(L); etapa.ate = L + 1; L++; }
  }
  return out;
}

// O que cada nível libera (receitas novas de barras e peças).
function forjaLibera(nivel) {
  const novos = FORJA_METODOS.filter(m => m.nivel === nivel && m.tipo !== 'pedra');
  const nomes = [];
  for (const m of novos) { const t = m.tipo === 'barra' ? 'Barra de ' + forjaNomeMetal(m.metal) : m.tipo === 'arco' ? 'Arco e cajado de ' + forjaNomeMetal(m.metal) : 'Espada e escudo de ' + forjaNomeMetal(m.metal); nomes.push(t); }
  return nomes;
}

const forjaHoras = s => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? h + ' h ' + String(m).padStart(2, '0') + ' min' : m + ' min'; };
