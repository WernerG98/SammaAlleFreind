import { prisma, withRemainingSeats } from "../_lib/db.js";
import { buildEventOgHtml } from "../_lib/ogPage.js";
import { handleFasching } from "../_lib/fasching.js";
import { processSeatReleasesSafely } from "../_lib/waitlist.js";

export default async function handler(req, res) {
  const { slug } = req.query;

  if (req.method === "POST") {
    if (req.body?.fasching) return handleFasching(req, res);

    const { email } = req.body || {};
    if (!email?.trim()) {
      return res.status(400).json({ error: "Bitte eine E-Mail-Adresse angeben." });
    }

    const event = await prisma.event.findUnique({
      where: { slug },
      include: { buses: { include: { _count: { select: { registrations: true } } } } },
    });
    if (!event) {
      return res.status(404).json({ error: "Veranstaltung nicht gefunden." });
    }

    const registrations = await prisma.registration.findMany({
      where: { eventId: event.id, email: email.toLowerCase().trim() },
      include: { bus: true },
      orderBy: { createdAt: "asc" },
    });
    if (registrations.length === 0) {
      return res.status(404).json({ error: "Keine Anmeldung mit dieser E-Mail-Adresse gefunden." });
    }

    return res.status(200).json({
      commentsEnabled: event.commentsEnabled,
      buses: event.buses.map((bus) => ({
        id: bus.id,
        name: bus.name,
        enabled: bus.enabled,
        remaining: bus.capacity === null ? null : Math.max(0, bus.capacity - bus._count.registrations),
      })),
      registrations: registrations.map((r) => ({
        registrationId: r.id,
        firstName: r.firstName,
        lastName: r.lastName,
        busId: r.busId,
        busName: r.bus.name,
        paid: r.paid,
        comment: r.comment,
      })),
    });
  }

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Methode nicht erlaubt." });
  }

  const { password } = req.query;

  // Link-Vorschau-Crawler werden per vercel.json-Rewrite hierher geleitet.
  if (req.query.og === "1") {
    const ogEvent = await prisma.event.findUnique({ where: { slug } });
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return res.status(200).send(buildEventOgHtml(ogEvent, slug));
  }

  const waitlistRun = processSeatReleasesSafely();
  const event = await prisma.event.findUnique({
    where: { slug },
    include: {
      buses: { include: { _count: { select: { registrations: true } } } },
      _count: { select: { interests: true } },
      fasching: { select: { eventId: true } },
    },
  });

  await waitlistRun;

  if (!event || !event.isOpen) {
    return res.status(404).json({ error: "Veranstaltung nicht gefunden." });
  }

  res.setHeader("Cache-Control", "public, s-maxage=15, stale-while-revalidate=60");
  return res.status(200).json(withRemainingSeats(event, { password }));
}
