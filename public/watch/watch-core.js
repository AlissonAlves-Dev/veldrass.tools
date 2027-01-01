"use strict";

// Ordem e filtro por nível dos cards do Boss Watch. Não toca na tela (coberto por watch.test.mjs).
// getPriority vem do boss-core.js, ainda script comum, carregado antes.

const VIEW_STORE = "veldrass-boss-view-v1";

// O que está salvo, conferido: o que não servir volta ao padrão.
// `hidden` guarda os níveis desligados, para um boss novo já nascer visível.
function parseView(raw, levels) {
  let saved = null;
  try { saved = JSON.parse(raw); } catch { /* estragado: vale o padrão */ }
  return {
    order: saved?.order === "level" ? "level" : "spawn",
    hidden: levels.filter((level) => Array.isArray(saved?.hidden) && saved.hidden.includes(level))
  };
}

// "spawn": a mesma regra do painel principal (pickFeatured), para o primeiro card ser o boss do destaque.
function orderStates(states, order) {
  return [...states].sort(order === "level"
    ? (a, b) => a.boss.level - b.boss.level
    : (a, b) => getPriority(a.state) - getPriority(b.state) || a.state.remaining - b.state.remaining);
}

// O que dizer sobre o que o filtro escondeu, ou null. `show` são os níveis que o botão religa.
// Os alertas não olham o filtro: um boss escondido continua avisando.
function filterNotice(list, hidden, alerts) {
  const hiddenBosses = list.filter((boss) => hidden.includes(boss.level));
  const warned = alerts.on ? hiddenBosses.filter((boss) => alerts.bosses.includes(boss.id)) : [];
  const nothing = hiddenBosses.length === list.length;
  if (!nothing && !warned.length) return null;

  const names = warned.map((boss) => boss.name.split(/[ ,]/)[0]);
  const joined = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names[0];
  const warning = !warned.length ? ""
    : warned.length > 1 ? `${joined} estão escondidos e com aviso ligado.`
    : `${joined} está escondido e com aviso ligado.`;

  return {
    text: nothing ? `Nenhum nível marcado. ${warning}`.trim() : warning,
    label: nothing ? "Mostrar todos" : "Mostrar",
    show: (nothing ? hiddenBosses : warned).map((boss) => boss.level)
  };
}

export { orderStates, filterNotice, parseView, VIEW_STORE };
