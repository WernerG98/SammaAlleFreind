import { prisma } from "../../_lib/db.js";
import { deleteRegistrationsWithLog } from "../../_lib/cancellations.js";
import { recordSeatReleasesSafely } from "../../_lib/waitlist.js";
import { requireAdmin } from "../../_lib/auth.js";
import { sendEmail, buildRegistrationRemovedHtml } from "../../_lib/email.js";

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { eventId } = req.query;
  if (!eventId) {
    return res.status(400).json({ error: "eventId ist erforderlich." });
  }

  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event) {
    return res.status(404).json({ error: "Veranstaltung nicht gefunden." });
  }
  if (session.role === "external" && !event.isExternal) {
    return res.status(403).json({ error: "Dafür fehlen dir die Berechtigungen." });
  }

  if (req.method === "GET") {
    const [registrations, interests, cancellations] = await Promise.all([
      prisma.registration.findMany({
        where: { eventId },
        include: { bus: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.eventInterest.findMany({
        where: { eventId },
        include: { bus: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.cancellation.findMany({ where: { eventId }, orderBy: { cancelledAt: "desc" } }),
    ]);

    return res.status(200).json({ registrations, interests, cancellations });
  }

  if (req.method === "DELETE") {
    const where = req.query.unpaidOnly === "1" ? { eventId, paid: false } : { eventId };
    const registrations = await prisma.registration.findMany({ where, include: { bus: true } });
    if (registrations.length === 0) {
      return res.status(200).json({ removed: 0 });
    }

    await deleteRegistrationsWithLog(registrations, req.query.unpaidOnly === "1" ? "admin-unpaid" : "admin");
    await recordSeatReleasesSafely(registrations.map((r) => ({ eventId: r.eventId, busId: r.busId })));

    for (const registration of registrations) {
      try {
        await sendEmail({
          to: registration.email,
          subject: `Deine Anmeldung für ${event.title} wurde entfernt`,
          html: buildRegistrationRemovedHtml({ firstName: registration.firstName, event }),
        });
      } catch {
        // Einzelner Mailfehler soll den Rest der Löschung nicht blockieren.
      }
    }

    return res.status(200).json({ removed: registrations.length });
  }

  return res.status(405).json({ error: "Methode nicht erlaubt." });
}
