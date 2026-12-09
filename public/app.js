"use strict";

let serverClock = null;
let clockSyncRunning = false;
// Verdadeiro quando a primeira sincronização falha: a tela usa o relógio do aparelho, com aviso.
let syncFailed = false;

const MINUTE = 60 * 1000;
const ENTRY_DURATION = 10 * MINUTE;
const BATTLE_DURATION = 10 * MINUTE;
const WAIT_DURATION = 7 * 60 * MINUTE + 50 * MINUTE;
const CYCLE_DURATION = ENTRY_DURATION + BATTLE_DURATION + WAIT_DURATION;
// Respostas de /api/time mais lentas que isso não substituem uma referência já obtida.
const MAX_ROUND_TRIP = 5000;

// Os dados são carregados de bosses.js antes deste arquivo.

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

function positiveModulo(value, divisor) {
  return ((value % divisor) + divisor) % divisor;
}

function getBossState(boss, nowMs) {
  // Recalcular pelo relógio evita acumular atrasos de setInterval.
  // Módulo positivo também extrapola ciclos anteriores à referência.
  const elapsed = positiveModulo(nowMs - boss.anchorMs, CYCLE_DURATION);
  const cycleStart = nowMs - elapsed;

  if (elapsed < ENTRY_DURATION) {
    return {
      phase: "entry",
      status: "Entrada aberta",
      label: "entrada fecha em",
      remaining: ENTRY_DURATION - elapsed,
      phaseDuration: ENTRY_DURATION,
      phaseElapsed: elapsed,
      nextSpawn: cycleStart + CYCLE_DURATION,
      eventTime: cycleStart
    };
  }

  if (elapsed < ENTRY_DURATION + BATTLE_DURATION) {
    return {
      phase: "battle",
      status: "Em batalha",
      label: "batalha termina em",
      remaining: ENTRY_DURATION + BATTLE_DURATION - elapsed,
      phaseDuration: BATTLE_DURATION,
      phaseElapsed: elapsed - ENTRY_DURATION,
      nextSpawn: cycleStart + CYCLE_DURATION,
      eventTime: cycleStart + ENTRY_DURATION
    };
  }

  return {
    phase: "wait",
    status: "Aguardando",
    label: "até surgir",
    remaining: CYCLE_DURATION - elapsed,
    phaseDuration: WAIT_DURATION,
    phaseElapsed: elapsed - ENTRY_DURATION - BATTLE_DURATION,
    nextSpawn: cycleStart + CYCLE_DURATION,
    eventTime: cycleStart + CYCLE_DURATION
  };
}

// O que o cronômetro mostra. "entry": conta até a entrada abrir. "battle": como no jogo, conta até a batalha começar,
// 10 minutos depois. Durante a batalha os dois mostram quanto falta para ela terminar.
function viewState(state, mode) {
  const toBattle = mode === "battle";
  return {
    remaining: toBattle && state.phase === "wait" ? state.remaining + ENTRY_DURATION : state.remaining,
    label: !toBattle || state.phase === "battle" ? state.label : "até a batalha começar",
    nextAt: state.nextSpawn + (toBattle ? ENTRY_DURATION : 0)
  };
}

const TIMER_STORE = "veldrass-boss-timer-v1";
let timerMode = "entry";

function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}

function getPriority(state) {
  if (state.phase === "entry") return 0;
  if (state.phase === "wait") return 1;
  return 2;
}

// Escolhe o boss em destaque: entrada aberta primeiro, depois o que surge antes.
// Usada pelo painel principal e pelo título da aba, para os dois mostrarem o mesmo boss.
function pickFeatured(states) {
  return [...states].sort((a, b) => {
    const phaseDifference = getPriority(a.state) - getPriority(b.state);
    return phaseDifference || a.state.remaining - b.state.remaining;
  })[0];
}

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

// Mantém os arquivos disponíveis offline após o primeiro carregamento.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      await navigator.serviceWorker.register("/sw.js");
    } catch (error) {
      console.error("Não foi possível ativar o modo offline:", error);
    }
  });
}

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

syncServerClock();

// Atualiza a tela sem consultar o servidor a cada segundo. O worker mantém o ritmo com a aba em segundo plano.
if ("Worker" in window) new Worker("/alerts-tick.js").onmessage = render;
else window.setInterval(render, 1000);

// Renova a referência a cada cinco minutos, enquanto a aba estiver visível.
window.setInterval(() => {
  if (!document.hidden) {
    syncServerClock();
  }
}, 5 * 60 * 1000);

// Enquanto não houver hora do servidor, tenta de novo a cada 30 s, sem esperar os cinco minutos.
window.setInterval(() => {
  if (!serverClock && !document.hidden) {
    syncServerClock();
  }
}, 30 * 1000);

// Ressincroniza ao retornar à aba, inclusive depois de suspensão do aparelho.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    syncServerClock();
  }
});

window.addEventListener("online", () => {
  syncServerClock();
});

function updateTabTitle(states) {
  // Mesmo critério do painel principal: com uma entrada aberta, ela vem primeiro.
  const { boss, state } = pickFeatured(states);

  document.title = alertTitle() || (state.phase === "entry"
    ? `Entrada aberta ${formatDuration(state.remaining)} · ${boss.name}`
    : `${formatDuration(viewState(state, timerMode).remaining)} Boss Watch · Veldrass`);
}

async function syncServerClock() {
  if (clockSyncRunning) return;

  clockSyncRunning = true;

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10000);

  try {
    const sentAt = performance.now();

    const response = await fetch("/api/time", {
      cache: "no-store",
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error("Falha ao consultar a hora do servidor.");
    }

    const data = await response.json();
    const receivedAt = performance.now();

    if (!Number.isFinite(data.timestamp)) {
      throw new Error("Horário recebido inválido.");
    }

    // O servidor carimbou a hora em algum ponto da viagem; assumir o meio dela
    // (metade do tempo de ida e volta) tira do relógio a latência da rede.
    const roundTrip = receivedAt - sentAt;

    // Resposta muito lenta é pouco confiável: se já há uma referência boa, mantém-na.
    if (serverClock && roundTrip > MAX_ROUND_TRIP) {
      return;
    }

    serverClock = {
      timestamp: data.timestamp + roundTrip / 2,
      receivedAt
    };
    syncFailed = false;

    render();
  } catch (error) {
    console.error("Falha na sincronização:", error);

    if (!serverClock) {
      // Sem servidor e sem referência anterior: usa o relógio do aparelho, com aviso visível.
      if (!syncFailed) {
        syncFailed = true;
        showToast("Sem conexão com o servidor. Usando o horário do aparelho.");
      }
      render();
    } else {
      showToast(
        "Sem conexão com o servidor. Mantendo a última referência de horário."
      );
    }
  } finally {
    window.clearTimeout(timeout);
    clockSyncRunning = false;
  }
}

function getServerNow() {
  if (!serverClock) return null;

  const elapsed = performance.now() - serverClock.receivedAt;

  return serverClock.timestamp + elapsed;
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

