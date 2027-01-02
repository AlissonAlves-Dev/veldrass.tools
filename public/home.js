"use strict";

// Painel do próximo boss na página inicial. O ciclo, a escolha do destaque e o relógio vêm de boss-core.js.

import { bosses } from "./bosses.js";
import { getServerNow, syncFailed, storedTimerMode, getBossState, pickFeatured, viewState, formatDuration, clockHandlers, syncServerClock, keepClockSynced } from "./boss-core.js";

(() => {
  const painel = document.getElementById("agora");
  if (!painel) return;

  const elemento = (id) => document.getElementById("agora-" + id);
  // Só troca o texto que mudou: o resto da tela fica parado entre um segundo e outro.
  const escrever = (id, texto) => {
    const alvo = elemento(id);
    if (alvo.textContent !== texto) alvo.textContent = texto;
  };
  const horaCurta = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false });
  const primeiroNome = (boss) => boss.name.split(/[ ,]/)[0];

  function mostrar() {
    const servidor = getServerNow();
    // Enquanto a primeira sincronização não responde, não mostra nada calculado pelo aparelho.
    if (servidor === null && !syncFailed) return;
    const agora = servidor === null ? Date.now() : servidor;

    // Lida a cada vez: quem troca a opção no Boss Watch e volta já vê a contagem nova.
    const modo = storedTimerMode();
    const estados = bosses.map((boss) => ({ boss, state: getBossState(boss, agora) }));
    const { boss, state } = pickFeatured(estados);
    const vista = viewState(state, modo);
    const entradaAberta = state.phase === "entry";

    painel.dataset.phase = state.phase;
    escrever("estado", entradaAberta ? "Entrada aberta agora" : "Próximo boss");
    escrever("nome", boss.name);
    escrever("meta", `Nível ${boss.level}, ${boss.location}`);
    escrever("conta", formatDuration(vista.remaining));
    const legenda = entradaAberta && modo === "entry" ? "até a entrada fechar" : vista.label;
    const quando = entradaAberta ? agora + state.remaining : vista.nextAt;
    escrever("legenda", `${legenda}, às ${horaCurta.format(quando)}`);
    elemento("barra").style.width = `${(state.phaseElapsed / state.phaseDuration) * 100}%`;

    const emBatalha = estados.find((item) => item.state.phase === "battle");
    elemento("batalha").hidden = !emBatalha;
    if (emBatalha) escrever("batalha", `${emBatalha.boss.name} está em batalha, termina em ${formatDuration(emBatalha.state.remaining).slice(3)}`);

    const seguintes = estados
      .filter((item) => item.boss !== boss)
      .map((item) => ({ boss: item.boss, em: viewState(item.state, modo).nextAt }))
      .sort((a, b) => a.em - b.em)
      .slice(0, 2);
    escrever("depois", "Depois: " + seguintes.map((item) => `${primeiroNome(item.boss)} às ${horaCurta.format(item.em)}`).join(" e "));

    const aviso = elemento("aviso");
    // O aviso aparece já com o texto: o leitor de tela só fica sabendo pelo anunciador.
    if (servidor === null && aviso.hidden) anunciar(aviso.textContent);
    aviso.hidden = servidor !== null;
  }

  clockHandlers.update = mostrar;
  syncServerClock();
  keepClockSynced();
  window.setInterval(mostrar, 1000);
})();
