// Wird auch von den API-Funktionen importiert: keine Browser- oder Node-Abhängigkeiten einbauen.
// "Keine Startzeit angegeben" wird als 00:00 Uhr (Europe/Berlin) gespeichert.
const clock = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function hasStartTime(date) {
  return Boolean(date) && clock.format(new Date(date)) !== "00:00";
}

// ", 19:00 Uhr" bzw. leer, wenn nur das Datum bekannt ist.
export function timeSuffix(date) {
  return hasStartTime(date) ? `, ${clock.format(new Date(date))} Uhr` : "";
}

// Bis wann gilt die Veranstaltung als "noch nicht begonnen"? Ohne Uhrzeit bis zum Ende des Tages.
export function eventStartCutoff(date) {
  const start = new Date(date);
  return hasStartTime(start) ? start : new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
}
