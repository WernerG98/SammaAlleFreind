import { Resend } from "resend";
import { timeSuffix } from "../../src/lib/eventTime.js";
import { canTransfer, openPayments, TRAINS } from "../../src/fasching/logic.js";

const apiKey = process.env.RESEND_API_KEY;
const resend = apiKey ? new Resend(apiKey) : null;
const fromEmail = process.env.FROM_EMAIL || "Vereins-Events <onboarding@resend.dev>";
const replyToEmail = process.env.REPLY_TO_EMAIL || undefined;

export async function sendEmail({ to, subject, html, replyTo }) {
  if (!resend) {
    console.log("=== [DEV] E-Mail nicht verschickt (kein RESEND_API_KEY gesetzt) ===");
    console.log("An:", to);
    console.log("Betreff:", subject);
    console.log("Inhalt:\n", html);
    console.log("=======================================================");
    return { devFallback: true };
  }

  // Resend nimmt nur wenige Mails pro Sekunde an, bei Rundmails kurz warten statt welche zu verlieren.
  for (let attempt = 1; ; attempt += 1) {
    const result = await resend.emails.send({ from: fromEmail, to, subject, html, replyTo: replyTo || replyToEmail });
    if (result.error?.name !== "rate_limit_exceeded" || attempt === 4) return result;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

export function getOrganizerEmail(event) {
  return event.isExternal ? event.externalContactEmail : process.env.REPLY_TO_EMAIL;
}

function externalOrganizerNote(event) {
  if (!event?.isExternal) return "";
  return `
    <p style="font-size: 13px; color: #92400e; background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 10px 14px; margin-top: 16px;">
      🤝 Diese Veranstaltung wird organisiert von <strong>${event.externalOrganizer || "einem externen Verein"}</strong>.
      ${event.externalContactEmail ? `Bei Fragen dazu wende dich direkt an: <a href="mailto:${event.externalContactEmail}">${event.externalContactEmail}</a>` : ""}
    </p>
  `;
}

export function buildConfirmationEmailHtml({ firstName, names, event, busName, isFree }) {
  const allNames = names && names.length > 0 ? names : [firstName];
  const isGroup = allNames.length > 1;
  const namesList = isGroup ? `<ul>${allNames.map((n) => `<li>${n}</li>`).join("")}</ul>` : "";

  return `
    <h2>${isFree ? "Deine Anmeldung wurde bestätigt" : "Deine Zahlung wurde bestätigt"}</h2>
    <p>Hallo ${firstName},</p>
    <p>
      ${
        isFree
          ? `wir haben deine Anmeldung für <strong>${event.title}</strong> erhalten.`
          : `wir haben deine Zahlung für <strong>${event.title}</strong> erhalten.`
      }
      ${
        isGroup
          ? `Folgende Personen sind fest für <strong>${busName}</strong> eingeplant:`
          : `Du bist fest für <strong>${busName}</strong> eingeplant.`
      }
    </p>
    ${namesList}
    <p>${isGroup ? "Wir freuen uns auf euch!" : "Wir freuen uns auf dich!"}</p>
    <hr />
    <p><strong>Veranstaltung:</strong> ${event.title}<br/>
    <strong>Datum:</strong> ${new Date(event.eventDate).toLocaleDateString("de-DE", {
      timeZone: "Europe/Berlin",
    })}${timeSuffix(event.eventDate)}</p>
    ${externalOrganizerNote(event)}
  `;
}

export function buildBusChangedHtml({ firstName, event, busName }) {
  return `
    <h2>Dein Slot wurde geändert</h2>
    <p>Hallo ${firstName},</p>
    <p>
      du bist jetzt für <strong>${busName}</strong> bei <strong>${event.title}</strong> eingeplant.
    </p>
    ${externalOrganizerNote(event)}
  `;
}

export function buildContactEmailHtml({ firstName, lastName, email, message }) {
  return `
    <h2>Neue Kontaktanfrage</h2>
    <p><strong>Name:</strong> ${firstName} ${lastName}</p>
    <p><strong>E-Mail:</strong> ${email}</p>
    <p><strong>Nachricht:</strong><br/>${message.replace(/\n/g, "<br/>")}</p>
  `;
}

export function buildNewsletterOptInHtml({ unsubscribeUrl }) {
  return `
    <h2>Newsletter-Anmeldung bestätigt</h2>
    <p>Du erhältst ab jetzt Neuigkeiten zu kommenden Veranstaltungen per E-Mail.</p>
    <p style="font-size: 12px; color: #666;">
      Falls du dich nicht selbst angemeldet hast oder keine Mails mehr erhalten möchtest, kannst du dich
      <a href="${unsubscribeUrl}">hier jederzeit wieder abmelden</a>.
    </p>
  `;
}

export function buildWaitlistConfirmationHtml({ firstName, event, busName }) {
  return `
    <h2>${busName ? "Dein Interesse wurde vermerkt" : "Du stehst auf der Warteliste"}</h2>
    <p>Hallo ${firstName},</p>
    <p>
      ${
        busName
          ? `du hast dein Interesse an <strong>${busName}</strong> bei <strong>${event.title}</strong> hinterlegt. Dieser Slot ist aktuell noch nicht bestätigt, wir melden uns, sobald es losgeht und du dich verbindlich anmelden kannst.`
          : `aktuell sind bei <strong>${event.title}</strong> leider alle Plätze vergeben. Wir haben dich auf die Warteliste gesetzt und melden uns, sobald wieder ein Platz frei wird.`
      }
    </p>
    ${externalOrganizerNote(event)}
  `;
}

export function buildWaitlistPromotedHtml({ firstName, event, busName, registrationId, isFree }) {
  const baseUrl = process.env.PUBLIC_BASE_URL || "http://localhost:3000";
  const paymentUrl = `${baseUrl}/anmeldung/${registrationId}/zahlung`;
  return `
    <h2>Ein Platz ist frei geworden!</h2>
    <p>Hallo ${firstName},</p>
    <p>
      gute Nachricht: Du bist jetzt fest für <strong>${busName}</strong> bei <strong>${event.title}</strong>
      eingeplant.
    </p>
    <p>
      ${
        isFree
          ? "Die Veranstaltung ist kostenlos, damit bist du fertig angemeldet."
          : `Bitte schließe deine Anmeldung noch mit der Zahlung ab: <a href="${paymentUrl}">${paymentUrl}</a>`
      }
    </p>
    ${externalOrganizerNote(event)}
  `;
}

export function buildInterestListConfirmationHtml({ firstName, event }) {
  return `
    <h2>Du bist vorgemerkt</h2>
    <p>Hallo ${firstName},</p>
    <p>
      danke für dein Interesse an <strong>${event.title}</strong>! Termin, Preis und weitere Infos stehen noch
      nicht fest. Sobald es konkret wird, melden wir uns per E-Mail bei dir.
    </p>
    <p>
      Wichtig: Mit der Vormerkung bist du noch <strong>nicht angemeldet</strong>. Die verbindliche Anmeldung
      und Zahlung folgt erst, wenn die Veranstaltung feststeht.
    </p>
    ${externalOrganizerNote(event)}
  `;
}

export function buildRegistrationRemovedHtml({ firstName, event }) {
  return `
    <h2>Deine Anmeldung wurde entfernt</h2>
    <p>Hallo ${firstName},</p>
    <p>
      deine Anmeldung für <strong>${event.title}</strong> wurde von uns aus der Liste entfernt. Falls das aus
      deiner Sicht ein Irrtum ist, melde dich gerne bei uns.
    </p>
    ${externalOrganizerNote(event)}
  `;
}

export function buildInterestRemovedHtml({ firstName, event }) {
  return `
    <h2>Von der Interessentenliste entfernt</h2>
    <p>Hallo ${firstName},</p>
    <p>
      du wurdest von der Interessentenliste für <strong>${event.title}</strong> entfernt. Falls das aus deiner
      Sicht ein Irrtum ist, melde dich gerne bei uns.
    </p>
    ${externalOrganizerNote(event)}
  `;
}

export function buildSelfCancelConfirmationHtml({ firstName, event, wasPaid }) {
  return `
    <h2>Du hast dich abgemeldet</h2>
    <p>Hallo ${firstName},</p>
    <p>
      deine Anmeldung für <strong>${event.title}</strong> wurde storniert.
    </p>
    ${
      wasPaid
        ? `<p>Da deine Zahlung bereits bei uns eingegangen war, bekommst du das Geld in Kürze zurücküberwiesen.</p>`
        : ""
    }
    ${externalOrganizerNote(event)}
  `;
}

export function buildOrganizerRefundNoticeHtml({ firstName, lastName, email, event, busName }) {
  return `
    <h2>Stornierung mit Rückerstattung nötig</h2>
    <p>
      <strong>${firstName} ${lastName}</strong> (${email}) hat die bereits bezahlte Anmeldung für
      <strong>${event.title}</strong>${busName ? ` (${busName})` : ""} selbst storniert.
    </p>
    <p><strong>Bitte das Geld zurücküberweisen.</strong></p>
  `;
}

export function buildCancelRequestHtml({ firstName, event, cancelUrl }) {
  return `
    <h2>Anmeldung stornieren</h2>
    <p>Hallo ${firstName},</p>
    <p>
      du hast angefragt, deine Anmeldung für <strong>${event.title}</strong> zu stornieren. Klicke auf den
      folgenden Link, um das zu bestätigen:
    </p>
    <p><a href="${cancelUrl}">${cancelUrl}</a></p>
    <p style="font-size: 12px; color: #666;">
      Falls du das nicht angefragt hast, kannst du diese E-Mail einfach ignorieren. Es passiert nichts, solange
      du nicht auf den Link klickst.
    </p>
  `;
}

export function buildNewsletterRemovedHtml() {
  return `
    <h2>Aus dem Newsletter entfernt</h2>
    <p>Du wurdest von uns aus dem Newsletter-Verteiler entfernt und erhältst keine weiteren E-Mails mehr von uns.</p>
    <p>Falls das aus deiner Sicht ein Irrtum ist, melde dich gerne bei uns.</p>
  `;
}

// Von Admins im Editor geschriebene Texte: Rahmen mit Schrift und Zeilenabstand, damit
// Zeilenumbrüche, Absätze und Emojis in jedem Mailprogramm gleich aussehen.
export function wrapRichTextHtml(bodyHtml) {
  return `<div style="font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 1.5; color: #111827;">${bodyHtml}</div>`;
}

export function buildNewsletterHtml({ bodyHtml, unsubscribeUrl }) {
  return `
    ${wrapRichTextHtml(bodyHtml)}
    <hr />
    <p style="font-size: 12px; color: #666;">
      Du erhältst diese E-Mail, weil du dich für unseren Newsletter angemeldet hast.
      <a href="${unsubscribeUrl}">Hier abmelden</a>.
    </p>
  `;
}

function mailButton(href, label, background, color = "#ffffff") {
  return `<a href="${href}" style="display:inline-block;padding:10px 18px;margin:4px 8px 4px 0;border-radius:8px;background:${background};color:${color};text-decoration:none;font-weight:600;">${label}</a>`;
}

export function buildWaitlistOfferHtml({ firstName, event, eventUrl, responseUrl, validUntil }) {
  return `
    <h2>Ein Platz ist frei geworden!</h2>
    <p>Hallo ${firstName},</p>
    <p>
      bei <strong>${event.title}</strong> ist gerade ein Platz frei geworden, und du bist als Nächstes
      auf der Warteliste.
    </p>
    <p>
      Der Platz ist nicht für dich reserviert: Wer sich zuerst anmeldet, bekommt ihn. Schnell sein lohnt sich also.
    </p>
    <p>${mailButton(eventUrl, "Jetzt anmelden", "#14b8a6")}</p>
    <p>
      ${mailButton(`${responseUrl}&aktion=nein`, "Nein danke", "#e5e7eb", "#111827")}
      ${mailButton(`${responseUrl}&aktion=streichen`, "Von der Warteliste streichen", "#fee2e2", "#991b1b")}
    </p>
    <p style="font-size: 13px; color: #555;">
      Wenn du bis ${validUntil} nicht reagierst, geben wir den Hinweis an die nächste Person weiter.
      Auf der Warteliste bleibst du trotzdem.
    </p>
    ${externalOrganizerNote(event)}
  `;
}

// --- Fasching (src/fasching): Namen und Adressen kommen von Gästen, deshalb alles escapen ---

export const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const TRAIN_DAY = { timeZone: "UTC", weekday: "short", day: "numeric", month: "numeric" };
const trainLabel = (train) => `${train.name} (${new Date(`${train.date}T00:00:00Z`).toLocaleDateString("de-DE", TRAIN_DAY)})`;

function faschingPersonalLink(url) {
  return `
    <p>${mailButton(escapeHtml(url), "Meine Anmeldung ansehen", "#0d9488")}</p>
    <p style="font-size: 13px; color: #555;">
      Der Link gilt nur für deine Anmeldung, also bitte nicht weiterschicken. Du siehst dort, ob deine
      Zahlung da ist, und kannst dein Band auf jemand anderen übertragen.
    </p>`;
}

export function buildFaschingLinkHtml({ event, booking, url }) {
  return wrapRichTextHtml(`
    <p>Servus ${escapeHtml(booking.persons[0].firstName)},</p>
    <p>hier ist der Link zu deiner Anmeldung ${booking.code} für <strong>${escapeHtml(event.title)}</strong>.</p>
    ${faschingPersonalLink(url)}
    <p style="font-size: 13px; color: #555;">Du hast keinen Link angefordert? Dann kannst du die Mail einfach löschen.</p>
  `);
}

function faschingPersonLine(person) {
  const name = `<strong>${escapeHtml(`${person.firstName} ${person.lastName}`)}</strong>`;
  const note = (state) => (state === "paid" ? "bezahlt" : "noch nicht bezahlt");
  if (person.allIn) return `<li>${name}: Flat-Band, alle fünf Züge, ${note(person.allIn.state)}</li>`;
  const trains = TRAINS.filter((t) => person.trains[t.id]).map((t) => `<li>${trainLabel(t)}, ${note(person.trains[t.id].state)}</li>`);
  return `<li>${name}${trains.length ? `<ul>${trains.join("")}</ul>` : ": alle Plätze weitergegeben"}</li>`;
}

function faschingPaymentBlock(event, booking, payment, today) {
  const rows = [
    ["Betrag", `${payment.amount} €`],
    ["Verwendungszweck", payment.code],
    ...(event.paypalLink ? [["PayPal", event.paypalLink]] : []),
    ...(event.iban && canTransfer(booking, today, payment.no)
      ? [["Empfänger", event.accountHolder], ["IBAN", event.iban], ["BIC", event.bic]]
      : []),
  ];
  return `
    <p><strong>Noch zu zahlen</strong></p>
    <table style="border-collapse: collapse;">
      ${rows
        .filter(([, value]) => value)
        .map(
          ([label, value]) =>
            `<tr><td style="padding: 3px 16px 3px 0; color: #555;">${label}</td><td style="padding: 3px 0;"><strong>${escapeHtml(value)}</strong></td></tr>`
        )
        .join("")}
    </table>
    <p>Bitte genau ${payment.code} als Verwendungszweck oder PayPal-Mitteilung angeben, damit wir deine Zahlung zuordnen können.</p>`;
}

/** Alle Mails zu einer Fasching-Anmeldung: oben was passiert ist, darunter immer der ganze aktuelle Stand. */
export function buildFaschingHtml({ event, booking, title, text, url, today }) {
  const allIn = booking.persons.filter((p) => p.allIn);
  const { street, zip, city } = booking.address || {};
  const unsent = allIn.some((p) => !p.allIn.sent);
  const single = booking.persons.some((p) => !p.allIn && Object.values(p.trains).some((t) => t.state === "paid"));
  return wrapRichTextHtml(`
    <h2>${title}</h2>
    <p>Hallo ${escapeHtml(booking.persons[0].firstName)},</p>
    <p>${text}</p>
    <p><strong>Deine Anmeldung ${booking.code}</strong></p>
    <ul>${booking.persons.map(faschingPersonLine).join("")}</ul>
    ${openPayments(booking).map((payment) => faschingPaymentBlock(event, booking, payment, today)).join("")}
    ${unsent ? `<p>Das Flat-Band schicken wir nach der Zahlung per Post an ${escapeHtml(`${street}, ${zip} ${city}`)}. Es gilt für alle fünf Züge, bitte jedes Mal mitnehmen. Stimmt die Adresse nicht? Dann antworte einfach auf diese Mail.</p>` : ""}
    ${single ? "<p>Für einzelne Züge bekommst du das Band am Zugtag. Es reicht dein Name, und nimm bitte den Ausweis mit.</p>" : ""}
    ${faschingPersonalLink(url)}
  `);
}
