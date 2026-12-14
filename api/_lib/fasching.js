import crypto from "node:crypto";
import { prisma, isAccessUnlocked } from "./db.js";
import { requireAdmin } from "./auth.js";
import {
  sendEmail,
  escapeHtml,
  buildFaschingHtml,
  buildFaschingLinkHtml,
  buildRegistrationRemovedHtml,
  buildSelfCancelConfirmationHtml,
} from "./email.js";
import {
  ADMIN_ACTIONS,
  GUEST_ACTIONS,
  RuleError,
  clock,
  bookingDue,
  createBooking,
  fullName,
  guestView,
  openItems,
  TRAINS,
} from "../../src/fasching/logic.js";

const LINK_PAUSE_MS = 2 * 60 * 1000;

const withClock = (data) => ({ ...data, ...clock() });

// Die Zeile bleibt gesperrt, bis die Änderung gespeichert ist. Zwei gleichzeitige Anmeldungen
// warten also aufeinander und können sich weder überschreiben noch denselben Platz bekommen.
function change(eventId, apply) {
  return prisma.$transaction(
    async (tx) => {
      const [row] = await tx.$queryRaw`SELECT "data" FROM "Fasching" WHERE "eventId" = ${eventId} FOR UPDATE`;
      const result = apply(withClock(row.data));
      const { today, late, ...data } = result.state;
      await tx.fasching.update({ where: { eventId }, data: { data: JSON.parse(JSON.stringify(data)) } });
      return result;
    },
    { maxWait: 10000, timeout: 15000 }
  );
}

// Die Änderung ist da schon gespeichert, eine hängende Mail darf sie nicht als Fehler aussehen lassen.
async function mail(to, subject, html) {
  try {
    const result = await sendEmail({ to, subject, html });
    if (!result?.error) return true;
    console.error("Fasching-Mail nicht verschickt:", result.error.message);
  } catch (err) {
    console.error("Fasching-Mail nicht verschickt:", err.message);
  }
  return false;
}

const baseUrl = () => process.env.PUBLIC_BASE_URL || "http://localhost:3000";
const eventUrl = (event) => `${baseUrl()}/veranstaltung/${encodeURIComponent(event.slug)}`;
const manageUrl = (event, booking) => `${eventUrl(event)}/meine/${booking.token}`;

/** Schickt den aktuellen Stand. Geht die Mail nicht raus, steht das in der Admin-Liste. Gibt den neuen Stand zurück. */
async function notify(event, { state, booking }, subject, title, text) {
  if (!booking.email) return state;
  const html = buildFaschingHtml({ event, booking, title, text, url: manageUrl(event, booking), today: state.today });
  const sent = await mail(booking.email, `${subject}: ${event.title}`, html);
  if (sent === !booking.mailFailed) return state;
  const marked = await change(event.id, (current) => {
    const found = current.bookings.find((b) => b.token === booking.token);
    if (found) {
      found.mailFailed = !sent;
      if (!sent) found.log.push({ at: Date.now(), by: "Automatik", text: `Mail „${subject}“ ging nicht raus` });
    }
    return { state: current };
  });
  return marked.state;
}

function mustBePayable(event) {
  if (!event.paypalLink && !event.iban) throw new RuleError("Die Anmeldung ist noch nicht offen.");
}

async function sendLink(event, email) {
  const address = String(email || "").trim().toLowerCase();
  const { booking } = await change(event.id, (state) => {
    const found = state.bookings.find((b) => b.email && b.email === address);
    if (!found || Date.now() - (found.linkSentAt || 0) < LINK_PAUSE_MS) return { state };
    found.linkSentAt = Date.now();
    return { state, booking: found };
  });
  if (booking) {
    await mail(booking.email, `Dein Link: ${event.title}`, buildFaschingLinkHtml({ event, booking, url: manageUrl(event, booking) }));
  }
}

async function runGuest(event, { action, args, token }) {
  const name = `<strong>${escapeHtml(event.title)}</strong>`;
  if (action === "createBooking") {
    if (!event.isOpen) throw new RuleError("Die Anmeldung ist geschlossen.");
    mustBePayable(event);
    const [{ email, people, accepted, address, newsletter }] = args;
    if (!people.every((p) => p.allIn)) throw new RuleError("Online gibt es nur das Flat-Band. Tagesbänder bekommst du direkt am Wagen. Bitte lade die Seite neu.");
    const result = await change(event.id, (state) => createBooking(state, { email, people, accepted, address, newsletter }));
    const text = `wir haben deine Anmeldung für ${name} erhalten. Fest dabei bist du, sobald deine Zahlung bei uns angekommen ist. Dann bekommst du noch eine Mail.`;
    return { ...result, state: await notify(event, result, "Anmeldung", "Deine Anmeldung ist da", text) };
  }
  if (action === "upgradeToAllIn") mustBePayable(event);
  let firstName;
  const result = await change(event.id, (state) => {
    firstName = state.bookings.find((b) => b.token === token)?.persons[0].firstName;
    return GUEST_ACTIONS[action](state, token, ...args);
  });
  const { booking } = result;
  if (!booking.persons.length) {
    // Der letzte unbezahlte Zug ist weg, damit gibt es die Anmeldung nicht mehr.
    const html = buildSelfCancelConfirmationHtml({ firstName: escapeHtml(firstName), event, wasPaid: false });
    if (booking.email) await mail(booking.email, `Abmeldung: ${event.title}`, html);
    return result;
  }
  const text = `du hast deine Anmeldung für ${name} geändert. So sieht sie jetzt aus:`;
  return { ...result, state: await notify(event, result, "Anmeldung geändert", "Deine Anmeldung wurde geändert", text) };
}

const sendRemoved = (event, booking, firstName) =>
  booking.email &&
  mail(
    booking.email,
    `Deine Anmeldung für ${event.title} wurde entfernt`,
    buildRegistrationRemovedHtml({ firstName: escapeHtml(firstName), event })
  );

/** Wie bei den anderen Veranstaltungen: in den Newsletter erst, wenn bezahlt ist. */
async function subscribe({ newsletter, email }) {
  if (!newsletter || !email) return;
  try {
    await prisma.newsletterSubscriber.upsert({
      where: { email },
      update: {},
      create: { email, unsubscribeToken: crypto.randomBytes(24).toString("hex") },
    });
  } catch (err) {
    console.error("Newsletter-Anmeldung fehlgeschlagen:", err.message);
  }
}

async function runAdmin(event, { action, args }) {
  const name = `<strong>${escapeHtml(event.title)}</strong>`;
  if (action === "createBooking") {
    const [input, helper] = args;
    const by = String(helper || "").trim().slice(0, 40);
    return change(event.id, (state) => createBooking(state, input, by && by !== "Gast" ? by : "Helfer"));
  }
  if (action === "resendMail") {
    const result = await change(event.id, (state) => {
      const booking = state.bookings.find((b) => b.token === args[0]);
      if (!booking) throw new RuleError("Diese Anmeldung gibt es nicht.");
      return { state, booking };
    });
    const state = await notify(event, result, "Deine Anmeldung", "Deine Anmeldung", `hier ist der aktuelle Stand deiner Anmeldung für ${name}.`);
    const failed = state.bookings.find((b) => b.token === args[0])?.mailFailed;
    if (failed) throw new RuleError("Die Mail ging nicht raus. Bitte später noch einmal versuchen.");
    return { state, booking: result.booking };
  }

  let paidBefore = 0;
  const result = await change(event.id, (state) => {
    paidBefore = state.bookings.find((b) => b.token === args[0])?.persons.reduce((sum, p) => sum + p.paid, 0) || 0;
    return ADMIN_ACTIONS[action](state, ...args);
  });
  const { booking } = result;
  if (action === "confirmPayment") {
    await subscribe(booking);
    const amount = booking.persons.reduce((sum, p) => sum + p.paid, 0) - paidBefore;
    const text = `wir haben deine Zahlung über ${amount} € für ${name} erhalten.${bookingDue(booking) ? " Ein Teil ist noch offen, siehe unten." : " Damit bist du fest dabei. Wir freuen uns auf dich!"}`;
    return { ...result, state: await notify(event, result, "Bestätigung", "Deine Zahlung wurde bestätigt", text) };
  }
  if (action === "markSent") {
    const text = `das Band für ${name} ist in der Post an ${escapeHtml(`${booking.address.street}, ${booking.address.zip} ${booking.address.city}`)}. Es gilt für alle fünf Züge, bitte jedes Mal mitnehmen.`;
    return { ...result, state: await notify(event, result, "Dein Band ist unterwegs", "Dein Band ist unterwegs", text) };
  }
  if (action === "removeBooking") await sendRemoved(event, booking, booking.persons[0].firstName);
  if (action === "removeUnpaid") {
    let { state } = result;
    for (const { booking: changed, firstName } of result.affected) {
      if (!changed.persons.length) await sendRemoved(event, changed, firstName);
      else {
        const text = `wir haben bei deiner Anmeldung für ${name} alles entfernt, was noch nicht bezahlt war. So sieht sie jetzt aus:`;
        state = await notify(event, { state, booking: changed }, "Anmeldung geändert", "Deine Anmeldung wurde geändert", text);
      }
    }
    return { state };
  }
  return result;
}

/** Empfänger der Rundmail. trainId: nur wer dort dabei ist, "allin": nur Flat-Band, leer: alle. */
export function faschingRecipients(event, { target, trainId }) {
  return event.fasching.data.bookings.filter((b) => b.email).flatMap((booking) => {
    const open = new Set(openItems(booking).map((i) => i.person));
    const names = booking.persons.flatMap((person) => {
      if (trainId === "allin" ? !person.allIn : trainId && !person.trains[trainId]) return [];
      const trains = TRAINS.filter((t) => person.trains[t.id]?.state === (target === "paid" ? "paid" : "open"));
      if (target === "paid" ? !trains.length : !open.has(person)) return [];
      if (trainId && trainId !== "allin" && !trains.some((t) => t.id === trainId)) return [];
      return [`${fullName(person)} (${person.allIn ? "Flat-Band" : trains.map((t) => t.name).join(", ")})`];
    });
    if (!names.length) return [];
    const amount = target === "paid" ? booking.persons.reduce((sum, p) => sum + p.paid, 0) : bookingDue(booking);
    return [{ email: booking.email, names: names.map(escapeHtml), amount: `${amount} €`, links: [`${eventUrl(event)}/zahlung/${booking.token}`] }];
  });
}

/** POST /api/events/:slug mit { fasching: true, … }. Eigene Funktion geht nicht, Hobby-Limit 12 Funktionen. */
export async function handleFasching(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const { admin, password, token, action } = req.body;
  const args = Array.isArray(req.body.args) ? req.body.args : [];
  const event = await prisma.event.findUnique({ where: { slug: req.query.slug }, include: { fasching: true } });
  if (!event?.fasching) return res.status(404).json({ error: "Veranstaltung nicht gefunden." });
  if (JSON.stringify(args).length > 10000) return res.status(400).json({ error: "Ungültige Anfrage." });

  if (admin) {
    const session = await requireAdmin(req, res, { fullOnly: true });
    if (!session) return;
  } else if (action === "sendLink") {
    // Gleiche Antwort, egal ob es zu der Adresse eine Anmeldung gibt.
    await sendLink(event, args[0]);
    return res.status(200).json({ ok: true });
  } else if (token) {
    // Der persönliche Link reicht, dafür braucht niemand das Passwort der Veranstaltung.
    const exists = withClock(event.fasching.data).bookings.some((b) => b.token === token);
    if (!exists) return res.status(404).json({ error: "Anmeldung nicht gefunden." });
  } else if (!isAccessUnlocked(event, password)) {
    return res.status(403).json({ error: "Falsches Passwort." });
  }

  const answer = (state, extra) =>
    res.status(200).json({
      title: event.title,
      state: admin ? state : guestView(state, token),
      pay: { paypal: event.paypalLink, iban: event.iban, bic: event.bic, holder: event.accountHolder },
      ...(admin ? { eventId: event.id } : {}),
      ...extra,
    });

  if (!action) return answer(withClock(event.fasching.data));

  const known = action === "createBooking" || (admin && action === "resendMail") || Object.hasOwn(admin ? ADMIN_ACTIONS : GUEST_ACTIONS, action);
  if (!known || (!admin && !token && action !== "createBooking")) return res.status(400).json({ error: "Ungültige Anfrage." });

  try {
    const { state, booking } = await (admin ? runAdmin : runGuest)(event, { action, args, token });
    return answer(state, { token: booking?.token });
  } catch (err) {
    if (err instanceof TypeError) return res.status(400).json({ error: "Ungültige Anfrage." });
    if (!(err instanceof RuleError)) throw err;
    const current = await prisma.fasching.findUnique({ where: { eventId: event.id } });
    return answer(withClock(current.data), { error: err.message });
  }
}
