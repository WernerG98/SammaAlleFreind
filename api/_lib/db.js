import { PrismaClient } from "@prisma/client";
import { deleteImageIfManaged, thumbUrlFor, mediumUrlFor } from "./blob.js";
import { eventStartCutoff } from "../../src/lib/eventTime.js";

// Serverless functions can be invoked repeatedly in the same process;
// reuse a single PrismaClient instance to avoid exhausting DB connections.
const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export function parseCapacity(value) {
  return value !== undefined && value !== null && value !== "" ? Number(value) : null;
}

export function normalizeIbanOrBic(value) {
  // Keeps the admin's own spacing (e.g. "DE89 3704 ...") since it's shown
  // as-is to payers - only trims stray whitespace and normalizes case.
  const cleaned = value?.trim().toUpperCase();
  return cleaned || null;
}

export const EVENT_RETENTION_DAYS = 7;

// Mehrtägige Veranstaltungen zählen ab dem Ende, sonst wären sie samt Anmeldungen zu früh weg.
export async function cleanupExpiredEvents() {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - EVENT_RETENTION_DAYS);
  const expired = await prisma.event.findMany({
    where: { OR: [{ eventEndDate: { lt: cutoff } }, { eventEndDate: null, eventDate: { lt: cutoff } }] },
    select: { id: true, imageUrl: true },
  });
  if (expired.length === 0) return;

  await prisma.event.deleteMany({ where: { id: { in: expired.map((e) => e.id) } } });
  await Promise.all(expired.map((e) => deleteImageIfUnused(e.imageUrl)));
}

// Duplizierte Veranstaltungen teilen sich das Flyer-Bild: nur löschen, wenn es keine andere mehr nutzt.
export async function deleteImageIfUnused(url, exceptEventId) {
  if (!url) return;
  const others = await prisma.event.count({
    where: { imageUrl: url, ...(exceptEventId ? { id: { not: exceptEventId } } : {}) },
  });
  if (others === 0) await deleteImageIfManaged(url);
}

// Ende ist optional und nur sinnvoll, wenn es auch einen Beginn gibt.
export function parseEndDate(eventDate, eventEndDate) {
  return eventDate && eventEndDate ? new Date(eventEndDate) : null;
}

export function isRegistrationOpen(event) {
  if (event.comingSoon) return false;
  if (event.noRegistrationRequired) return false;
  if (!event.isOpen) return false;
  if (event.registrationDeadline && new Date() > new Date(event.registrationDeadline)) return false;
  if (event.eventDate && new Date() > eventStartCutoff(event.eventDate)) return false;
  return true;
}

export function isAccessUnlocked(event, password) {
  const passwords = [];
  if (event.earlyAccessEnabled) passwords.push(event.earlyAccessPassword);
  if (event.isPrivate) passwords.push(event.privatePassword);
  if (passwords.length === 0) return true;
  return Boolean(password) && passwords.includes(password);
}

export function withRemainingSeats(event, { password, listMode = false } = {}) {
  const locked = event.earlyAccessEnabled || event.isPrivate;
  const unlocked = isAccessUnlocked(event, password);

  if (locked && !unlocked) {
    return {
      id: event.id,
      slug: event.slug,
      title: event.title,
      imageUrl: event.imageUrl,
      thumbUrl: thumbUrlFor(event.imageUrl),
      eventDate: event.isPrivate ? null : event.eventDate,
      eventEndDate: event.isPrivate ? null : event.eventEndDate,
      registrationDeadline: event.registrationDeadline,
      pricePerPerson: event.pricePerPerson,
      comingSoon: false,
      earlyAccessEnabled: event.earlyAccessEnabled,
      isPrivate: event.isPrivate,
      locked: true,
      isExternal: event.isExternal,
      externalOrganizer: event.externalOrganizer,
      externalContactEmail: event.externalContactEmail,
    };
  }

  // Auf der Übersichtsseite werden nur die Karten-Felder gebraucht - Beschreibung,
  // Bankdaten & Co. lädt jedes Event einzeln erst auf der Detailseite nach.
  const detailFields = listMode
    ? {}
    : {
        description: event.description,
        paypalLink: event.paypalLink,
        paymentNote: event.paymentNote,
        iban: event.iban,
        bic: event.bic,
        accountHolder: event.accountHolder,
      };

  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    imageUrl: event.imageUrl,
    thumbUrl: thumbUrlFor(event.imageUrl),
    mediumUrl: mediumUrlFor(event.imageUrl),
    eventDate: event.eventDate,
    eventEndDate: event.eventEndDate,
    comingSoon: event.comingSoon,
    collectInterest: event.comingSoon && event.collectInterest,
    noRegistrationRequired: event.noRegistrationRequired,
    registrationDeadline: event.registrationDeadline,
    pricePerPerson: event.pricePerPerson,
    ...detailFields,
    isOpen: event.isOpen,
    earlyAccessEnabled: event.earlyAccessEnabled,
    isPrivate: event.isPrivate,
    commentsEnabled: event.commentsEnabled,
    addressRequired: event.addressRequired,
    isExternal: event.isExternal,
    externalOrganizer: event.externalOrganizer,
    externalContactEmail: event.externalContactEmail,
    locked: false,
    registrationOpen: isRegistrationOpen(event),
    // Der manuelle Zuschlag zählt nur in der Wer-wär-dabei-Phase, nicht auf der echten Warteliste.
    waitlistCount:
      (event._count?.interests ?? 0) + (event.comingSoon && event.collectInterest ? event.interestCountBonus || 0 : 0),
    buses: event.buses.map((bus) => {
      // A seat is reserved the moment someone registers, not only once an
      // admin confirms payment - otherwise several people could all be told
      // "1 Platz frei" for the same last seat while payments are pending.
      const registeredCount = bus._count.registrations;
      return {
        id: bus.id,
        name: bus.name,
        capacity: bus.capacity,
        enabled: bus.enabled,
        registered: bus.capacity === null ? registeredCount : Math.min(registeredCount, bus.capacity),
        remaining: bus.capacity === null ? null : Math.max(0, bus.capacity - registeredCount),
      };
    }),
  };
}
