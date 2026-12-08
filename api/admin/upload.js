import { requireAdmin } from "../_lib/auth.js";
import { uploadImageDataUrl } from "../_lib/blob.js";
import { deleteImageIfUnused } from "../_lib/db.js";

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;

  if (req.method === "POST") {
    const { dataUrl, thumbDataUrl, mediumDataUrl, previousUrl, eventId } = req.body || {};
    if (!dataUrl) {
      return res.status(400).json({ error: "Kein Bild übermittelt." });
    }

    try {
      const url = await uploadImageDataUrl(dataUrl, { thumbDataUrl, mediumDataUrl });
      if (previousUrl && previousUrl !== url) {
        await deleteImageIfUnused(previousUrl, eventId);
      }
      return res.status(200).json({ url });
    } catch (err) {
      return res.status(400).json({ error: err.message || "Bild konnte nicht hochgeladen werden." });
    }
  }

  if (req.method === "DELETE") {
    const { url, eventId } = req.body || {};
    await deleteImageIfUnused(url, eventId);
    return res.status(200).json({ success: true });
  }

  return res.status(405).json({ error: "Methode nicht erlaubt." });
}
