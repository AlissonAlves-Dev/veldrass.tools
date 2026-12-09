"use strict";
// Alertas do Boss Watch. Valem enquanto a página está aberta; não há envio com o site fechado.
// Carregado depois de bosses.js e antes de app.js, que chama checkAlerts() a cada atualização.

const ALERT_LEADS = [30, 15, 10, 5, 1, 0]; // minutos antes de a entrada abrir; 0 = quando abrir
const ALERT_ENTRY_MS = 10 * 60000;         // duração da entrada: até quando o aviso "abriu" ainda serve
const ALERT_CYCLE_MS = 490 * 60000;

// Avisos que vencem agora e ainda não saíram: no máximo um por boss.
// `fired` guarda "boss:horário:antecedência" com o horário da abertura.
function dueAlerts(prefs, states, nowMs, fired) {
  if (!prefs.on) return [];
  const out = [];
  states.forEach(({ boss, state }) => {
    if (!prefs.bosses.includes(boss.id)) return;
    const openings = [state.nextSpawn - ALERT_CYCLE_MS, state.nextSpawn];
    openings.forEach((opensAt) => {
      const due = prefs.leads.filter((lead) =>
        nowMs >= opensAt - lead * 60000 && nowMs < opensAt + (lead === 0 ? ALERT_ENTRY_MS : 0));
      const keys = due.map((lead) => boss.id + ":" + opensAt + ":" + lead);
      if (keys.some((key) => !fired.has(key))) out.push({ boss, opensAt, keys });
    });
  });
  return out;
}

function alertText({ boss, opensAt }, nowMs) {
  const minutes = Math.ceil((opensAt - nowMs) / 60000);
  return minutes > 0
    ? `${boss.name} abre a entrada em ${minutes} min (${boss.location}).`
    : `${boss.name} está com a entrada aberta (${boss.location}).`;
}

// ---------- tela ----------
const ALERT_STORE = "veldrass-boss-alerts-v1";
const ALERT_FIRED = "veldrass-boss-alerts-fired-v1";
let alertPrefs = { on: false, sound: true, bosses: [], leads: [5, 0] };
let alertAudio = null;
let pendingAlerts = []; // textos mostrados até o usuário dispensar

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sem armazenamento: vale até fechar */ }
}

const firedNow = new Set();
function checkAlerts(states, nowMs) {
  const fired = new Set([...(readJson(ALERT_FIRED) || []), ...firedNow]); // outra aba pode já ter avisado
  const due = dueAlerts(alertPrefs, states, nowMs, fired);
  if (!due.length) return;
  due.forEach((item) => item.keys.forEach((key) => { fired.add(key); firedNow.add(key); }));
  writeJson(ALERT_FIRED, [...fired].slice(-200));
  deliverAlerts(due.map((item) => ({ id: item.boss.id, text: alertText(item, nowMs) })));
}

function deliverAlerts(items) {
  pendingAlerts = [...pendingAlerts, ...items.map((item) => item.text)].slice(-5);
  renderAlertBanner();
  if (alertPrefs.sound) beep();
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  items.forEach(notify);
}

async function notify({ id, text }) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const options = { body: text, icon: "/icons/portal-192.png", tag: "boss-" + id, renotify: true, data: { url: "/watch/" } };
  try {
    // No Android só o service worker pode mostrar notificação.
    const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (registration) await registration.showNotification("Boss Watch", options);
    else new Notification("Boss Watch", options);
  } catch (error) {
    console.error("Não foi possível mostrar a notificação:", error);
  }
}

// O navegador só libera som depois de um clique na página.
function unlockAudio() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  alertAudio = alertAudio || new Context();
  if (alertAudio.state === "suspended") alertAudio.resume();
}
function beep() {
  if (!alertAudio || alertAudio.state !== "running") return;
  [0, 0.25, 0.5].forEach((delay) => {
    const tone = alertAudio.createOscillator(), volume = alertAudio.createGain(), at = alertAudio.currentTime + delay;
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0.2, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
    tone.connect(volume).connect(alertAudio.destination);
    tone.start(at);
    tone.stop(at + 0.2);
  });
}

function renderAlertBanner() {
  const banner = document.querySelector("#alert-banner");
  banner.hidden = !pendingAlerts.length;
  banner.querySelector("ul").innerHTML = "";
  pendingAlerts.forEach((text) => {
    const line = document.createElement("li");
    line.textContent = text;
    banner.querySelector("ul").appendChild(line);
  });
}

// Usado pelo título da aba: pisca enquanto houver alerta não dispensado.
function alertTitle() {
  return pendingAlerts.length && Math.floor(Date.now() / 1000) % 2 === 0 ? "🔔 BOSS! · Veldrass" : null;
}

function renderAlertStatus() {
  const status = document.querySelector("#alert-status");
  const summary = document.querySelector("#alert-summary");
  summary.textContent = !alertPrefs.on ? "desligados"
    : !alertPrefs.bosses.length || !alertPrefs.leads.length ? "marque 🔔 nos cards dos bosses e o momento do aviso"
    : `ligados para ${alertPrefs.bosses.length} boss(es)`;
  if (!("Notification" in window)) {
    status.textContent = "Este navegador não mostra notificações. No iPhone, adicione o site à tela de início e abra por lá. O aviso na tela continua funcionando.";
  } else if (Notification.permission === "denied") {
    status.textContent = "As notificações estão bloqueadas para este site. Libere nas permissões do navegador. O aviso na tela continua funcionando.";
  } else if (Notification.permission === "granted") {
    status.textContent = "Notificações liberadas.";
  } else {
    status.textContent = "Ao ligar os alertas, o navegador vai pedir permissão para notificar.";
  }
}

async function askPermission() {
  if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission();
  renderAlertStatus();
}

function setupAlerts() {
  const saved = readJson(ALERT_STORE);
  if (saved && typeof saved === "object") {
    alertPrefs = {
      on: saved.on === true,
      sound: saved.sound !== false,
      bosses: bosses.map((boss) => boss.id).filter((id) => Array.isArray(saved.bosses) && saved.bosses.includes(id)),
      leads: ALERT_LEADS.filter((lead) => Array.isArray(saved.leads) && saved.leads.includes(lead))
    };
  }
  const save = () => { writeJson(ALERT_STORE, alertPrefs); renderAlertStatus(); };
  const check = (parent, label, checked, onChange) => {
    const wrap = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = checked;
    input.addEventListener("change", () => { onChange(input.checked); save(); });
    wrap.append(input, document.createTextNode(label));
    document.querySelector(parent).appendChild(wrap);
    return input;
  };
  const toggle = (list, value, on) => (on ? [...list, value] : list.filter((item) => item !== value));

  const turnOn = () => { unlockAudio(); askPermission(); };
  const main = check("#alert-switches", "Ligar alertas", alertPrefs.on, (on) => { alertPrefs.on = on; if (on) turnOn(); });
  check("#alert-switches", "Tocar som", alertPrefs.sound, (on) => { alertPrefs.sound = on; if (on) unlockAudio(); });
  // A escolha dos bosses fica no card de cada um. Marcar um já liga os alertas.
  bosses.forEach((boss) => {
    const input = check("#boss-" + boss.id, "🔔 Avisar", alertPrefs.bosses.includes(boss.id), (on) => {
      alertPrefs.bosses = toggle(alertPrefs.bosses, boss.id, on);
      if (on && !alertPrefs.on) { alertPrefs.on = true; main.checked = true; turnOn(); }
    });
    input.parentElement.className = "boss-alert";
    input.setAttribute("aria-label", "Avisar sobre " + boss.name);
  });
  ALERT_LEADS.forEach((lead) => check("#alert-leads", lead ? `${lead} min antes` : "Quando a entrada abrir", alertPrefs.leads.includes(lead),
    (on) => { alertPrefs.leads = toggle(alertPrefs.leads, lead, on); }));

  document.querySelector("#alert-test").addEventListener("click", async () => {
    unlockAudio();
    await askPermission();
    deliverAlerts([{ id: "teste", text: "Este é um teste de alerta do Boss Watch." }]);
  });
  document.querySelector("#alert-dismiss").addEventListener("click", () => { pendingAlerts = []; renderAlertBanner(); });
  // Depois de recarregar, o primeiro clique em qualquer lugar libera o som.
  document.addEventListener("pointerdown", () => { if (alertPrefs.on && alertPrefs.sound) unlockAudio(); });
  renderAlertStatus();
}
