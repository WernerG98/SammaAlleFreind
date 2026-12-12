import { prisma, withRemainingSeats, cleanupExpiredEvents } from "../_lib/db.js";
import { buildSitemapXml } from "../_lib/sitemap.js";
import { processSeatReleases, processSeatReleasesSafely, cleanupInterestLists } from "../_lib/waitlist.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Methode nicht erlaubt." });
  }

  // /sitemap.xml wird per vercel.json-Rewrite hierher geleitet. Eigene Funktion geht nicht,
  // der Hobby-Plan erlaubt nur 12 Serverless-Funktionen.
  if (req.query.sitemap === "1") {
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).send(await buildSitemapXml());
  }

  // Nachrücken von der Warteliste, angestoßen von GitHub Actions (zusätzlich zu den Seitenbesuchen).
  if (req.query.waitlist === "1") {
    res.setHeader("Cache-Control", "no-store");
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
      return res.status(401).json({ error: "Nicht berechtigt." });
    }
    const cleanup = await cleanupInterestLists();
    return res.status(200).json({ ...(await processSeatReleases()), ...cleanup });
  }

  // Der tägliche Cron ruft diese Route mit ?cleanup=1 auf, damit das Aufräumen
  // nicht bei jedem normalen Seitenaufruf eine zusätzliche DB-Abfrage kostet.
  const isCleanupRun = req.query.cleanup === "1";
  if (isCleanupRun) {
    try {
      await cleanupExpiredEvents();
    } catch {
      // Aufräumen soll das Laden der Veranstaltungen nicht blockieren.
    }
    try {
      await cleanupInterestLists();
      await processSeatReleases();
    } catch (err) {
      console.error("Nachrücken im täglichen Lauf fehlgeschlagen:", err.message);
    }
  }

  const waitlistRun = isCleanupRun ? null : processSeatReleasesSafely();
  const events = await prisma.event.findMany({
    where: { isOpen: true },
    orderBy: { eventDate: "asc" },
    include: {
      buses: { include: { _count: { select: { registrations: true } } } },
      _count: { select: { interests: true } },
      fasching: { select: { eventId: true } },
    },
  });

  await waitlistRun;

  res.setHeader(
    "Cache-Control",
    isCleanupRun ? "no-store" : "public, s-maxage=60, stale-while-revalidate=300"
  );
  return res.status(200).json(events.map((event) => withRemainingSeats(event, { listMode: true })));
}
