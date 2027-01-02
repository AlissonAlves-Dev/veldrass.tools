"use strict";

// Ciclo dos world bosses, escolha do boss em destaque e relógio sincronizado com o servidor.
// Não toca na tela: quem usa preenche clockHandlers. Importado pela home e pelo Boss Watch.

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

// Opção "até a entrada abrir" ou "até a batalha começar", escolhida no Boss Watch e usada também na home.
const TIMER_STORE = "veldrass-boss-timer-v1";
function storedTimerMode() {
  try { return localStorage.getItem(TIMER_STORE) === "battle" ? "battle" : "entry"; } catch { return "entry"; } // sem armazenamento
}

// O que fazer quando há o que redesenhar e quando a consulta do horário falha.
const clockHandlers = {
  update() {},
  offline(hasReference) {}
};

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

    clockHandlers.update();
  } catch (error) {
    console.error("Falha na sincronização:", error);

    if (!serverClock) {
      // Sem servidor e sem referência anterior: usa o relógio do aparelho, com aviso visível.
      if (!syncFailed) {
        syncFailed = true;
        clockHandlers.offline(false);
      }
      clockHandlers.update();
    } else {
      clockHandlers.offline(true);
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

// Mantém a referência em dia. Cada página chama uma vez.
function keepClockSynced() {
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
}

export { getServerNow, syncFailed, storedTimerMode, getBossState, pickFeatured, viewState, formatDuration, clockHandlers, syncServerClock, keepClockSynced, getPriority, MINUTE, ENTRY_DURATION, CYCLE_DURATION, TIMER_STORE };
