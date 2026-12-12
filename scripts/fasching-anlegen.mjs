// Legt die Fasching-Veranstaltung einmalig an. Das Passwort kommt beim Aufruf dazu, weil dieses Repository öffentlich ist:
//   node --env-file=.env scripts/fasching-anlegen.mjs <Passwort>
import { PrismaClient } from "@prisma/client";
import { createEmpty } from "../src/fasching/logic.js";

const SLUG = "fasching-2027";
const SOURCE = "fasching"; // die Coming-Soon-Veranstaltung, von der Bild und Beschreibung kommen

// Was an der alten Beschreibung nicht mehr stimmt, seit es eine Anmeldung für alle Züge gibt.
const CHANGES = [
  [
    /• Flat-Band für alle 5 Tage:.*?<br>• Tagesbänder:.*?<br>/,
    "• Flat-Band für alle 5 Tage: 100 € statt 130 €, nur bis 17. Januar. Das Band bekommst du schon vorab nach Hause geschickt als Danke für das Vertrauen.<br>" +
      "• Tagesbänder: Unten einfach die Züge anhaken, bei denen du dabei bist. Vor Ort holst du nur noch dein Band ab.<br>",
  ],
  [/Gerade laufen noch die letzten Organisationssachen\. Sobald alles steht, startet der Vorverkauf\.(<br>)*/, ""],
];
const password = process.argv[2]?.trim();
if (!password) throw new Error("Bitte das Passwort angeben.");

const prisma = new PrismaClient();
if (await prisma.event.findUnique({ where: { slug: SLUG } })) {
  console.log(`${SLUG} gibt es schon, nichts geändert.`);
} else {
  const source = await prisma.event.findUnique({ where: { slug: SOURCE } });
  let description = source?.description;
  if (!description) throw new Error(`${SOURCE} hat keine Beschreibung.`);
  for (const [pattern, text] of CHANGES) {
    if (!pattern.test(description)) throw new Error(`Stelle nicht gefunden: ${pattern}`);
    description = description.replace(pattern, text);
  }
  const event = await prisma.event.create({
    data: {
      slug: SLUG,
      title: "Fasching 2027",
      description,
      imageUrl: source.imageUrl,
      // Datum des letzten Zugs: 7 Tage danach räumt die Website die Veranstaltung weg.
      eventDate: new Date("2027-02-09T00:00:00+01:00"),
      pricePerPerson: 25, // wird als "ab 25 €" angezeigt, die echten Preise stehen in src/fasching/logic.js
      isPrivate: true,
      privatePassword: password,
      // Das Formular im Admin-Bereich verlangt mindestens einen Slot, die Fasching-Seiten nutzen ihn nicht.
      buses: { create: [{ name: "Faschingszüge", capacity: null }] },
      fasching: { create: { data: createEmpty() } },
    },
  });
  console.log(`Angelegt: /veranstaltung/${event.slug}`);
}
await prisma.$disconnect();
