"use strict";

// Os dados vêm de bosses.js; o ciclo e o relógio, de boss-core.js. Os dois são carregados antes deste arquivo.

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

const TIMER_STORE = "veldrass-boss-timer-v1";
let timerMode = "entry";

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

function showToast(message) {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.setAttribute("aria-hidden", "false");
  toast.classList.add("visible");
  toastTimer = window.setTimeout(() => {
    toast.classList.remove("visible");
    toast.setAttribute("aria-hidden", "true");
  }, 3600);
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

try { timerMode = localStorage.getItem(TIMER_STORE) === "battle" ? "battle" : "entry"; } catch { /* sem armazenamento */ }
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
  if (notice) notice.hidden = !usingDeviceClock;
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

  updateHero(states);
  checkAlerts(states, nowMs);
  updateTabTitle(states);
}

