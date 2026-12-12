import { useState } from "react";
import { api } from "../lib/api.js";
import RichTextEditor, { isEmptyHtml } from "./RichTextEditor.jsx";

function escapeHtml(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function paymentReminderTemplate(eventTitle) {
  return {
    subject: `Zahlungserinnerung: ${eventTitle}`,
    bodyHtml: [
      "<div>Hallo,</div>",
      "<div><br></div>",
      `<div>für <b>${escapeHtml(eventTitle)}</b> ist bei uns noch keine Zahlung eingegangen. Dein Platz ist erst reserviert, sobald deine Zahlung bei uns eingegangen und bestätigt ist.</div>`,
      "<div><br></div>",
      "<div><b>Betrifft:</b> {names}</div>",
      "<div><b>Offener Betrag:</b> {betrag}</div>",
      "<div><br></div>",
      "<div>Hier kannst du bezahlen:</div>",
      "<div>{zahlungslink}</div>",
      "<div><br></div>",
      "<div>Falls du schon bezahlt hast, melde dich bitte kurz bei uns, dann prüfen wir das.</div>",
      "<div><br></div>",
      "<div>Viele Grüße</div>",
    ].join(""),
  };
}

/** Rundmail an Bezahlte oder Unbezahlte. groups: optionale Eingrenzung [[id, Name], …], beim Fasching die Züge. */
export default function BulkEmailForm({ eventId, eventTitle, groups }) {
  const [target, setTarget] = useState("paid");
  const [group, setGroup] = useState("");
  const [subject, setSubject] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");
  const [editorKey, setEditorKey] = useState(0);

  function applyPaymentReminder() {
    const template = paymentReminderTemplate(eventTitle || "unserer Veranstaltung");
    setTarget("unpaid");
    setSubject(template.subject);
    setBodyHtml(template.bodyHtml);
    setEditorKey((key) => key + 1);
  }
  const [status, setStatus] = useState("idle");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setResult(null);
    if (isEmptyHtml(bodyHtml)) {
      setError("Bitte einen Inhalt eingeben.");
      return;
    }
    setStatus("submitting");
    try {
      const res = await api.post("/admin/events", { action: "send-email", eventId, target, busId: group || undefined, subject, bodyHtml });
      setResult(res);
      setStatus("done");
    } catch (err) {
      setError(err.message);
      setStatus("idle");
    }
  }

  return (
    <div className="mt-8 bg-gray-900 border border-gray-800 rounded-lg p-5">
      <h2 className="font-semibold mb-3 text-gray-100">E-Mail an Teilnehmer senden</h2>
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex gap-4 text-sm text-gray-300">
          <label className="flex items-center gap-2">
            <input type="radio" checked={target === "paid"} onChange={() => setTarget("paid")} />
            Fix dabei (bezahlt)
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={target === "unpaid"} onChange={() => setTarget("unpaid")} />
            Noch nicht bezahlt
          </label>
        </div>
        {groups && (
          <select
            aria-label="Zielgruppe"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            className="w-full sm:w-64 border border-gray-700 bg-gray-800 text-gray-100 rounded px-3 py-2 text-sm focus:outline-none focus:border-teal-500"
          >
            <option value="">Alle</option>
            {groups.map(([id, name]) => (
              <option key={id} value={id}>
                Nur {name}
              </option>
            ))}
          </select>
        )}
        <input
          required
          placeholder="Betreff"
          className="w-full border border-gray-700 bg-gray-800 text-gray-100 placeholder-gray-500 rounded px-3 py-2 text-sm focus:outline-none focus:border-teal-500"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        />
        <button
          type="button"
          onClick={applyPaymentReminder}
          className="text-sm text-amber-300 border border-amber-800 rounded px-3 py-1.5 hover:bg-amber-950/40"
        >
          💶 Vorlage: Zahlungserinnerung an alle Unbezahlten
        </button>
        <RichTextEditor
          key={editorKey}
          value={bodyHtml}
          onChange={setBodyHtml}
          placeholder="Inhalt der Nachricht"
          minHeight={140}
        />
        <p className="text-xs text-gray-400 -mt-1">
          Platzhalter: <code>{"{names}"}</code> fügt die betreffenden Namen und Slots ein, <code>{"{betrag}"}</code>{" "}
          den offenen Gesamtbetrag und <code>{"{zahlungslink}"}</code> den Link zur Zahlungsseite. Jede
          E-Mail-Adresse bekommt nur eine Mail: Deckt sie mehrere Anmeldungen ab, werden alle Namen
          aufgelistet, der Betrag gilt für alle zusammen, und gemeinsam angemeldete Personen haben einen
          gemeinsamen Link. Ohne <code>{"{names}"}</code> werden die Namen am Ende der Mail angehängt.
        </p>

        {error && <p className="text-sm text-red-400">{error}</p>}
        {result && (
          <p className="text-sm text-emerald-400">
            Versendet an {result.sent} von {result.total} Personen.
            {result.failed.length > 0 && ` Fehlgeschlagen: ${result.failed.join(", ")}`}
          </p>
        )}

        <button
          type="submit"
          disabled={status === "submitting"}
          className="bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white rounded px-4 py-2 text-sm font-medium shadow-sm shadow-teal-950/30 disabled:opacity-50 active:scale-[0.98] transition-all"
        >
          {status === "submitting" ? "Wird gesendet…" : "Senden"}
        </button>
      </form>
    </div>
  );
}
