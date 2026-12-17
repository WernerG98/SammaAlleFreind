import { prisma } from "./db.js";

// Kopie der Anmeldung für die Liste "Abgesagt". Die Anmeldungen müssen den Slot mitbringen
// (include: { bus: true }), damit der Slotname auch nach Löschen des Slots lesbar bleibt.
export function cancellationData(registration, reason) {
  return {
    eventId: registration.eventId,
    busName: registration.bus?.name || "",
    firstName: registration.firstName,
    lastName: registration.lastName,
    email: registration.email,
    address: registration.address,
    comment: registration.comment,
    paid: registration.paid,
    paidAt: registration.paidAt,
    registeredAt: registration.createdAt,
    reason,
  };
}

// Löscht die Anmeldungen und schreibt sie im selben Zug in die Absage-Liste.
export async function deleteRegistrationsWithLog(registrations, reason, db = prisma) {
  if (registrations.length === 0) return;
  await db.$transaction([
    db.cancellation.createMany({ data: registrations.map((r) => cancellationData(r, reason)) }),
    db.registration.deleteMany({ where: { id: { in: registrations.map((r) => r.id) } } }),
  ]);
}
