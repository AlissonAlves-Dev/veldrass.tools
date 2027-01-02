"use strict";

// As contas da agenda de 24 h do Boss Watch. Não toca na tela (coberto por agenda.test.mjs).

import { getBossState, MINUTE, ENTRY_DURATION, CYCLE_DURATION } from "../boss-core.js";

const AGENDA_HORIZON = 24 * 60 * MINUTE;

const agendaDateKey = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
const agendaDateText = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "numeric", month: "short" });

// Aberturas de entrada que ainda não fecharam e começam em menos de 24 h, por ordem de horário.
// Os níveis escondidos pelo filtro ficam de fora.
function agendaEvents(list, nowMs, hidden = []) {
  const events = [];
  for (const boss of list) {
    if (hidden.includes(boss.level)) continue;
    const currentCycle = getBossState(boss, nowMs).nextSpawn - CYCLE_DURATION;
    for (let opensAt = currentCycle; opensAt < nowMs + AGENDA_HORIZON; opensAt += CYCLE_DURATION) {
      if (opensAt + ENTRY_DURATION > nowMs) events.push({ key: `${boss.id}:${opensAt}`, boss, opensAt });
    }
  }
  return events.sort((a, b) => a.opensAt - b.opensAt);
}

// Separa pelo dia de Brasília. "Ontem" só aparece com uma entrada aberta antes da meia-noite e ainda não fechada.
function agendaDays(events, nowMs) {
  const names = {
    [agendaDateKey.format(nowMs - AGENDA_HORIZON)]: "Ontem",
    [agendaDateKey.format(nowMs)]: "Hoje",
    [agendaDateKey.format(nowMs + AGENDA_HORIZON)]: "Amanhã"
  };
  const days = [];
  for (const event of events) {
    const key = agendaDateKey.format(event.opensAt);
    if (days.at(-1)?.key !== key) {
      days.push({ key, title: `${names[key]}, ${agendaDateText.format(event.opensAt).replace(/\./g, "")}`, events: [] });
    }
    days.at(-1).events.push(event);
  }
  return days;
}

// "37 min" ou "2 h 07". Arredonda para cima, como o texto dos alertas.
function agendaDuration(milliseconds) {
  const total = Math.ceil(milliseconds / MINUTE);
  const hours = Math.floor(total / 60);
  return hours ? `${hours} h ${String(total % 60).padStart(2, "0")}` : `${total} min`;
}

function agendaWhen(opensAt, nowMs) {
  return opensAt > nowMs
    ? `em ${agendaDuration(opensAt - nowMs)}`
    : `aberta, fecha em ${agendaDuration(opensAt + ENTRY_DURATION - nowMs)}`;
}

export { agendaEvents, agendaDays, agendaWhen };
