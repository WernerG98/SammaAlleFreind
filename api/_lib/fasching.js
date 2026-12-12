import { prisma, isAccessUnlocked } from "./db.js";
import { requireAdmin } from "./auth.js";
import { sendEmail, buildFaschingPaymentHtml, buildFaschingPaidHtml, buildFaschingLinkHtml } from "./email.js";
import {
  ADMIN_ACTIONS,
  GUEST_ACTIONS,
  RuleError,
  clock,
  createBooking,
  expireHolds,
  guestView,
  openPayments,
} from "../../src/fasching/logic.js";

const LINK_PAUSE_MS = 2 * 60 * 1000;

const withClock = (data) => expireHolds({ ...data, ...clock() });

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
  if (!to) return;
  try {
    const result = await sendEmail({ to, subject, html });
    if (result?.error) console.error("Fasching-Mail nicht verschickt:", result.error.message);
  } catch (err) {
    console.error("Fasching-Mail nicht verschickt:", err.message);
  }
}

const baseUrl = () => process.env.PUBLIC_BASE_URL || "http://localhost:3000";
const eventUrl = (event) => `${baseUrl()}/veranstaltung/${encodeURIComponent(event.slug)}`;
const manageUrl = (event, booking) => `${eventUrl(event)}/meine/${booking.token}`;

function mustBePayable(event, method) {
  if (method === "PayPal" && !event.paypalLink) throw new RuleError("PayPal geht hier gerade nicht. Bitte überweisen.");
  if (method === "Überweisung" && !event.iban) throw new RuleError("Überweisen geht hier gerade nicht. Bitte mit PayPal zahlen.");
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
  if (action === "createBooking") {
    if (!event.isOpen) throw new RuleError("Die Anmeldung ist geschlossen.");
    mustBePayable(event);
    const [{ email, people, accepted, address }] = args;
    return change(event.id, (state) => createBooking(state, { email, people, accepted, address }));
  }
  if (["addTrains", "upgradeToAllIn"].includes(action)) mustBePayable(event);
  if (action === "choosePayment") mustBePayable(event, args[0]);
  const result = await change(event.id, (state) => GUEST_ACTIONS[action](state, token, ...args));
  if (action === "choosePayment" && !args[1]) {
    const payment = openPayments(result.booking).at(-1);
    await mail(
      result.booking.email,
      `${event.title}: ${payment.code} bezahlen`,
      buildFaschingPaymentHtml({ event, booking: result.booking, payment, url: manageUrl(event, result.booking) })
    );
  }
  return result;
}

async function runAdmin(event, { action, args }) {
  if (action === "createBooking") {
    const [input, helper] = args;
    const by = String(helper || "").trim().slice(0, 40);
    return change(event.id, (state) => createBooking(state, input, by && by !== "Gast" ? by : "Helfer"));
  }
  let before = 0;
  const result = await change(event.id, (state) => {
    before = state.bookings.find((b) => b.token === args[0])?.persons.reduce((sum, p) => sum + p.paid, 0) || 0;
    return ADMIN_ACTIONS[action](state, ...args);
  });
  if (action === "confirmPayment") {
    const { booking } = result;
    const amount = booking.persons.reduce((sum, p) => sum + p.paid, 0) - before;
    await mail(
      booking.email,
      `${event.title}: Zahlung angekommen`,
      buildFaschingPaidHtml({ event, booking, amount, url: manageUrl(event, booking) })
    );
  }
  return result;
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

  const known = action === "createBooking" || Object.hasOwn(admin ? ADMIN_ACTIONS : GUEST_ACTIONS, action);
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
