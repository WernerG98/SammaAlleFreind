import test from "node:test";
import assert from "node:assert/strict";
import * as L from "./logic.js";

const SEATS = { triftern: 50, schoenau: 50, massing: 10, simbach: 50, arnstorf: 9 }; // erfunden, nur zum Prüfen
const empty = (today = "2027-01-10") => ({ ...L.createEmpty(), seats: { ...SEATS }, today, late: false });
const setToday = (state, value) => {
  const [today, late] = value.split(" ");
  return { state: { ...state, today, late: late === "spät" } };
};
const book = (state, trains, firstName = "Anna", email = `${firstName}@x.de`) =>
  L.createBooking(state, { adult: true, email, people: [{ firstName, lastName: "M", trains }] });
const pay = (state, token) => L.confirmPayment(state, token, { by: "PayPal", text: "bezahlt" });
const ALL = L.TRAINS.map((t) => t.id);

const ADDRESS = { street: "Musterweg 1", zip: "12345", city: "Musterstadt" };
const bookAllIn = (state, firstName = "Anna") =>
  L.createBooking(state, { adult: true, email: `${firstName}@x.de`, address: ADDRESS, people: [{ firstName, lastName: "M", trains: [], allIn: true }] });

function createSeed() {
  let state = empty();
  const all = L.TRAINS.map((t) => t.id);
  const add = (email, people, method, paid) => {
    const result = L.createBooking(state, {
      email,
      adult: true,
      address: { street: "Musterweg 1", zip: "12345", city: "Musterstadt" },
      people: people.map(([firstName, lastName, trains]) => ({ firstName, lastName, trains, allIn: trains === all })),
    });
    state = result.state;
    const { token } = result.booking;
    state = L.choosePayment(state, token, method).state;
    if (paid) state = L.confirmPayment(state, token, { by: "Helfer 1", no: 1 }).state;
    return result.booking;
  };
  add("anna@example.com", [["Anna", "Muster", ["triftern", "massing"]]], "PayPal", true);
  add("bene@example.com", [["Bene", "Beispiel", all], ["Carla", "Beispiel", all]], "PayPal", true);
  add("dominik@example.com", [["Dominik", "Probst", ["triftern", "simbach"]]], "Überweisung", false);
  const eva = add("eva@example.com", [["Eva", "Testinger", ["triftern", "schoenau", "massing"]]], "Überweisung", true);
  add("franz@example.com", [["Franz", "Vorlage", ["massing", "arnstorf"]], ["Gitti", "Vorlage", ["massing", "arnstorf"]]], "PayPal", true);
  add("hans@example.com", [["Hans", "Platzhalter", ["triftern"]]], "PayPal", false);
  add("ines@example.com", [["Ines", "Demo", ["massing", "arnstorf"]], ["Jakob", "Demo", ["simbach", "arnstorf"]]], "Überweisung", true);
  // Eva nimmt später noch Simbach dazu, das ist ihre zweite Zahlung
  state = L.addTrains(state, eva.token, [{ personId: eva.persons[0].id, trainId: "simbach" }]).state;
  return L.choosePayment(state, eva.token, "PayPal").state;
}

test("Preise: Schönau 30 €, alle anderen 25 €, All-Inclusive 100 €", () => {
  assert.deepEqual(L.TRAINS.map((t) => t.price), [25, 30, 25, 25, 25]);
  assert.equal(L.PRICE_ALL_SINGLE, 130);
  assert.equal(L.ALL_IN_UNTIL, "2027-01-17");
  assert.equal(L.priceFor(["triftern", "schoenau"], false, empty()), 55);
  assert.equal(L.priceFor(ALL, true, empty()), 100);
});

test("Dazubuchen kostet nur die Differenz, Bezahltes bleibt bezahlt", () => {
  let { state, booking } = book(empty(), ["triftern", "massing"]);
  assert.equal(L.bookingDue(booking), 50);
  ({ state, booking } = pay(state, booking.token));
  const personId = booking.persons[0].id;
  ({ state, booking } = L.addTrains(state, booking.token, [{ personId, trainId: "simbach" }]));
  assert.equal(L.bookingDue(booking), 25);
  assert.equal(booking.persons[0].trains.triftern.state, "paid");
  // Abbruch: nur der neue Zug verfällt
  const later = L.expireHolds(state, Date.now() + 31 * 60000);
  assert.deepEqual(Object.keys(later.bookings[0].persons[0].trains), ["triftern", "massing"]);
  ({ state, booking } = L.addTrains(later, booking.token, ["schoenau", "simbach", "arnstorf"].map((trainId) => ({ personId, trainId }))));
  assert.equal(L.bookingDue(booking), 80);
});

test("All-Inclusive: alle fünf Züge, nach der Zahlung alle bezahlt", () => {
  let { state, booking } = bookAllIn(empty());
  assert.equal(L.bookingDue(booking), 100);
  assert.equal(Object.keys(booking.persons[0].trains).length, 5);
  assert.ok(Object.values(booking.persons[0].trains).every((t) => t.state === "open"));
  ({ state, booking } = pay(state, booking.token));
  assert.equal(L.bookingDue(booking), 0);
  assert.ok(Object.values(booking.persons[0].trains).every((t) => t.state === "paid"));
});

test("Wechsel zu All-Inclusive rechnet Bezahltes an, Abbruch stellt den alten Stand her", () => {
  let { state, booking } = book(empty(), ["triftern", "massing"]);
  ({ state, booking } = pay(state, booking.token));
  const personId = booking.persons[0].id;
  ({ state, booking } = L.upgradeToAllIn(state, booking.token, personId, ADDRESS));
  assert.equal(L.bookingDue(booking), 50);
  assert.throws(() => L.passOn(state, booking.token, personId, "massing", { firstName: "Max", lastName: "N", adult: true }), /All-Inclusive/);
  for (const back of [L.expireHolds(state, Date.now() + 31 * 60000), L.cancelAllIn(state, booking.token, personId).state]) {
    const person = back.bookings[0].persons[0];
    assert.equal(person.allIn, null);
    assert.deepEqual(Object.keys(person.trains), ["triftern", "massing"]);
    assert.equal(L.bookingDue(back.bookings[0]), 0);
  }
  ({ booking } = pay(state, booking.token));
  assert.equal(booking.persons[0].paid, 100);
});

test("Schon 100 € oder mehr bezahlt: Wechsel zu All-Inclusive ist sofort fertig, nichts zurück", () => {
  let { state, booking } = book(empty(), ALL);
  ({ state, booking } = pay(state, booking.token));
  ({ booking } = L.upgradeToAllIn(state, booking.token, booking.persons[0].id, ADDRESS));
  assert.equal(L.bookingDue(booking), 0);
  assert.equal(booking.persons[0].allIn.state, "paid");
  assert.equal(booking.persons[0].paid, 130);
});

test("Überweisung für All-Inclusive nur bis zum Stichtag", () => {
  const { booking } = bookAllIn(empty());
  assert.equal(L.canTransfer(booking, "2027-01-17"), true);
  assert.equal(L.canTransfer(booking, "2027-01-18"), false);
});

test("Tausch in den teureren Zug kostet die Differenz, bis dahin gilt der alte", () => {
  let { state, booking } = book(empty(), ["triftern"]);
  const { token } = booking;
  ({ state } = pay(state, token));
  const personId = state.bookings[0].persons[0].id;
  ({ state, booking } = L.swapTrain(state, token, personId, "triftern", "schoenau"));
  assert.equal(L.bookingDue(booking), 5);
  assert.equal(booking.persons[0].trains.triftern.state, "paid");
  assert.throws(() => L.passOn(state, token, personId, "triftern", { firstName: "Max", lastName: "N", adult: true }), /Tausch/);
  const undone = [L.expireHolds(state, Date.now() + 31 * 60000), L.removeOpenTrain(state, token, personId, "schoenau").state, L.setBand(state, token, personId, "triftern", true, "Sepp").state];
  for (const back of undone) {
    assert.deepEqual(Object.keys(back.bookings[0].persons[0].trains), ["triftern"]);
    assert.equal(back.bookings[0].persons[0].trains.triftern.swapTo, undefined);
    assert.equal(L.bookingDue(back.bookings[0]), 0);
  }
  ({ state, booking } = pay(state, token));
  assert.deepEqual(Object.keys(booking.persons[0].trains), ["schoenau"]);
  assert.equal(booking.persons[0].paid, 30);
  // zurück in den billigeren: sofort, nichts zurück, die 5 € zählen beim nächsten Zug
  ({ state, booking } = L.swapTrain(state, token, personId, "schoenau", "massing"));
  assert.deepEqual(Object.keys(booking.persons[0].trains), ["massing"]);
  assert.equal(L.bookingDue(booking), 0);
  ({ booking } = L.addTrains(state, token, [{ personId, trainId: "simbach" }]));
  assert.equal(L.bookingDue(booking), 20);
});

test("Geschenkter Zug: auch hier kostet Schönau die Differenz", () => {
  let { state, booking } = book(empty(), ["triftern"]);
  const { token } = booking;
  ({ state } = pay(state, token));
  ({ state, booking } = L.passOn(state, token, state.bookings[0].persons[0].id, "triftern", { firstName: "Max", lastName: "N", adult: true }));
  const max = booking.persons.find((p) => p.firstName === "Max");
  assert.equal(L.bookingDue(booking), 0);
  assert.equal(L.bookingDue(L.swapTrain(state, token, max.id, "triftern", "schoenau").booking), 5);
  assert.equal(L.bookingDue(L.swapTrain(state, token, max.id, "triftern", "massing").booking), 0);
});

test("Online geht es bis zum Vorabend um 20 Uhr, danach nur über Helfer und 5 € teurer", () => {
  const before = empty("2027-01-30");
  const after = setToday(before, "2027-01-30 spät").state;
  const helper = (state, trains) => L.createBooking(state, { adult: true, email: "", people: [{ firstName: "Spät", lastName: "M", trains }] }, "Helfer 1").booking;
  assert.equal(L.bookingDue(book(before, ["triftern"]).booking), 25);
  for (const state of [after, empty("2027-01-31")]) {
    assert.throws(() => book(state, ["triftern"]), /Vorabend um 20 Uhr/);
    assert.equal(L.bookingDue(helper(state, ["triftern"])), 30);
    assert.equal(L.bookingDue(book(state, ["schoenau"]).booking), 30); // Schönau ist erst am 6.2., also normal
  }
  assert.throws(() => helper(empty("2027-02-01"), ["triftern"]), /vorbei/);
  // Vorher gebuchte Plätze behalten ihren Preis
  const { state } = book(before, ["triftern"]);
  assert.equal(L.bookingDue(setToday(state, "2027-01-31").state.bookings[0]), 25);
});

test("Dazunehmen und Tauschen schließen auch am Vorabend, der nächste Zug ist noch offen", () => {
  let { state, booking } = book(empty(), ["schoenau"]);
  ({ state, booking } = pay(state, booking.token));
  const personId = booking.persons[0].id;
  const add = (s, trainId) => L.addTrains(s, booking.token, [{ personId, trainId }]);
  const day = setToday(state, "2027-02-06").state;
  assert.doesNotThrow(() => add(day, "massing"));
  const late = setToday(state, "2027-02-06 spät").state;
  assert.throws(() => add(late, "massing"), /Vorabend/);
  assert.equal(L.bookingDue(add(late, "simbach").booking), 25);
});

test("All-Inclusive nicht nach dem Stichtag, bei vollem Zug oder ohne Adresse", () => {
  let full = empty();
  for (let i = 0; i < 9; i++) full = book(full, ["arnstorf"], `G${i}`).state;
  assert.throws(() => bookAllIn(full), /Arnstorf ist ausgebucht/);
  assert.doesNotThrow(() => bookAllIn(empty("2027-01-17")));
  assert.throws(() => bookAllIn(empty("2027-01-18")), /14 Tage/);
  const people = [{ firstName: "A", lastName: "M", trains: [], allIn: true }];
  assert.throws(() => L.createBooking(empty(), { adult: true, email: "a@x.de", people, address: { street: "Weg 1", zip: "123", city: "X" } }), /Postleitzahl/);
});

test("Einzelnen Zug weitergeben und wieder dazunehmen kostet den vollen Zugpreis", () => {
  let { state, booking } = book(empty(), ["triftern", "massing"]);
  ({ state, booking } = pay(state, booking.token));
  const personId = booking.persons[0].id;
  ({ state, booking } = L.passOn(state, booking.token, personId, "massing", { firstName: "Max", lastName: "N", adult: true }));
  assert.equal(L.bookingDue(booking), 0);
  assert.equal(booking.persons[1].trains.massing.state, "paid");
  ({ state, booking } = L.addTrains(state, booking.token, [{ personId, trainId: "massing" }]));
  assert.equal(L.bookingDue(booking), 25);
});

test("All-Inclusive nur ganz weitergeben, Band wird verschickt", () => {
  let { state, booking } = bookAllIn(empty());
  const { token } = booking;
  assert.equal(L.bandsToSend(state).length, 0); // erst zahlen, dann Band
  ({ state, booking } = pay(state, token));
  const personId = booking.persons[0].id;
  const max = { firstName: "Max", lastName: "N", adult: true };
  assert.equal(L.bandFor("massing", booking.persons[0]).band, "Weiß");
  assert.throws(() => L.passOn(state, token, personId, "massing", max), /nur ganz/);
  assert.equal(L.bandsToSend(state).length, 1);
  ({ state } = L.markSent(state, token, "Sepp"));
  assert.equal(L.bandsToSend(state).length, 0);
  ({ state, booking } = L.passOnAllIn(state, token, personId, max));
  assert.equal(L.fullName(booking.persons[0]), "Max N");
  assert.equal(L.bookingDue(booking), 0);
  assert.throws(() => L.passOnAllIn({ ...state, today: "2027-01-30" }, token, personId, max), /2 Tage/);
  ({ state } = L.setBand(state, token, personId, "triftern", true, "Sepp"));
  assert.equal(state.bookings[0].persons[0].trains.massing.band, null); // jeder Zugtag wird einzeln abgehakt
});

test("Tauschen nur bei freiem Platz, rechtzeitig und ohne ausgegebenes Band", () => {
  let { state, booking } = book(empty(), ["triftern"]);
  ({ state, booking } = pay(state, booking.token));
  const personId = booking.persons[0].id;
  const swap = (s, to) => L.swapTrain(s, booking.token, personId, "triftern", to);
  assert.equal(L.bookingDue(swap(state, "simbach").booking), 0);
  assert.throws(() => swap({ ...state, today: "2027-01-30" }, "simbach"), /2 Tage/);
  assert.doesNotThrow(() => swap({ ...state, today: "2027-01-29" }, "simbach"));
  assert.throws(() => swap(L.setBand(state, booking.token, personId, "triftern", true, "Sepp").state, "simbach"), /Band/);
  let full = state;
  for (let i = 0; i < 9; i++) full = book(full, ["arnstorf"], `G${i}`).state;
  assert.throws(() => swap(full, "arnstorf"), /ausgebucht/);
  assert.throws(() => book(full, ["arnstorf"], "Zuviel"), /ausgebucht/);
});

test("Band nur an Bezahlte und nur einmal", () => {
  let { state, booking } = book(empty(), ["triftern"]);
  const personId = booking.persons[0].id;
  assert.throws(() => L.setBand(state, booking.token, personId, "triftern", true, "Sepp"), /nicht bezahlt/);
  ({ state } = pay(state, booking.token));
  ({ state } = L.setBand(state, booking.token, personId, "triftern", true, "Sepp"));
  assert.throws(() => L.setBand(state, booking.token, personId, "triftern", true, "Resi"), /schon Sepp/);
  assert.equal(L.bandFor("triftern", booking.persons[0]).band, "Blau");
});

test("Überweisung hält den Platz, kurz vorher geht sie nicht mehr", () => {
  let { state, booking } = book(empty(), ["triftern"]);
  assert.throws(() => L.choosePayment({ ...state, today: "2027-01-30" }, booking.token, "Überweisung"), /zu knapp/);
  ({ state, booking } = L.choosePayment(state, booking.token, "Überweisung"));
  assert.equal(L.expireHolds(state, Date.now() + 1e10), state);
  // Danach erst angefangener Zug wird beim Abhaken nicht mitbestätigt
  ({ state, booking } = L.addTrains(state, booking.token, [{ personId: booking.persons[0].id, trainId: "simbach" }]));
  ({ booking } = L.confirmPayment(state, booking.token, { by: "Konto", no: 1 }));
  assert.equal(booking.persons[0].trains.triftern.state, "paid");
  assert.equal(booking.persons[0].trains.simbach.state, "open");
  assert.equal(L.bookingDue(booking), 25);
});

test("Vergangene Züge und doppelte E-Mail werden abgelehnt", () => {
  assert.throws(() => book(empty("2027-02-01"), ["triftern"]), /vorbei/);
  const { state } = book(empty(), ["triftern"]);
  assert.throws(() => book(state, ["simbach"], "Anna"), /schon eine Anmeldung/);
});

test("Testdaten: kein Zug überbucht, Massing und Arnstorf fast voll", () => {
  const seed = createSeed();
  for (const t of L.TRAINS) assert.ok(L.seatsTaken(seed, t.id) <= SEATS[t.id]);
  assert.equal(L.seatsLeft(seed, "arnstorf"), 3);
  assert.equal(L.seatsLeft(seed, "massing"), 3);
});

test("Nur ab 18: ohne Bestätigung keine Anmeldung und kein Weitergeben", () => {
  assert.throws(() => L.createBooking(empty(), { email: "a@x.de", people: [{ firstName: "A", lastName: "M", trains: ["triftern"] }] }), /ab 18/);
  let { state, booking } = book(empty(), ["triftern"]);
  ({ state, booking } = pay(state, booking.token));
  assert.throws(() => L.passOn(state, booking.token, booking.persons[0].id, "triftern", { firstName: "Max", lastName: "N" }), /ab 18/);
});

const add = (state, token, ...trains) => L.addTrains(state, token, trains.map((trainId) => ({ personId: state.bookings[0].persons[0].id, trainId }))).state;
const choose = (state, token, method = "PayPal", no) => L.choosePayment(state, token, method, no).state;
const tick = (state, token, no) => L.confirmPayment(state, token, { by: "Helfer 1", no }).state;
const lines = (state) => L.waitingPayments(state).map(({ payment }) => [payment.code, payment.amount]);

test("Jede Zahlung hat ihre eigene Nummer, auch wenn die vorige noch nicht abgehakt ist", () => {
  let { state, booking: { token } } = book(empty(), ["schoenau"]);
  assert.deepEqual(lines(state), []);
  state = choose(state, token);
  state = add(state, token, "massing");
  assert.equal(L.newDue(state.bookings[0]), 25); // nur das Neue, Schönau wird nicht noch einmal verlangt
  state = choose(state, token);
  state = choose(add(state, token, "simbach"), token, "Überweisung");
  assert.deepEqual(lines(state), [["FA-001", 30], ["FA-001-2", 25], ["FA-001-3", 25]]);
  assert.equal(L.expireHolds(state, Date.now() + 1e10), state); // angekündigte Plätze verfallen nicht
  // Reihenfolge beim Abhaken ist egal
  state = tick(state, token, 2);
  assert.deepEqual(lines(state), [["FA-001", 30], ["FA-001-3", 25]]);
  const { trains } = state.bookings[0].persons[0];
  assert.deepEqual([trains.schoenau.state, trains.massing.state, trains.simbach.state], ["open", "paid", "open"]);
  assert.throws(() => tick(state, token, 2), /schon abgehakt/);
  state = tick(tick(state, token, 3), token, 1);
  assert.equal(state.bookings[0].persons[0].paid, 80);
  assert.equal(L.bookingDue(state.bookings[0]), 0);
  // Danach geht es mit der nächsten Nummer weiter
  assert.deepEqual(lines(choose(add(state, token, "triftern"), token)), [["FA-001-4", 25]]);
});

test("Zwei Züge auf einmal dazugenommen sind eine Zahlung, Entfernen senkt den Betrag", () => {
  let { state, booking: { token } } = book(empty(), ["schoenau"]);
  state = tick(choose(state, token), token, 1);
  state = choose(add(state, token, "massing", "simbach"), token);
  assert.deepEqual(lines(state), [["FA-001-2", 50]]);
  const personId = state.bookings[0].persons[0].id;
  state = L.removeOpenTrain(state, token, personId, "massing").state;
  assert.deepEqual(lines(state), [["FA-001-2", 25]]);
  state = L.removeOpenTrain(state, token, personId, "simbach").state;
  assert.deepEqual(lines(state), []);
  assert.throws(() => choose(state, token), /nichts mehr zu zahlen/);
});

test("Bezahlweg wechseln behält die Nummer, PayPal geht bis zum Schluss", () => {
  let { state, booking: { token } } = book(empty("2027-01-30"), ["triftern"]);
  assert.throws(() => choose(state, token, "Bar"), /Bezahlweg/);
  assert.throws(() => choose(state, token, "Überweisung"), /zu knapp/);
  state = choose(state, token);
  assert.throws(() => choose(state, token, "Überweisung", 1), /zu knapp/);
  state = choose({ ...state, today: "2027-01-10" }, token, "Überweisung", 1);
  assert.deepEqual(L.waitingPayments(state).map(({ payment }) => [payment.code, payment.method]), [["FA-001", "Überweisung"]]);
});

test("Wechsel zu All-Inclusive, solange die erste Zahlung noch offen ist", () => {
  let { state, booking: { token } } = book(empty(), ["schoenau"]);
  state = choose(state, token);
  state = L.upgradeToAllIn(state, token, state.bookings[0].persons[0].id, ADDRESS).state;
  assert.equal(L.newDue(state.bookings[0]), 70);
  state = choose(state, token);
  assert.deepEqual(lines(state), [["FA-001", 30], ["FA-001-2", 70]]);
  for (const order of [[1, 2], [2, 1]]) {
    const half = tick(state, token, order[0]);
    assert.equal(L.bookingDue(half.bookings[0]), order[0] === 1 ? 70 : 30);
    assert.equal(L.bandsToSend(half).length, 0); // Band erst, wenn alles da ist
    const done = tick(half, token, order[1]);
    assert.equal(done.bookings[0].persons[0].paid, 100);
    assert.equal(L.bandsToSend(done).length, 1);
  }
});

test("Teurerer Tausch bekommt eine eigene Zahlung über den Aufpreis", () => {
  let { state, booking: { token } } = book(empty(), ["triftern"]);
  state = tick(choose(state, token), token, 1);
  state = choose(L.swapTrain(state, token, state.bookings[0].persons[0].id, "triftern", "schoenau").state, token);
  assert.deepEqual(lines(state), [["FA-001-2", 5]]);
  state = tick(state, token, 2);
  assert.deepEqual(Object.keys(state.bookings[0].persons[0].trains), ["schoenau"]);
  assert.equal(state.bookings[0].persons[0].paid, 30);
});

test("Testdaten: drei Zahlungen warten, eine davon ist eine zweite", () => {
  assert.deepEqual(lines(createSeed()), [["FA-003", 50], ["FA-004-2", 25], ["FA-006", 25]]);
});

test("Ohne eingetragene Plätze gibt es keine Grenze, mit Zahl schon", () => {
  let state = { ...empty(), seats: L.createEmpty().seats };
  for (let i = 0; i < 60; i++) state = book(state, ["arnstorf"], `G${i}`).state;
  assert.equal(L.seatsLeft(state, "arnstorf"), Infinity);
  state = L.setSeats(state, { arnstorf: "60", triftern: "" }).state;
  assert.equal(L.seatsLeft(state, "arnstorf"), 0);
  assert.equal(state.seats.triftern, null);
  assert.throws(() => book(state, ["arnstorf"], "Zuviel"), /ausgebucht/);
  assert.throws(() => L.setSeats(state, { massing: "-3" }), /Massing/);
});

test("Gäste sehen nur die eigene Anmeldung und die Zahl der belegten Plätze", () => {
  const seed = createSeed();
  const [anna, bene] = seed.bookings;
  const none = L.guestView(seed);
  assert.deepEqual(none.bookings, []);
  assert.equal(none.taken.arnstorf, 6);
  assert.equal(L.seatsLeft(none, "arnstorf"), 3);
  const text = JSON.stringify(L.guestView(seed, anna.token));
  assert.ok(text.includes("Anna") && !text.includes(bene.token) && !text.includes("Bene") && !text.includes("Helfer") && !text.includes('"log"'));
});

test("Deutsche Uhrzeit: 20 Uhr schließt, auch wenn der Server in UTC läuft", () => {
  assert.deepEqual(L.clock(new Date("2027-01-30T18:59:00Z")), { today: "2027-01-30", late: false });
  assert.deepEqual(L.clock(new Date("2027-01-30T19:00:00Z")), { today: "2027-01-30", late: true });
  assert.deepEqual(L.clock(new Date("2027-01-30T23:00:00Z")), { today: "2027-01-31", late: false });
});

test("Gäste brauchen eine gültige E-Mail, gelöschte Nummern kommen nicht wieder", () => {
  assert.throws(() => book(empty(), ["triftern"], "Anna", "anna"), /E-Mail/);
  const { state, booking } = book(empty(), ["triftern"]);
  const gone = L.removeBooking(state, booking.token).state;
  assert.equal(gone.bookings.length, 0);
  assert.equal(book(gone, ["triftern"]).booking.code, "FA-002");
});
