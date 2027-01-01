"use strict";

// O que o Boss Watch compartilha: o texto para o Discord e o arquivo de calendário (.ics).
// Não toca na tela (coberto por share.test.mjs). Os eventos vêm de watch/agenda-core.js, e a duração da entrada,
// do boss-core.js, ainda script comum.

const SHARE_URL = "https://veldrass-tools.vercel.app/watch/";
const ICS_NAME = "bosses-veldrass.ics";
const ICS_REMINDER_MINUTES = 5;

const bossShortName = (boss) => boss.name.split(/[ ,]/)[0];

// O Discord mostra <t:segundos:t> como hora e <t:segundos:R> como "em 2 horas", no fuso e no idioma de quem lê.
const discordTime = (ms, style) => `<t:${Math.floor(ms / 1000)}:${style}>`;

// Um horário, para colar sozinho. O texto fala sempre da entrada, mesmo com o cronômetro na batalha.
function discordBoss({ boss, opensAt }, nowMs) {
  const who = `**${boss.name}** (nível ${boss.level}, ${boss.location})`;
  return opensAt > nowMs
    ? `${who}: entrada abre ${discordTime(opensAt, "t")} (${discordTime(opensAt, "R")}) e fica aberta 10 min`
    : `${who}: entrada aberta desde ${discordTime(opensAt, "t")}, fecha ${discordTime(opensAt + ENTRY_DURATION, "R")}`;
}

// A agenda inteira. Sem "Hoje" e "Amanhã": o dia muda conforme o fuso de quem lê.
function discordAgenda(events) {
  return [
    "**Bosses de Veldrass nas próximas 24 h** (hora em que a entrada abre)",
    ...events.map(({ boss, opensAt }) =>
      `${discordTime(opensAt, "t")} (${discordTime(opensAt, "R")}) **${bossShortName(boss)}**, nível ${boss.level}`)
  ].join("\n");
}

// ---------- .ics (RFC 5545) ----------

// 20261231T211000Z: o calendário converte o UTC para o fuso do aparelho.
const icsStamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");

// Vírgula, ponto e vírgula, barra invertida e quebra de linha têm significado no formato.
const icsText = (text) => text.replace(/[\\;,]/g, "\\$&").replace(/\n/g, "\\n");

// Linha de no máximo 75 bytes; a continuação começa com um espaço. Não corta um acento no meio.
function icsFold(line) {
  const encoder = new TextEncoder();
  let folded = "";
  let used = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (used + size > 75) {
      folded += "\r\n ";
      used = 1;
    }
    folded += char;
    used += size;
  }
  return folded;
}

// Um evento por abertura de entrada, de 10 min, com lembrete. O UID só depende do boss e do horário,
// para o calendário reconhecer o mesmo evento numa segunda importação.
function agendaIcs(events, nowMs) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Veldrass Tools//Boss Watch//PT-BR", "CALSCALE:GREGORIAN"];
  for (const { boss, opensAt } of events) {
    const title = `${boss.name} (nível ${boss.level})`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${boss.id}-${icsStamp(opensAt)}@veldrass-tools.vercel.app`,
      `DTSTAMP:${icsStamp(nowMs)}`,
      `DTSTART:${icsStamp(opensAt)}`,
      `DTEND:${icsStamp(opensAt + ENTRY_DURATION)}`,
      `SUMMARY:${icsText(title)}`,
      `DESCRIPTION:${icsText(`A entrada abre no início do evento e fica aberta por 10 minutos. Local: ${boss.location}.\n${SHARE_URL}`)}`,
      "TRANSP:TRANSPARENT", // não marca a pessoa como ocupada
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `TRIGGER:-PT${ICS_REMINDER_MINUTES}M`,
      `DESCRIPTION:${icsText(title)}`,
      "END:VALARM",
      "END:VEVENT"
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(icsFold).join("\r\n") + "\r\n";
}

export { bossShortName, discordBoss, discordAgenda, agendaIcs, ICS_NAME };
export { icsText, icsFold }; // só para o teste
