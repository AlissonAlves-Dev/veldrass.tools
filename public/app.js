"use strict";

// Os dados vêm de bosses.js; o ciclo e o relógio, de boss-core.js.

import { bosses } from "./bosses.js";
import { getServerNow, syncFailed, storedTimerMode, getBossState, pickFeatured, viewState, formatDuration, clockHandlers, syncServerClock, keepClockSynced, TIMER_STORE } from "./boss-core.js";
import { setupAlerts, checkAlerts, alertTitle, alertPrefs } from "./alerts.js";
import { orderStates, filterNotice, parseView, VIEW_STORE } from "./watch/watch-core.js";
import { agendaEvents, agendaDays, agendaWhen } from "./watch/agenda-core.js";
import { bossShortName, discordBoss, discordAgenda, agendaIcs, ICS_NAME } from "./watch/share-core.js";

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "short",
  day: "2-digit",
  month: "short"
});

const timeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false
});

const shortTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
});

const grid = document.querySelector("#boss-grid");
const installButton = document.querySelector("#install-button");
const toast = document.querySelector("#toast");
let deferredInstallPrompt = null;

let toastTimer = null;

let timerMode = "entry";

// Ordem e níveis escondidos, como estão salvos neste aparelho.
let bossView = { order: "spawn", hidden: [] };
let shownNotice = null;

function locationIcon() {
  return '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
}

function createBossCards() {
  grid.innerHTML = bosses.map((boss) => `
    <article class="boss-card" id="boss-${boss.id}" data-phase="wait">
      <div>
        <p class="boss-level">NÍVEL ${boss.level}</p>
        <h3 class="boss-name">${boss.name}</h3>
        <p class="boss-location">${locationIcon()}<span>${boss.location}</span></p>
      </div>
      <div class="boss-timing">
        <span class="status">Aguardando</span>
        <strong class="boss-countdown">--:--:--</strong>
        <span class="boss-next">Próximo: --:--</span>
      </div>
      <div class="progress-track" aria-hidden="true"><div class="progress-fill"></div></div>
    </article>
  `).join("");
}

function updateCard(boss, state) {
  const card = document.querySelector(`#boss-${boss.id}`);
  card.dataset.phase = state.phase;
  card.querySelector(".status").textContent = state.status;
  const view = viewState(state, timerMode);
  card.querySelector(".boss-countdown").textContent = formatDuration(view.remaining);
  card.querySelector(".boss-next").textContent = state.phase === "entry"
    ? `Aberto desde ${shortTimeFormatter.format(new Date(state.eventTime))}`
    : `${timerMode === "battle" ? "Próxima batalha" : "Próximo"}: ${shortTimeFormatter.format(new Date(view.nextAt))}`;
  const progress = Math.min(100, Math.max(0, (state.phaseElapsed / state.phaseDuration) * 100));
  card.querySelector(".progress-fill").style.width = `${progress}%`;
}

// Move os cards só quando a ordem muda, para a tela ficar parada entre um segundo e outro.
// A ordem muda no próprio documento, para o teclado e o leitor de tela seguirem o que se vê.
function arrangeCards(states) {
  const cards = orderStates(states, bossView.order).map(({ boss }) => document.querySelector(`#boss-${boss.id}`));
  if (cards.every((card, index) => grid.children[index] === card)) return;
  const focused = grid.contains(document.activeElement) ? document.activeElement : null;
  cards.forEach((card) => grid.appendChild(card));
  focused?.focus({ preventScroll: true }); // mover o card tira o foco dele
}

function updateFilterNotice() {
  shownNotice = filterNotice(bosses, bossView.hidden, alertPrefs);
  const text = document.querySelector("#filter-text");
  const button = document.querySelector("#filter-show");
  // Só troca o que mudou, para o leitor de tela não repetir.
  if (text.textContent !== (shownNotice?.text ?? "")) text.textContent = shownNotice?.text ?? "";
  button.textContent = shownNotice?.label ?? "";
  button.hidden = !shownNotice;
  document.querySelector("#filter-notice").classList.toggle("on", Boolean(shownNotice));
}

// Deixa os filhos iguais à lista, mexendo só no que entrou ou saiu. A lista e os filhos estão na mesma ordem.
function syncChildren(parent, items, keyOf, create, update) {
  const keys = items.map(keyOf);
  [...parent.children].forEach((child) => { if (!keys.includes(child.dataset.key)) child.remove(); });
  items.forEach((item, index) => {
    let child = parent.children[index];
    if (child?.dataset.key !== keys[index]) {
      child = create(item);
      child.dataset.key = keys[index];
      parent.insertBefore(child, parent.children[index] ?? null);
    }
    update(child, item);
  });
}

// Só troca o texto que mudou: a agenda fica parada entre um minuto e outro.
function writeText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function createAgendaDay() {
  const day = document.createElement("div");
  day.className = "agenda-day";
  day.innerHTML = "<h3></h3><ol></ol>";
  return day;
}

function createAgendaRow({ boss, opensAt }) {
  const row = document.createElement("li");
  row.className = "agenda-row";
  row.innerHTML = `
    <time datetime="${new Date(opensAt).toISOString()}">${shortTimeFormatter.format(new Date(opensAt))}</time>
    <span class="agenda-boss"><strong>${bossShortName(boss)}</strong><small>Nível ${boss.level}, ${boss.location}</small></span>
    <span class="agenda-left"></span>
    <button class="agenda-copy" type="button" title="Copiar para o Discord" aria-label="Copiar horário de ${bossShortName(boss)}, ${shortTimeFormatter.format(new Date(opensAt))}">${copyIcon()}</button>`;
  row.querySelector(".agenda-copy").addEventListener("click", () => {
    const nowMs = shareTime();
    if (nowMs !== null) copyBoss({ boss, opensAt }, nowMs);
  });
  return row;
}

// A agenda segue o filtro dos cards. Não é região anunciada: o leitor de tela não fala a cada minuto.
function renderAgenda(nowMs) {
  const days = agendaDays(agendaEvents(bosses, nowMs, bossView.hidden), nowMs);
  const volta = guardarFoco(document.querySelector("#agenda-list")); // a linha que passou sai da lista
  syncChildren(document.querySelector("#agenda-list"), days, (day) => day.key, createAgendaDay, (element, day) => {
    writeText(element.querySelector("h3"), day.title);
    syncChildren(element.querySelector("ol"), day.events, (event) => event.key, createAgendaRow, (row, event) => {
      row.classList.toggle("open", event.opensAt <= nowMs);
      writeText(row.querySelector(".agenda-left"), agendaWhen(event.opensAt, nowMs));
    });
  });
  const empty = document.querySelector("#agenda-empty");
  writeText(empty, "Nenhum boss nos níveis marcados.");
  empty.hidden = days.length > 0;
  document.querySelector("#agenda-filtered").hidden = !bossView.hidden.length;
  document.querySelector("#agenda-share").hidden = !days.length;
  volta(() => document.querySelector("#agenda-title"));
}

// O filtro só esconde o card e a linha da agenda. Destaque, título da aba e alertas continuam com todos os bosses.
function applyFilter() {
  bosses.forEach((boss) => {
    document.querySelector(`#boss-${boss.id}`).hidden = bossView.hidden.includes(boss.level);
    document.querySelector(`#level-${boss.level}`).checked = !bossView.hidden.includes(boss.level);
  });
  updateFilterNotice();
  render(); // a agenda muda junto, sem esperar o próximo segundo
}

function saveBossView() {
  try { localStorage.setItem(VIEW_STORE, JSON.stringify(bossView)); } catch { /* vale até fechar */ }
}

function setupBossView() {
  let saved = null;
  try { saved = localStorage.getItem(VIEW_STORE); } catch { /* sem armazenamento */ }
  bossView = parseView(saved, bosses.map((boss) => boss.level));

  document.querySelectorAll('input[name="boss-order"]').forEach((input) => {
    input.checked = input.value === bossView.order;
    input.addEventListener("change", () => {
      bossView.order = input.value;
      saveBossView();
      render();
    });
  });

  bosses.forEach((boss) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = `level-${boss.level}`;
    input.setAttribute("aria-label", `Mostrar o nível ${boss.level}`);
    input.addEventListener("change", () => {
      bossView.hidden = input.checked
        ? bossView.hidden.filter((level) => level !== boss.level)
        : [...bossView.hidden, boss.level];
      saveBossView();
      applyFilter();
    });
    label.append(input, document.createTextNode(String(boss.level)));
    document.querySelector("#level-filter").appendChild(label);
  });

  document.querySelector("#filter-show").addEventListener("click", () => {
    const [first] = shownNotice.show;
    bossView.hidden = bossView.hidden.filter((level) => !shownNotice.show.includes(level));
    saveBossView();
    applyFilter();
    document.querySelector(`#level-${first}`).focus(); // o botão sumiu: o foco vai para o nível que voltou
  });

  // Ligar os alertas também muda o aviso. O evento chega aqui depois de alerts.js já ter guardado a escolha.
  document.querySelector("#alert-switches").addEventListener("change", updateFilterNotice);
  applyFilter();
}

function updateHero(states) {
  const { boss, state } = pickFeatured(states);
  const title = state.phase === "entry"
    ? `${boss.name} está com entrada aberta`
    : state.phase === "battle"
      ? `${boss.name} está em batalha`
      : `${boss.name} ${timerMode === "battle" ? "batalha" : "surge"} às ${shortTimeFormatter.format(new Date(viewState(state, timerMode).nextAt))}`;

  document.querySelector("#next-title").textContent = title;
  document.querySelector("#next-meta").textContent = `Nível ${boss.level} · ${boss.location}`;
  const view = viewState(state, timerMode);
  document.querySelector("#hero-countdown").textContent = formatDuration(view.remaining);
  document.querySelector("#hero-countdown-label").textContent = view.label;
}

// O aviso flutuante é só visual: quem fala é o anunciador da página.
// Depois de sumir, esvazia: o texto velho não fica na página.
function showToast(message) {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  anunciar(message);
  toast.classList.add("visible");
  toastTimer = window.setTimeout(() => {
    toast.classList.remove("visible");
    toastTimer = window.setTimeout(() => { toast.textContent = ""; }, 400); // depois do esmaecer
  }, 3600);
}

// ---------- compartilhar ----------

function copyIcon() {
  return '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>';
}

// Hora para compartilhar: a mesma que a tela usa. Antes de sincronizar, avisa e devolve null.
function shareTime() {
  const nowMs = getServerNow() ?? (syncFailed ? Date.now() : null);
  if (nowMs === null) showToast("Sincronizando o horário. Tente de novo em instantes.");
  return nowMs;
}

// Para navegador sem a área de transferência nova (alguns abertos dentro de outro app).
function copyWithField(text) {
  const focused = document.activeElement;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", ""); // não abre o teclado do celular
  Object.assign(field.style, { position: "fixed", top: "0", opacity: "0" }); // selecionar não rola a página
  document.body.appendChild(field);
  field.focus({ preventScroll: true });
  field.select();
  let copied = false;
  try { copied = document.execCommand("copy"); } catch { /* sem cópia */ }
  field.remove();
  focused?.focus({ preventScroll: true });
  return copied;
}

async function copyText(text, message) {
  let copied = false;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch { copied = copyWithField(text); }
  showToast(copied ? message : "Não deu para copiar neste navegador.");
}

function copyBoss(event, nowMs) {
  copyText(discordBoss(event, nowMs), `Copiado: horário de ${bossShortName(event.boss)}. Cole no Discord.`);
}

function downloadFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// O card copia o próximo horário do seu boss (o atual, com a entrada aberta). A agenda leva o que está na lista.
// Chamado depois dos alertas, para o botão vir depois de "Avisar" também no teclado.
function setupSharing() {
  bosses.forEach((boss) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "boss-copy";
    button.textContent = "Copiar horário";
    button.setAttribute("aria-label", `Copiar horário de ${boss.name}`);
    button.addEventListener("click", () => {
      const nowMs = shareTime();
      if (nowMs !== null) copyBoss(agendaEvents([boss], nowMs)[0], nowMs);
    });
    document.querySelector(`#boss-${boss.id}`).appendChild(button);
  });

  document.querySelector("#agenda-copy").addEventListener("click", () => {
    const nowMs = shareTime();
    if (nowMs === null) return;
    const events = agendaEvents(bosses, nowMs, bossView.hidden);
    copyText(discordAgenda(events), `Copiado: ${events.length} horários. Cole no Discord.`);
  });
  document.querySelector("#agenda-ics").addEventListener("click", () => {
    const nowMs = shareTime();
    if (nowMs === null) return;
    const events = agendaEvents(bosses, nowMs, bossView.hidden);
    downloadFile(ICS_NAME, agendaIcs(events, nowMs), "text/calendar;charset=utf-8");
    showToast(`Baixando ${ICS_NAME} com ${events.length} horários.`);
  });
}

function updateClock(now) {
  document.querySelector("#current-date").textContent = dateFormatter.format(now).replace(".", "");
  document.querySelector("#current-time").textContent = timeFormatter.format(now);
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  installButton.hidden = false;
});

installButton.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  installButton.hidden = true;
});

window.addEventListener("appinstalled", () => {
  installButton.hidden = true;
  showToast("Boss Watch instalado.");
});

createBossCards();
setupAlerts();
setupBossView(); // depois dos alertas: o aviso do filtro olha a escolha deles
setupSharing();

timerMode = storedTimerMode();
document.querySelectorAll('input[name="timer-mode"]').forEach((input) => {
  input.checked = input.value === timerMode;
  input.addEventListener("change", () => {
    timerMode = input.value;
    try { localStorage.setItem(TIMER_STORE, timerMode); } catch { /* vale até fechar */ }
    render();
  });
});

document.querySelector("#next-title").textContent =
  "Sincronizando horário…";

// O relógio avisa; o que aparece na tela é decidido aqui.
clockHandlers.update = render;
clockHandlers.offline = (hasReference) => showToast(hasReference
  ? "Sem conexão com o servidor. Mantendo a última referência de horário."
  : "Sem conexão com o servidor. Usando o horário do aparelho.");

syncServerClock();

// Atualiza a tela sem consultar o servidor a cada segundo. O worker mantém o ritmo com a aba em segundo plano.
if ("Worker" in window) new Worker("/alerts-tick.js").onmessage = render;
else window.setInterval(render, 1000);

keepClockSynced();

function updateTabTitle(states) {
  // Mesmo critério do painel principal: com uma entrada aberta, ela vem primeiro.
  const { boss, state } = pickFeatured(states);

  document.title = alertTitle() || (state.phase === "entry"
    ? `Entrada aberta ${formatDuration(state.remaining)} · ${boss.name}`
    : `${formatDuration(viewState(state, timerMode).remaining)} Boss Watch · Veldrass`);
}

function updateClockNotice(usingDeviceClock) {
  const notice = document.querySelector("#clock-notice");
  if (!notice) return;
  // O aviso aparece já com o texto: o leitor de tela só fica sabendo pelo anunciador.
  // No mesmo assunto do aviso flutuante, para a falta de servidor ser falada uma vez só.
  if (usingDeviceClock && notice.hidden) anunciar(notice.textContent);
  notice.hidden = !usingDeviceClock;
}

function render() {
  let nowMs = getServerNow();
  const usingDeviceClock = nowMs === null && syncFailed;

  // Enquanto a primeira sincronização está em andamento, não mostra nada calculado pelo PC.
  // Se ela falhou, usa o relógio do aparelho e avisa na tela.
  if (nowMs === null) {
    if (!usingDeviceClock) return;
    nowMs = Date.now();
  }

  updateClockNotice(usingDeviceClock);

  const now = new Date(nowMs);

  const states = bosses.map((boss) => ({
    boss,
    state: getBossState(boss, nowMs)
  }));

  updateClock(now);

  states.forEach(({ boss, state }) => {
    updateCard(boss, state);
  });
  arrangeCards(states);
  renderAgenda(nowMs);

  updateHero(states);
  checkAlerts(states, nowMs);
  updateTabTitle(states);
}

export { render }; // só para o teste
