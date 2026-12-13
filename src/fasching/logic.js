// Regeln der Fasching-Anmeldung. Reine Funktionen ohne Browser und ohne Datenbank: Der Server
// (api/_lib/fasching.js) führt sie aus, die Oberfläche rechnet damit Preise und Hinweise vor.
// Prüfen: node --test src/fasching/logic.test.js

export const TRAINS = [
  { id: "triftern", name: "Triftern", date: "2027-01-31", price: 25, band: "Blau", color: "#3b82f6" },
  { id: "schoenau", name: "Schönau", date: "2027-02-06", price: 30, band: "Gelb", color: "#eab308" },
  { id: "massing", name: "Massing", date: "2027-02-07", price: 25, band: "Rot", color: "#ef4444" },
  { id: "simbach", name: "Simbach", date: "2027-02-08", price: 25, band: "Grün", color: "#22c55e" },
  { id: "arnstorf", name: "Arnstorf", date: "2027-02-09", price: 25, band: "Orange", color: "#f97316" },
];
export const PRICE_ALL_SINGLE = TRAINS.reduce((sum, t) => sum + t.price, 0);
// Getränke sind bei jedem Zug dabei. All-Inclusive: alle fünf Züge zum Festpreis, nur vorab, weil das Band per Post kommt.
export const PRICE_ALL_IN = 100;
export const ALL_IN_DAYS_BEFORE = 14; // letzter Buchungstag, so viele Tage vor dem ersten Zug
const daysBeforeFirstTrain = (days) => new Date(Date.parse(`${TRAINS[0].date}T00:00:00Z`) - days * 86400000).toISOString().slice(0, 10);
export const ALL_IN_UNTIL = daysBeforeFirstTrain(ALL_IN_DAYS_BEFORE);
export const ON_SITE_EXTRA = 5; // Aufschlag für Nachzügler, die nach dem Anmeldeschluss zu den Helfern kommen
export const CLOSE_HOUR = 20; // online anmelden bis zum Vorabend um diese Uhrzeit
export const REFUND_DAYS_BEFORE = 14; // Geld zurück bis so viele Tage vor dem ersten Zug, für alle Züge. Danach nur noch tauschen oder weitergeben
export const REFUND_UNTIL = daysBeforeFirstTrain(REFUND_DAYS_BEFORE);
export const MAX_PEOPLE = 10; // pro Anmeldung auf einmal
export const CHANGE_DAYS_BEFORE = 2; // Tauschen, Weitergeben und Überweisen bis so viele Tage vorher

export const trainById = (id) => TRAINS.find((t) => t.id === id);

// All-Inclusive-Gäste bekommen ein einziges Band, das für alle fünf Züge gilt.
export const ALL_IN_BAND = { band: "Weiß", color: "#f8fafc" };
/** Welches Band diese Person an diesem Zug bekommt. */
export const bandFor = (trainId, person) => (person.allIn ? ALL_IN_BAND : trainById(trainId));


const dayNumber = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;
export const daysUntil = (trainId, today) => dayNumber(trainById(trainId).date) - dayNumber(today);
// Die Zeitregeln bekommen den Stand: today ist das Datum, late heißt nach CLOSE_HOUR Uhr.
export const canAdd = (trainId, { today }) => daysUntil(trainId, today) >= 0;
/** Online geht es nur bis zum Vorabend, danach tragen nur noch Helfer ein. */
export const onlineOpen = (trainId, { today, late }) => daysUntil(trainId, today) >= (late ? 2 : 1);
/** Preis, wenn man jetzt bucht. Er bleibt danach so, auch wenn erst später bezahlt wird. */
export const trainPrice = (trainId, now) => trainById(trainId).price + (onlineOpen(trainId, now) ? 0 : ON_SITE_EXTRA);
export const priceFor = (trainIds, allIn, now) => (allIn ? PRICE_ALL_IN : trainIds.reduce((sum, id) => sum + trainPrice(id, now), 0));
export const canChange = (trainId, today) => daysUntil(trainId, today) >= CHANGE_DAYS_BEFORE;

const entries = (person) => Object.entries(person.trains);

/** Was dieser Platz die Person kostet. covered: Wert, den beim Weitergeben schon jemand anderes bezahlt hat. */
const cost = (train) => Math.max(0, train.price - (train.covered || 0));

/** Gesamtpreis einer Person: eigene Plätze plus der Wert schon weitergegebener (given). */
function totalPrice(person, onlySettled = false) {
  if (person.allIn && (!onlySettled || person.allIn.state === "paid")) return PRICE_ALL_IN;
  // Bei einem noch nicht bezahlten Tausch zählt der neue Zug statt des alten (swapTo).
  const counted = entries(person).filter(([, t]) => (onlySettled ? t.state === "paid" : !t.swapTo));
  return person.given + counted.reduce((sum, [, t]) => sum + cost(t), 0);
}

export const personDue = (person) => Math.max(0, totalPrice(person) - person.paid);
export const bookingDue = (booking) => booking.persons.reduce((sum, p) => sum + personDue(p), 0);
export const fullName = (p) => `${p.firstName} ${p.lastName}`.trim();

/** Alles noch nicht Bezahlte: einzelne Züge und das All-Inclusive-Paket (trainId null). */
export const openItems = (booking) =>
  booking.persons.flatMap((person) => [
    ...entries(person).filter(([, t]) => t.state === "open").map(([trainId, t]) => ({ person, trainId, pay: t.pay })),
    ...(person.allIn?.state === "open" ? [{ person, trainId: null, pay: person.allIn.pay }] : []),
  ]);

/** Belegte Plätze. Gäste bekommen nur die Zahlen (taken), nicht die Anmeldungen der anderen. */
export function seatsTaken(state, trainId) {
  if (state.taken) return state.taken[trainId];
  return state.bookings.reduce((sum, b) => sum + b.persons.filter((p) => p.trains[trainId]).length, 0);
}
/** Freie Plätze. Ohne eingetragene Zahl (null) gibt es keine Grenze. */
export const seatsLeft = (state, trainId) => {
  const seats = state.seats[trainId] ?? null;
  return seats === null ? Infinity : Math.max(0, seats - seatsTaken(state, trainId));
};

/** Überweisen geht nur, wenn das Geld vor dem ersten offenen Zug noch ankommen kann. */
export function canTransfer(booking, today, no) {
  return openItems(booking).filter((i) => i.pay === no).every(({ trainId, person }) =>
    !trainId || person.trains[trainId].pack
      ? allInOpen(today)
      : [trainId, person.trains[trainId].swapFrom].filter(Boolean).every((id) => canChange(id, today))
  );
}

export const allInOpen = (today) => today <= ALL_IN_UNTIL;

/** Warum diese Person nicht (mehr) zu All-Inclusive wechseln kann, sonst null. */
export function allInBlocked(state, person) {
  if (person.allIn) return "All-Inclusive ist schon gewählt.";
  if (!allInOpen(state.today)) return `Das ging nur bis ${ALL_IN_DAYS_BEFORE} Tage vor dem ersten Zug, weil das Band per Post kommt.`;
  if (person.given || Object.values(person.trains).some((t) => t.covered)) return "Geht nicht mehr, weil ein Platz weitergegeben wurde.";
  for (const t of TRAINS) {
    if (!canAdd(t.id, state)) return `${t.name} ist schon vorbei.`;
    if (!person.trains[t.id] && seatsLeft(state, t.id) < 1) return `${t.name} ist ausgebucht.`;
  }
  return null;
}

export class RuleError extends Error {}
function fail(message) {
  throw new RuleError(message);
}

// --- Änderungen: bekommen den Stand, geben einen neuen zurück -----------------------------------

const copy = (state) => JSON.parse(JSON.stringify(state));
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

function log(booking, text, by = "Gast") {
  booking.log.push({ at: Date.now(), by, text });
}
function getBooking(state, token) {
  return state.bookings.find((b) => b.token === token) || fail("Diese Anmeldung gibt es nicht.");
}
function getPerson(booking, personId) {
  return booking.persons.find((p) => p.id === personId) || fail("Diese Person gibt es nicht.");
}
function cleanName(value) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, 80);
}
function cleanAddress(input) {
  const address = { street: cleanName(input?.street), zip: cleanName(input?.zip), city: cleanName(input?.city) };
  if (!address.street || !address.city || !/^\d{5}$/.test(address.zip)) fail("Für das Band brauchen wir Straße, Postleitzahl und Ort.");
  return address;
}
function reserve(state, trainId, byHelper = false) {
  if (!canAdd(trainId, state)) fail(`${trainById(trainId).name} ist schon vorbei.`);
  if (!byHelper && !onlineOpen(trainId, state)) fail(`Online ging ${trainById(trainId).name} nur bis zum Vorabend um ${CLOSE_HOUR} Uhr.`);
  if (seatsLeft(state, trainId) < 1) fail(`${trainById(trainId).name} ist leider ausgebucht.`);
  return { state: "open", price: trainPrice(trainId, state), band: null, covered: 0, pack: false };
}

/** Neue Anmeldung. people: [{ firstName, lastName, allIn, trains: [id, …] }] */
export function createBooking(prev, { email, people, accepted, address, newsletter }, by = "Gast") {
  const state = copy(prev);
  const mail = String(email || "").trim().toLowerCase();
  if (by === "Gast" && (mail.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail))) fail("Bitte eine gültige E-Mail-Adresse eintragen.");
  if (mail && state.bookings.some((b) => b.email === mail)) {
    fail("Mit dieser E-Mail gibt es schon eine Anmeldung. Lass dir oben bei „Schon angemeldet?“ den Link dazu schicken.");
  }
  if (!people.length) fail("Es fehlt mindestens eine Person.");
  if (people.length > MAX_PEOPLE) fail(`Bitte höchstens ${MAX_PEOPLE} Personen auf einmal anmelden.`);
  if (by === "Gast" && !accepted) fail("Bitte die Bedingungen bestätigen.");
  const booking = {
    token: randomId(),
    code: `FA-${String(state.nextCode).padStart(3, "0")}`,
    at: Date.now(),
    email: mail,
    newsletter: Boolean(newsletter),
    address: people.some((p) => p.allIn) ? cleanAddress(address) : null,
    persons: [],
    payments: [],
    log: [],
  };
  state.nextCode += 1;
  state.bookings.push(booking);
  for (const input of people) {
    const firstName = cleanName(input.firstName);
    const lastName = cleanName(input.lastName);
    if (!firstName || !lastName) fail("Bitte bei jeder Person Vor- und Nachnamen eintragen.");
    if (!input.allIn && !input.trains.length) fail(`Für ${firstName} ist noch kein Zug angehakt.`);
    const person = { id: randomId(), firstName, lastName, trains: {}, allIn: null, paid: 0, given: 0 };
    booking.persons.push(person);
    if (input.allIn) startAllIn(state, person);
    else for (const id of input.trains) person.trains[id] = reserve(state, id, by !== "Gast");
  }
  startPayment(booking);
  log(booking, "Angemeldet", by);
  return { state, booking };
}

/** Nimmt einen offenen Zug wieder heraus. War es ein Tausch, bleibt der alte Zug einfach bestehen. */
function dropOpen(person, trainId) {
  const { swapFrom } = person.trains[trainId];
  if (swapFrom && person.trains[swapFrom]) delete person.trains[swapFrom].swapTo;
  delete person.trains[trainId];
}

function startAllIn(state, person) {
  for (const [id, t] of entries(person)) if (t.swapFrom) dropOpen(person, id);
  const blocked = allInBlocked(state, person);
  if (blocked) fail(`All-Inclusive für ${fullName(person)} geht nicht: ${blocked}`);
  for (const { id } of TRAINS) if (!person.trains[id]) person.trains[id] = { ...reserve(state, id), pack: true };
  person.allIn = { state: "open", sent: null };
}

/** Wechsel von einzelnen Zügen zu All-Inclusive, Bezahltes wird angerechnet. */
export function upgradeToAllIn(prev, token, personId, address) {
  const state = copy(prev);
  const booking = getBooking(state, token);
  const person = getPerson(booking, personId);
  booking.address = cleanAddress(address);
  startAllIn(state, person);
  settleIfCovered(person);
  startPayment(booking);
  log(booking, `${fullName(person)}: All-Inclusive gewählt`);
  return { state, booking };
}

function dropAllIn(person) {
  person.allIn = null;
  for (const [id, t] of entries(person)) if (t.pack && t.state === "open") dropOpen(person, id);
}

export function cancelAllIn(prev, token, personId) {
  const state = copy(prev);
  const booking = getBooking(state, token);
  const person = getPerson(booking, personId);
  if (person.allIn?.state !== "open") fail("All-Inclusive ist schon bezahlt. Du kannst es weitergeben.");
  dropAllIn(person);
  log(booking, `${fullName(person)}: All-Inclusive entfernt (war nicht bezahlt)`);
  dropEmpty(state);
  return { state, booking };
}

export function addTrains(prev, token, additions) {
  const state = copy(prev);
  const booking = getBooking(state, token);
  for (const { personId, trainId } of additions) {
    const person = getPerson(booking, personId);
    if (person.trains[trainId]) continue;
    person.trains[trainId] = reserve(state, trainId);
    log(booking, `${fullName(person)}: ${trainById(trainId).name} dazugenommen`);
  }
  for (const person of booking.persons) settleIfCovered(person);
  startPayment(booking);
  return { state, booking };
}

export function removeOpenTrain(prev, token, personId, trainId) {
  const state = copy(prev);
  const booking = getBooking(state, token);
  const person = getPerson(booking, personId);
  if (person.trains[trainId]?.state !== "open") fail("Bezahlte Züge kannst du tauschen oder weitergeben.");
  if (person.allIn) fail("Der Zug gehört zu All-Inclusive. Entferne zuerst All-Inclusive.");
  dropOpen(person, trainId);
  log(booking, `${fullName(person)}: ${trainById(trainId).name} entfernt (war nicht bezahlt)`);
  dropEmpty(state);
  return { state, booking };
}

/** Ist nichts mehr zu zahlen (z. B. Guthaben aus einem Tausch), gilt sofort alles als bezahlt. */
function settleIfCovered(person) {
  if (personDue(person) === 0) settlePerson(person, () => true);
}

/** paid: Anteil dieser Zahlung. Ohne Angabe gilt, was die bezahlten Plätze zusammen kosten. */
function settlePerson(person, accept, paid) {
  for (const [, t] of entries(person)) {
    if (t.state === "open" && accept(t)) {
      t.state = "paid";
      if (t.swapFrom) {
        delete person.trains[t.swapFrom];
        delete t.swapFrom;
      }
    }
  }
  if (person.allIn?.state === "open" && accept(person.allIn)) {
    person.allIn = { state: "paid", sent: null };
  }
  person.paid = paid === undefined ? Math.max(person.paid, totalPrice(person, true)) : person.paid + paid;
}

// --- Zahlungen: jede hat eine eigene Nummer, damit man sie bei PayPal und auf dem Konto wiederfindet ---
// booking.payments: { no, state }, nach dem Abhaken auch { amount, at, by, undo }. Offene Plätze merken sich in pay,
// zu welcher Zahlung sie gehören.

const paymentCode = (booking, no) => (no === 1 ? booking.code : `${booking.code}-${no}`);

/** Noch nicht abgehakte Zahlungen mit Betrag und Plätzen. */
export function openPayments(booking) {
  const trial = copy(booking);
  return booking.payments
    .filter((p) => p.state === "open")
    .map((p) => {
      const before = trial.persons.map(personDue);
      for (const person of trial.persons) settlePerson(person, (t) => t.pay === p.no);
      const shares = trial.persons.map((person, i) => before[i] - personDue(person));
      return { ...p, code: paymentCode(booking, p.no), shares, amount: shares.reduce((a, b) => a + b, 0), items: openItems(booking).filter((i) => i.pay === p.no) };
    })
    .filter((p) => p.items.length);
}
export const waitingPayments = (state) => state.bookings.flatMap((booking) => openPayments(booking).map((payment) => ({ booking, payment })));

/** Fasst alles Neue zu einer Zahlung mit eigener Nummer zusammen. Angemeldet ist angemeldet, hier verfällt nichts. */
function startPayment(booking) {
  const fresh = booking.persons.flatMap((p) => [...Object.values(p.trains), p.allIn]).filter((t) => t?.state === "open" && !t.pay);
  if (!fresh.length) return;
  const no = booking.payments.length + 1;
  booking.payments.push({ no, state: "open" });
  for (const t of fresh) t.pay = no;
}

/** Der Haken bei „Bezahlt“. no: nur diese Zahlung, sonst alles, was bei der Anmeldung offen ist. */
export function confirmPayment(prev, token, { by, text, no }) {
  const state = copy(prev);
  const booking = getBooking(state, token);
  const numbers = openPayments(booking).map((p) => p.no).filter((n) => !no || n === no);
  if (!numbers.length) fail("Diese Zahlung ist schon abgehakt.");
  for (const n of numbers) {
    const payment = openPayments(booking).find((p) => p.no === n);
    const before = copy(booking.persons);
    booking.persons.forEach((person, i) => settlePerson(person, (t) => t.pay === n, payment.shares[i]));
    for (const p of booking.payments) delete p.undo; // zurücknehmen geht immer nur bei der letzten
    Object.assign(booking.payments[n - 1], { state: "paid", amount: payment.amount, at: Date.now(), by, undo: { before, after: copy(booking.persons) } });
    log(booking, `${payment.code}: ${payment.amount} € ${text || "angekommen"}`, by);
  }
  return { state, booking };
}

// Die Datenbank sortiert Schlüssel um, deshalb ohne Rücksicht auf die Reihenfolge vergleichen.
const sorted = (value) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
    : Array.isArray(value) ? value.map(sorted) : value;
const sameData = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const canUndo = (booking, payment) => Boolean(payment.undo) && sameData(payment.undo.after, booking.persons);

/** Haken wieder weg, falls man sich vertan hat. Nur solange danach nichts geändert wurde. */
export function undoPayment(prev, token, { by, no }) {
  const state = copy(prev);
  const booking = getBooking(state, token);
  const payment = booking.payments.find((p) => p.no === no);
  if (payment?.state !== "paid") fail("Diese Zahlung ist nicht abgehakt.");
  if (!canUndo(booking, payment)) fail("Das geht nicht mehr, weil danach schon etwas geändert wurde.");
  booking.persons = payment.undo.before;
  booking.payments[no - 1] = { no, state: "open" };
  log(booking, `${paymentCode(booking, no)}: doch nicht bezahlt, Haken zurückgenommen`, by);
  return { state, booking };
}

/** Alle Zahlungen einer Anmeldung für die Admin-Liste. */
export const allPayments = (booking) => {
  const open = openPayments(booking);
  return booking.payments
    .map((p) => (p.state === "paid" ? { ...p, code: paymentCode(booking, p.no), undoable: canUndo(booking, p) } : open.find((o) => o.no === p.no)))
    .filter(Boolean);
};

function changeablePaid(state, person, trainId) {
  const train = person.trains[trainId];
  const { name } = trainById(trainId);
  if (train?.state !== "paid") fail(`${name} ist nicht bezahlt.`);
  if (person.allIn) fail("All-Inclusive hat ein Band für alle fünf Züge und lässt sich nur ganz weitergeben.");
  if (train.swapTo) fail(`Der Tausch gegen ${trainById(train.swapTo).name} ist noch nicht bezahlt.`);
  if (train.band) fail(`Für ${name} ist das Band schon ausgegeben.`);
  if (!canChange(trainId, state.today)) fail(`Änderungen für ${name} gehen nur bis ${CHANGE_DAYS_BEFORE} Tage vorher.`);
  return train;
}

/** Tauschen. Ist der neue Zug teurer, bleibt der alte gültig, bis der Aufpreis bezahlt ist. */
export function swapTrain(prev, token, personId, fromId, toId) {
  const state = copy(prev);
  const booking = getBooking(state, token);
  const person = getPerson(booking, personId);
  const train = changeablePaid(state, person, fromId);
  if (person.trains[toId]) fail(`${trainById(toId).name} hast du schon.`);
  const fresh = { ...reserve(state, toId), covered: train.covered };
  const before = personDue(person);
  person.trains[toId] = { ...fresh, swapFrom: fromId };
  train.swapTo = toId;
  const extra = personDue(person) - before;
  if (extra <= 0) {
    person.trains[toId] = { ...train, price: fresh.price, swapTo: undefined };
    delete person.trains[fromId];
  }
  startPayment(booking);
  log(booking, `${fullName(person)}: ${trainById(fromId).name} gegen ${trainById(toId).name} ${extra > 0 ? `tauschen, ${extra} € Aufpreis offen` : "getauscht"}`);
  return { state, booking };
}

export function passOn(prev, token, personId, trainId, name) {
  const state = copy(prev);
  const booking = getBooking(state, token);
  const person = getPerson(booking, personId);
  const train = changeablePaid(state, person, trainId);
  const firstName = cleanName(name.firstName);
  const lastName = cleanName(name.lastName);
  if (!firstName || !lastName) fail("Bitte Vor- und Nachnamen eintragen.");
  const same = (p) => fullName(p).toLowerCase() === `${firstName} ${lastName}`.toLowerCase();
  if (same(person)) fail("Das ist derselbe Name.");
  let receiver = booking.persons.find(same);
  if (receiver?.trains[trainId]) fail(`${fullName(receiver)} ist bei ${trainById(trainId).name} schon dabei.`);
  if (!receiver) {
    receiver = { id: randomId(), firstName, lastName, trains: {}, allIn: null, paid: 0, given: 0 };
    booking.persons.push(receiver);
  }
  delete person.trains[trainId];
  person.given += cost(train); // zählt beim Preis weiter, sonst gäbe es den Platz doppelt
  receiver.trains[trainId] = { ...train, covered: train.price };
  log(booking, `${trainById(trainId).name}: von ${fullName(person)} an ${fullName(receiver)} weitergegeben`);
  return { state, booking };
}

/** All-Inclusive wechselt ganz auf einen anderen Namen, das Band gibt der Gast selbst weiter. */
export function passOnAllIn(prev, token, personId, name) {
  const state = copy(prev);
  const booking = getBooking(state, token);
  const person = getPerson(booking, personId);
  if (person.allIn?.state !== "paid") fail("All-Inclusive ist noch nicht bezahlt.");
  if (!canChange(TRAINS[0].id, state.today)) fail(`Weitergeben geht nur bis ${CHANGE_DAYS_BEFORE} Tage vor dem ersten Zug.`);
  const firstName = cleanName(name.firstName);
  const lastName = cleanName(name.lastName);
  if (!firstName || !lastName) fail("Bitte Vor- und Nachnamen eintragen.");
  const before = fullName(person);
  Object.assign(person, { firstName, lastName });
  log(booking, `All-Inclusive: von ${before} an ${fullName(person)} weitergegeben`);
  return { state, booking };
}

// Band erst, wenn wirklich alles bezahlt ist, auch ein Zug aus einer früheren Zahlung
const bandReady = (p) => p.allIn?.state === "paid" && !p.allIn.sent && personDue(p) === 0;
export const bandsToSend = (state) =>
  state.bookings.flatMap((booking) => booking.persons.filter(bandReady).map((person) => ({ booking, person })));

/** Alle Bänder einer Anmeldung gehen in einen Umschlag. */
export function markSent(prev, token, by) {
  const state = copy(prev);
  const booking = getBooking(state, token);
  for (const person of booking.persons) {
    if (!bandReady(person)) continue;
    person.allIn.sent = { at: Date.now(), by };
    log(booking, `${fullName(person)}: Band verschickt`, by);
  }
  return { state, booking };
}

/** Hakt am Zugtag ab. Einzelne Züge: Band ausgegeben. All-Inclusive: Band gesehen. */
export function setBand(prev, token, personId, trainId, given, by) {
  const state = copy(prev);
  const booking = getBooking(state, token);
  const person = getPerson(booking, personId);
  const train = person.trains[trainId] || fail("Diese Person ist hier nicht dabei.");
  if (given && train.state !== "paid") fail("Noch nicht bezahlt, deshalb kein Band.");
  if (given && train.band) fail(`Das hat schon ${train.band.by} abgehakt.`);
  if (given && train.swapTo) dropOpen(person, train.swapTo); // fährt doch mit, Tausch hinfällig
  train.band = given ? { at: Date.now(), by } : null;
  if (given && person.allIn && !person.allIn.sent) person.allIn.sent = { at: Date.now(), by }; // nicht verschickt, also vor Ort bekommen
  log(booking, `${fullName(person)}: ${trainById(trainId).name} ${given ? "abgehakt" : "Haken zurückgenommen"}`, by);
  return { state, booking };
}

function dropEmpty(state) {
  // Wer bezahlt und alles weitergegeben hat, bleibt stehen, damit sein Geld nachvollziehbar ist.
  for (const b of state.bookings) b.persons = b.persons.filter((p) => entries(p).length || p.paid > 0);
  state.bookings = state.bookings.filter((b) => b.persons.length);
}

// --- Nur für Admins ------------------------------------------------------------------------------

/** Plätze je Zug, leer (null) heißt keine Grenze. */
export function setSeats(prev, seats) {
  const state = copy(prev);
  for (const { id, name } of TRAINS) {
    const value = seats[id] === "" || seats[id] == null ? null : Number(seats[id]);
    if (value !== null && !(Number.isInteger(value) && value >= 0 && value <= 5000)) fail(`Bei ${name} bitte eine ganze Zahl eintragen.`);
    state.seats[id] = value;
  }
  return { state };
}

/** Nimmt eine ganze Anmeldung heraus. Die Nummer wird nicht neu vergeben. */
export function removeBooking(prev, token) {
  const state = copy(prev);
  const booking = getBooking(state, token);
  state.bookings = state.bookings.filter((b) => b.token !== token);
  return { state, booking };
}

/** Nimmt alles Unbezahlte heraus, Bezahltes bleibt. affected: wer eine Mail bekommen muss. */
export function removeUnpaid(prev, by) {
  const state = copy(prev);
  const affected = [];
  for (const booking of state.bookings) {
    if (!openItems(booking).length) continue;
    affected.push({ booking, firstName: booking.persons[0].firstName });
    for (const person of booking.persons) {
      if (person.allIn?.state === "open") dropAllIn(person);
      for (const [id, t] of entries(person)) if (t.state === "open") dropOpen(person, id);
    }
    log(booking, "Unbezahltes entfernt", by);
  }
  dropEmpty(state);
  return { state, affected };
}

// --- Stand, Uhrzeit und was wer sehen darf -------------------------------------------------------

export const createEmpty = () => ({ nextCode: 1, seats: Object.fromEntries(TRAINS.map((t) => [t.id, null])), bookings: [] });

/** Datum in Deutschland und ob der Anmeldeschluss heute schon vorbei ist. */
export function clock(date = new Date()) {
  const [today, time] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" }).format(date).split(" ");
  return { today, late: Number(time.slice(0, 2)) >= CLOSE_HOUR };
}

const HELPER_ONLY = ["log", "by", "undo", "linkSentAt", "mailFailed"];
/** Was ein Gast bekommt: die eigene Anmeldung und von den anderen nur, wie viele Plätze weg sind. */
export function guestView(state, token) {
  const own = token ? state.bookings.filter((b) => b.token === token) : [];
  return {
    today: state.today,
    late: state.late,
    seats: state.seats,
    taken: Object.fromEntries(TRAINS.map((t) => [t.id, seatsTaken(state, t.id)])),
    bookings: JSON.parse(JSON.stringify(own, (key, value) => (HELPER_ONLY.includes(key) ? undefined : value))),
  };
}

/** Zahlen für die Veranstaltungsliste im Admin-Bereich. */
export const summary = (state) => ({
  persons: state.bookings.reduce((sum, b) => sum + b.persons.filter((p) => entries(p).length).length, 0),
  waiting: waitingPayments(state).length,
});

// Nur diese Namen nimmt der Server an. createBooking ruft er selbst auf, weil es kein token hat.
export const GUEST_ACTIONS = { addTrains, removeOpenTrain, upgradeToAllIn, cancelAllIn, swapTrain, passOn, passOnAllIn };
export const ADMIN_ACTIONS = { confirmPayment, undoPayment, markSent, setBand, setSeats, removeBooking, removeUnpaid };
