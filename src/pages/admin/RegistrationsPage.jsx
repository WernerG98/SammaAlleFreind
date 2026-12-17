import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../lib/api.js";
import ConfirmDialog from "../../components/ConfirmDialog.jsx";
import RichTextEditor, { isEmptyHtml } from "../../components/RichTextEditor.jsx";
import { useToast } from "../../components/Toast.jsx";
import BulkEmailForm from "../../components/BulkEmailForm.jsx";
import { downloadCsv } from "../../lib/csv.js";
import { compactButtonClass, buttonClass, compactDangerButtonClass } from "../../components/buttonStyles.js";

function formatDateTime(value) {
  return new Date(value).toLocaleString("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function offerStatusLabel(interest) {
  if (interest.offerStatus === "pending") return `📧 Platz angeboten am ${formatDateTime(interest.offeredAt)}`;
  if (interest.offerStatus === "declined") return "Angebot abgelehnt";
  if (interest.offerStatus === "expired") return "Keine Reaktion auf Angebot";
  return "–";
}

const CANCEL_REASON_LABELS = {
  self: "selbst storniert",
  admin: "von euch entfernt",
  "admin-unpaid": "entfernt, weil unbezahlt",
};

function cancelReasonLabel(reason) {
  return CANCEL_REASON_LABELS[reason] || reason;
}

function CancellationsView({ cancellations, registrations, eventId }) {
  const [query, setQuery] = useState("");
  const showAddress = cancellations.some((c) => c.address);
  const showComments = cancellations.some((c) => c.comment);
  const activeEmails = new Set(registrations.map((r) => r.email.toLowerCase()));

  const filtered = cancellations.filter((c) => {
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) || c.email.toLowerCase().includes(q);
  });

  function exportCsv() {
    const headers = [
      "Vorname",
      "Name",
      "E-Mail",
      "Slot",
      "Bezahlt",
      "Angemeldet am",
      "Abgesagt am",
      "Wie",
      "Wieder angemeldet",
      ...(showAddress ? ["Adresse"] : []),
      ...(showComments ? ["Kommentar"] : []),
    ];
    const rows = filtered.map((c) => [
      c.firstName,
      c.lastName,
      c.email,
      c.busName,
      c.paid ? "Ja" : "Nein",
      formatDateTime(c.registeredAt),
      formatDateTime(c.cancelledAt),
      cancelReasonLabel(c.reason),
      activeEmails.has(c.email.toLowerCase()) ? "Ja" : "Nein",
      ...(showAddress ? [c.address || ""] : []),
      ...(showComments ? [c.comment || ""] : []),
    ]);
    downloadCsv(`abgesagt-${eventId}.csv`, headers, rows);
  }

  const emptyText = cancellations.length === 0 ? "Noch niemand hat abgesagt." : "Keine Treffer für diese Suche.";

  return (
    <>
      <p className="text-sm text-gray-400 mb-4">
        Alle, die selbst storniert haben oder von euch entfernt wurden, mit den Daten ihrer Anmeldung.
      </p>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <input
          type="text"
          placeholder="Suche nach Name oder E-Mail…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full sm:w-72 border border-gray-700 bg-gray-900 text-gray-100 placeholder-gray-500 rounded px-3 py-2 text-sm focus:outline-none focus:border-teal-500"
        />
        <button
          type="button"
          onClick={exportCsv}
          disabled={filtered.length === 0}
          className="border border-gray-700 rounded px-3 py-2 text-sm text-gray-300 hover:bg-gray-800 disabled:opacity-50 whitespace-nowrap"
        >
          ⬇️ CSV exportieren
        </button>
      </div>

      <div className="md:hidden space-y-2">
        {filtered.map((c) => (
          <div key={c.id} className="bg-gray-900 border border-gray-800 rounded-lg p-3 text-sm text-gray-200">
            <p className="font-semibold break-words">
              {c.firstName} {c.lastName}
              {activeEmails.has(c.email.toLowerCase()) && (
                <span className="ml-2 text-xs font-normal text-emerald-400">wieder angemeldet</span>
              )}
            </p>
            <p className="text-xs text-gray-400 break-all">{c.email}</p>
            <p className="text-xs text-gray-400 mt-1">
              Slot: {c.busName || "–"} · Bezahlt: {c.paid ? "Ja" : "Nein"}
            </p>
            <p className="text-xs text-gray-400">Angemeldet: {formatDateTime(c.registeredAt)}</p>
            <p className="text-xs text-gray-300">
              Abgesagt: {formatDateTime(c.cancelledAt)}, {cancelReasonLabel(c.reason)}
            </p>
            {c.address && <p className="mt-2 text-xs text-gray-300">📮 {c.address}</p>}
            {c.comment && (
              <p className="mt-2 text-xs whitespace-pre-wrap text-gray-300 bg-gray-800/60 rounded p-2">{c.comment}</p>
            )}
          </div>
        ))}
        {filtered.length === 0 && <p className="text-gray-400 py-4">{emptyText}</p>}
      </div>

      <div className="hidden md:block bg-gray-900 border border-gray-800 rounded-lg overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead className="bg-gray-800 text-left text-gray-500">
            <tr>
              <th className="px-4 py-2 font-semibold">Name</th>
              <th className="px-4 py-2 font-semibold">E-Mail</th>
              <th className="px-4 py-2 font-semibold">Slot</th>
              <th className="px-4 py-2 font-semibold">Bezahlt</th>
              <th className="px-4 py-2 font-semibold">Angemeldet</th>
              <th className="px-4 py-2 font-semibold">Abgesagt</th>
              <th className="px-4 py-2 font-semibold">Wie</th>
              {showAddress && <th className="px-4 py-2 font-semibold">Adresse</th>}
              {showComments && <th className="px-4 py-2 font-semibold">Kommentar</th>}
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => (
              <tr key={c.id} className="border-t border-gray-800 text-gray-200">
                <td className="px-4 py-2">
                  {c.firstName} {c.lastName}
                  {activeEmails.has(c.email.toLowerCase()) && (
                    <span className="block text-xs text-emerald-400">wieder angemeldet</span>
                  )}
                </td>
                <td className="px-4 py-2">{c.email}</td>
                <td className="px-4 py-2 text-gray-400">{c.busName || "–"}</td>
                <td className="px-4 py-2">{c.paid ? "Ja" : "Nein"}</td>
                <td className="px-4 py-2 whitespace-nowrap text-xs text-gray-400">{formatDateTime(c.registeredAt)}</td>
                <td className="px-4 py-2 whitespace-nowrap text-xs text-gray-300">{formatDateTime(c.cancelledAt)}</td>
                <td className="px-4 py-2 text-xs text-gray-400">{cancelReasonLabel(c.reason)}</td>
                {showAddress && (
                  <td className="px-4 py-2 max-w-[220px] text-gray-300">
                    {c.address || <span className="text-gray-600">–</span>}
                  </td>
                )}
                {showComments && (
                  <td className="px-4 py-2 max-w-[220px] whitespace-pre-wrap text-gray-300">
                    {c.comment || <span className="text-gray-600">–</span>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="text-gray-500 px-4 py-6">{emptyText}</p>}
      </div>
    </>
  );
}

function AssignBusControl({ busStats, assigning, onAssign }) {
  const [selected, setSelected] = useState("");
  // Admins dürfen in jeden Slot zuweisen: auch in noch nicht öffentlich buchbare und,
  // nach Rückfrage, in volle (Überbuchung).
  if (busStats.length === 0) {
    return <span className="text-xs text-gray-400">Kein Slot vorhanden</span>;
  }

  return (
    <div className="flex items-center gap-1">
      <select
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
        disabled={assigning}
        className="border border-gray-700 bg-gray-800 text-gray-100 rounded px-2 py-1 text-xs focus:outline-none focus:border-teal-500 disabled:opacity-50"
      >
        <option value="">Slot wählen…</option>
        {busStats.map((b) => (
          <option key={b.id} value={b.id}>
            {b.full ? "⚠ " : b.enabled ? "" : "⏳ "}
            {b.name} (
            {b.capacity === null
              ? "unbegrenzt"
              : b.full
                ? `voll, ${b.registeredCount}/${b.capacity} - überbuchen`
                : `${b.capacity - b.registeredCount} frei`}
            )
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={!selected || assigning}
        onClick={() => onAssign(selected)}
        className={compactButtonClass}
      >
        {assigning ? "…" : "Zuweisen"}
      </button>
    </div>
  );
}

function InterestEmailForm({ eventId, buses, collectInterest }) {
  const [busId, setBusId] = useState("all");
  const [subject, setSubject] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");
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
      const res = await api.post("/admin/events", {
        action: "send-email",
        eventId,
        target: "interested",
        busId: busId === "all" ? undefined : busId,
        subject,
        bodyHtml,
      });
      setResult(res);
      setStatus("done");
    } catch (err) {
      setError(err.message);
      setStatus("idle");
    }
  }

  return (
    <div className="mt-8 bg-gray-900 border border-gray-800 rounded-lg p-5">
      <h2 className="font-semibold mb-3 text-gray-100">{collectInterest ? "Rundmail an alle, die dabei wären" : "Rundmail an alle auf der Warteliste senden"}</h2>
      <form onSubmit={handleSubmit} className="space-y-3">
        {buses.length > 0 && (
          <div>
            <label className="block text-sm font-medium mb-1 text-gray-300">Zielgruppe</label>
            <select
              value={busId}
              onChange={(e) => setBusId(e.target.value)}
              className="w-full sm:w-64 border border-gray-700 bg-gray-800 text-gray-100 rounded px-3 py-2 text-sm focus:outline-none focus:border-teal-500"
            >
              <option value="all">{collectInterest ? "Alle Vorgemerkten" : "Alle auf der Warteliste"}</option>
              {buses.map((bus) => (
                <option key={bus.id} value={bus.id}>
                  Nur "{bus.name}"
                </option>
              ))}
            </select>
          </div>
        )}
        <input
          required
          placeholder="Betreff"
          className="w-full border border-gray-700 bg-gray-800 text-gray-100 placeholder-gray-500 rounded px-3 py-2 text-sm focus:outline-none focus:border-teal-500"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        />
        <RichTextEditor value={bodyHtml} onChange={setBodyHtml} placeholder="Inhalt der Nachricht" minHeight={140} />

        {error && <p className="text-sm text-red-400">{error}</p>}
        {result && (
          <p className="text-sm text-emerald-400">
            Versendet an {result.sent} von {result.total} {collectInterest ? "vorgemerkten Personen" : "Personen auf der Warteliste"}.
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

export default function RegistrationsPage() {
  const { id } = useParams();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [buses, setBuses] = useState([]);
  const [event, setEvent] = useState(null);
  const [error, setError] = useState("");
  const [pendingId, setPendingId] = useState(null);
  const [toRemove, setToRemove] = useState(null);
  const [bulkRemoveStep, setBulkRemoveStep] = useState(0);
  const [bulkRemoveMode, setBulkRemoveMode] = useState("all");
  const [bulkRemoving, setBulkRemoving] = useState(false);
  const [busFilter, setBusFilter] = useState("all");
  const [overbookRequest, setOverbookRequest] = useState(null);
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const [interestSearch, setInterestSearch] = useState("");
  const [interestSortField, setInterestSortField] = useState("name");
  const [interestSortDir, setInterestSortDir] = useState("asc");

  function load() {
    api
      .get(`/admin/registrations?eventId=${id}`)
      .then(setData)
      .catch((err) => setError(err.message));
    api
      .get(`/admin/events/${id}`)
      .then((ev) => {
        setBuses(ev.buses);
        setEvent(ev);
      })
      .catch(() => {});
  }

  useEffect(load, [id]);

  const registrations = data?.registrations || [];
  const interests = data?.interests || [];
  const cancellations = data?.cancellations || [];
  const showComments = Boolean(event?.commentsEnabled) || registrations.some((r) => r.comment);
  const showAddress = Boolean(event?.addressRequired) || registrations.some((r) => r.address);

  const busStats = useMemo(() => {
    return buses.map((bus) => {
      const registeredCount = registrations.filter((r) => r.busId === bus.id).length;
      return { ...bus, registeredCount, full: bus.capacity !== null && registeredCount >= bus.capacity };
    });
  }, [buses, registrations]);

  function sortValue(reg, field) {
    switch (field) {
      case "name":
        return `${reg.firstName} ${reg.lastName}`.toLowerCase();
      case "email":
        return reg.email.toLowerCase();
      case "bus":
        return reg.bus?.name?.toLowerCase() || "";
      case "newsletter":
        return reg.newsletterOptIn ? 1 : 0;
      case "paid":
        return reg.paid ? 1 : 0;
      case "createdAt":
        return new Date(reg.createdAt).getTime();
      default:
        return "";
    }
  }

  function toggleSort(field) {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  }

  function SortHeader({ field, children }) {
    const active = sortField === field;
    return (
      <th className="px-4 py-2">
        <button
          type="button"
          onClick={() => toggleSort(field)}
          className={`flex items-center gap-1 font-semibold ${active ? "text-gray-100" : "text-gray-500"}`}
        >
          {children}
          <span className="text-xs">{active ? (sortDir === "asc" ? "▲" : "▼") : "↕"}</span>
        </button>
      </th>
    );
  }

  function interestSortValue(int, field) {
    switch (field) {
      case "email":
        return int.email.toLowerCase();
      case "createdAt":
        return new Date(int.createdAt).getTime();
      case "name":
      default:
        return `${int.firstName} ${int.lastName}`.toLowerCase();
    }
  }

  function toggleInterestSort(field) {
    if (interestSortField === field) {
      setInterestSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setInterestSortField(field);
      setInterestSortDir("asc");
    }
  }

  function InterestSortHeader({ field, children }) {
    const active = interestSortField === field;
    return (
      <th className="px-4 py-2">
        <button
          type="button"
          onClick={() => toggleInterestSort(field)}
          className={`flex items-center gap-1 font-semibold ${active ? "text-gray-100" : "text-gray-500"}`}
        >
          {children}
          <span className="text-xs">{active ? (interestSortDir === "asc" ? "▲" : "▼") : "↕"}</span>
        </button>
      </th>
    );
  }

  const filteredRegistrations = registrations
    .filter((r) => busFilter === "all" || r.busId === busFilter)
    .filter((r) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return `${r.firstName} ${r.lastName}`.toLowerCase().includes(q) || r.email.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const va = sortValue(a, sortField);
      const vb = sortValue(b, sortField);
      const cmp = va < vb ? -1 : va > vb ? 1 : 0;
      return sortDir === "asc" ? cmp : -cmp;
    });

  const filteredInterests = interests
    .filter((int) => {
      if (!interestSearch.trim()) return true;
      const q = interestSearch.trim().toLowerCase();
      return `${int.firstName} ${int.lastName}`.toLowerCase().includes(q) || int.email.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const va = interestSortValue(a, interestSortField);
      const vb = interestSortValue(b, interestSortField);
      const cmp = va < vb ? -1 : va > vb ? 1 : 0;
      return interestSortDir === "asc" ? cmp : -cmp;
    });

  async function togglePaid(reg) {
    setError("");
    setPendingId(reg.id);
    try {
      await api.post(`/admin/registrations/${reg.id}`, { paid: !reg.paid });
      toast(reg.paid ? "Als unbezahlt markiert." : "Als bezahlt markiert!");
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setPendingId(null);
    }
  }

  async function changeBus(reg, newBusId, overbook = false) {
    if (newBusId === reg.busId) return;
    const target = busStats.find((b) => b.id === newBusId);
    if (target?.full && !overbook) {
      setOverbookRequest({ kind: "move", item: reg, busId: newBusId, bus: target });
      return;
    }
    setError("");
    setPendingId(reg.id);
    try {
      await api.post(`/admin/registrations/${reg.id}`, { busId: newBusId, overbook: overbook || undefined });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setPendingId(null);
    }
  }

  async function assignBus(interest, busId, overbook = false) {
    const target = busStats.find((b) => b.id === busId);
    if (target?.full && !overbook) {
      setOverbookRequest({ kind: "assign", item: interest, busId, bus: target });
      return;
    }
    setError("");
    setPendingId(interest.id);
    try {
      await api.post(`/admin/registrations/${interest.id}`, { busId, overbook: overbook || undefined });
      toast(`${interest.firstName} ${interest.lastName} zugewiesen und per E-Mail benachrichtigt.`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setPendingId(null);
    }
  }

  async function confirmOverbook() {
    const request = overbookRequest;
    if (!request) return;
    setOverbookRequest(null);
    if (request.kind === "move") {
      await changeBus(request.item, request.busId, true);
    } else {
      await assignBus(request.item, request.busId, true);
    }
  }

  function exportCsv() {
    const headers = [
      "Vorname",
      "Name",
      "E-Mail",
      "Slot",
      "Newsletter",
      "Bezahlt",
      "Angemeldet am",
      ...(showAddress ? ["Adresse"] : []),
      ...(showComments ? ["Kommentar"] : []),
    ];
    const rows = filteredRegistrations.map((r) => [
      r.firstName,
      r.lastName,
      r.email,
      r.bus?.name || "",
      r.newsletterOptIn ? "Ja" : "Nein",
      r.paid ? "Ja" : "Nein",
      new Date(r.createdAt).toLocaleDateString("de-DE"),
      ...(showAddress ? [r.address || ""] : []),
      ...(showComments ? [r.comment || ""] : []),
    ]);
    downloadCsv(`anmeldungen-${id}.csv`, headers, rows);
  }

  async function confirmRemove() {
    if (!toRemove) return;
    setError("");
    setPendingId(toRemove.id);
    try {
      await api.delete(`/admin/registrations/${toRemove.id}`);
      toast(`${toRemove.label} entfernt.`);
      setToRemove(null);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setPendingId(null);
    }
  }

  async function confirmBulkRemove() {
    setError("");
    setBulkRemoving(true);
    try {
      const query = bulkRemoveMode === "unpaid" ? `eventId=${id}&unpaidOnly=1` : `eventId=${id}`;
      await api.delete(`/admin/registrations?${query}`);
      toast(bulkRemoveMode === "unpaid" ? "Unbezahlte Anmeldungen entfernt." : "Alle Anmeldungen entfernt.");
      setBulkRemoveStep(0);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBulkRemoving(false);
    }
  }

  const waitlistLabel = event?.collectInterest ? "Wer wär dabei" : "Warteliste";
  const onWaitlist = busFilter === "waitlist";
  const onCancellations = busFilter === "cancelled";

  return (
    <div>
      <Link to="/admin" className={buttonClass}>
        ← Zurück zur Übersicht
      </Link>
      <h1 className="text-2xl font-bold mt-2 mb-6 text-gray-100">
        {onCancellations
          ? `Abgesagt (${cancellations.length})`
          : onWaitlist
            ? `${waitlistLabel} (${interests.length})`
            : `Anmeldungen (${registrations.length})`}
      </h1>

      {error && <p className="text-red-400 mb-4">{error}</p>}

      <div className="flex flex-wrap gap-2 mb-4">
        <button
          type="button"
          onClick={() => setBusFilter("all")}
          className={`text-xs px-3 py-1.5 rounded-full border ${
            busFilter === "all"
              ? "bg-teal-600 text-white border-teal-600"
              : "bg-gray-900 text-gray-300 border-gray-700"
          }`}
        >
          Alle
        </button>
        {busStats.map((bus) => (
          <button
            type="button"
            key={bus.id}
            onClick={() => setBusFilter(bus.id)}
            className={`text-xs px-3 py-1.5 rounded-full border flex items-center gap-1 ${
              busFilter === bus.id
                ? "bg-teal-600 text-white border-teal-600"
                : bus.capacity !== null && bus.registeredCount > bus.capacity
                  ? "bg-amber-950/40 text-amber-300 border-amber-700"
                  : bus.full || !bus.enabled
                    ? "bg-gray-800 text-gray-400 border-gray-700"
                    : "bg-gray-900 text-gray-300 border-gray-700"
            }`}
          >
            {(bus.full || !bus.enabled) && <span aria-hidden="true">{bus.enabled ? "🔒" : "⏳"}</span>}
            {bus.name} ({bus.registeredCount}/{bus.capacity ?? "∞"})
            {bus.capacity !== null && bus.registeredCount > bus.capacity && (
              <span className="font-semibold">überbucht</span>
            )}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setBusFilter("waitlist")}
          className={`text-xs px-3 py-1.5 rounded-full border flex items-center gap-1 ${
            onWaitlist
              ? "bg-teal-600 text-white border-teal-600"
              : "bg-gray-900 text-gray-300 border-gray-700"
          }`}
        >
          <span aria-hidden="true">✋</span>
          {waitlistLabel} ({interests.length})
        </button>
        <button
          type="button"
          onClick={() => setBusFilter("cancelled")}
          className={`text-xs px-3 py-1.5 rounded-full border flex items-center gap-1 ${
            onCancellations
              ? "bg-teal-600 text-white border-teal-600"
              : "bg-gray-900 text-gray-300 border-gray-700"
          }`}
        >
          <span aria-hidden="true">↩️</span>
          Abgesagt ({cancellations.length})
        </button>
      </div>

      {onCancellations ? (
        <CancellationsView cancellations={cancellations} registrations={registrations} eventId={id} />
      ) : onWaitlist ? (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <input
              type="text"
              placeholder="Suche nach Name oder E-Mail…"
              value={interestSearch}
              onChange={(e) => setInterestSearch(e.target.value)}
              className="w-full sm:w-72 border border-gray-700 bg-gray-900 text-gray-100 placeholder-gray-500 rounded px-3 py-2 text-sm focus:outline-none focus:border-teal-500"
            />
          </div>

          <div className="md:hidden space-y-2">
            {filteredInterests.map((int) => (
              <div key={int.id} className="bg-gray-900 border border-gray-800 rounded-lg p-3 text-sm text-gray-200">
                <p className="font-semibold break-words">
                  {int.firstName} {int.lastName}
                </p>
                <p className="text-xs text-gray-400 break-all">{int.email}</p>
                <p className="text-xs text-gray-400 mt-1">Slot: {int.bus?.name || "Allgemein"}</p>
                <p className="text-xs text-gray-400">Eingetragen: {formatDateTime(int.createdAt)}</p>
                {!event?.collectInterest && int.offerStatus && (
                  <p className="text-xs text-amber-300">{offerStatusLabel(int)}</p>
                )}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  {busStats.length > 0 ? (
                    <AssignBusControl
                      busStats={busStats}
                      assigning={pendingId === int.id}
                      onAssign={(busId) => assignBus(int, busId)}
                    />
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    disabled={pendingId === int.id}
                    onClick={() => setToRemove({ id: int.id, label: `${int.firstName} ${int.lastName}` })}
                    className={compactDangerButtonClass}
                  >
                    Entfernen
                  </button>
                </div>
              </div>
            ))}
            {filteredInterests.length === 0 && (
              <p className="text-gray-400 py-4">
                {interests.length === 0 ? "Noch niemand auf dieser Liste." : "Keine Treffer für diese Suche."}
              </p>
            )}
          </div>

          <div className="hidden md:block bg-gray-900 border border-gray-800 rounded-lg overflow-x-auto">
            <table className="w-full text-sm min-w-[420px]">
              <thead className="bg-gray-800 text-left">
                <tr>
                  <InterestSortHeader field="name">Name</InterestSortHeader>
                  <InterestSortHeader field="email">E-Mail</InterestSortHeader>
                  <th className="px-4 py-2 text-left font-semibold text-gray-500">Slot</th>
                  <InterestSortHeader field="createdAt">Eingetragen</InterestSortHeader>
                  {!event?.collectInterest && (
                    <th className="px-4 py-2 text-left font-semibold text-gray-500">Nachrücken</th>
                  )}
                  {busStats.length > 0 && (
                    <th className="px-4 py-2 text-left font-semibold text-gray-500">Bus zuweisen</th>
                  )}
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {filteredInterests.map((int) => (
                  <tr key={int.id} className="border-t border-gray-800 text-gray-200">
                    <td className="px-4 py-2">
                      {int.firstName} {int.lastName}
                    </td>
                    <td className="px-4 py-2">{int.email}</td>
                    <td className="px-4 py-2 text-gray-400">{int.bus?.name || "Allgemein"}</td>
                    <td className="px-4 py-2 whitespace-nowrap text-xs text-gray-400">{formatDateTime(int.createdAt)}</td>
                    {!event?.collectInterest && (
                      <td className="px-4 py-2 text-xs text-gray-400">{offerStatusLabel(int)}</td>
                    )}
                    {busStats.length > 0 && (
                      <td className="px-4 py-2">
                        <AssignBusControl
                          busStats={busStats}
                          assigning={pendingId === int.id}
                          onAssign={(busId) => assignBus(int, busId)}
                        />
                      </td>
                    )}
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        disabled={pendingId === int.id}
                        onClick={() => setToRemove({ id: int.id, label: `${int.firstName} ${int.lastName}` })}
                        className={compactDangerButtonClass}
                      >
                        Entfernen
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredInterests.length === 0 && (
              <p className="text-gray-500 px-4 py-6">
                {interests.length === 0 ? "Noch niemand auf dieser Liste." : "Keine Treffer für diese Suche."}
              </p>
            )}
          </div>

          {interests.length > 0 && (
            <InterestEmailForm eventId={id} buses={buses} collectInterest={Boolean(event?.collectInterest)} />
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <input
              type="text"
              placeholder="Suche nach Name oder E-Mail…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full sm:w-72 border border-gray-700 bg-gray-900 text-gray-100 placeholder-gray-500 rounded px-3 py-2 text-sm focus:outline-none focus:border-teal-500"
            />
            <button
              type="button"
              onClick={exportCsv}
              disabled={filteredRegistrations.length === 0}
              className="border border-gray-700 rounded px-3 py-2 text-sm text-gray-300 hover:bg-gray-800 disabled:opacity-50 whitespace-nowrap"
            >
              ⬇️ CSV exportieren
            </button>
            <button
              type="button"
              onClick={() => {
                setBulkRemoveMode("unpaid");
                setBulkRemoveStep(1);
              }}
              disabled={registrations.filter((r) => !r.paid).length === 0}
              className="border border-amber-800 rounded px-3 py-2 text-sm text-amber-400 hover:bg-amber-950/40 disabled:opacity-50 whitespace-nowrap"
            >
              🗑️ Alle unbezahlten entfernen
            </button>
            <button
              type="button"
              onClick={() => {
                setBulkRemoveMode("all");
                setBulkRemoveStep(1);
              }}
              disabled={registrations.length === 0}
              className="border border-red-800 rounded px-3 py-2 text-sm text-red-400 hover:bg-red-950/40 disabled:opacity-50 whitespace-nowrap"
            >
              🗑️ Alle Anmeldungen entfernen
            </button>
          </div>

          <div className="md:hidden space-y-2">
            <div className="flex gap-2">
              <select
                value={sortField}
                onChange={(e) => {
                  setSortField(e.target.value);
                  setSortDir("asc");
                }}
                className="flex-1 min-w-0 border border-gray-700 bg-gray-900 text-gray-100 rounded px-3 py-2 text-sm focus:outline-none focus:border-teal-500"
              >
                <option value="name">Sortieren: Name</option>
                <option value="email">Sortieren: E-Mail</option>
                <option value="bus">Sortieren: Slot</option>
                <option value="newsletter">Sortieren: Newsletter</option>
                <option value="paid">Sortieren: Bezahlt</option>
                <option value="createdAt">Sortieren: Angemeldet am</option>
              </select>
              <button
                type="button"
                onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
                className="border border-gray-700 rounded px-3 py-2 text-sm text-gray-300 hover:bg-gray-800"
              >
                {sortDir === "asc" ? "▲" : "▼"}
              </button>
            </div>
            {filteredRegistrations.map((reg) => (
              <div key={reg.id} className="bg-gray-900 border border-gray-800 rounded-lg p-3 text-sm text-gray-200">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold break-words">
                      {reg.firstName} {reg.lastName}
                    </p>
                    <p className="text-xs text-gray-400 break-all">{reg.email}</p>
                  </div>
                  <label className="flex shrink-0 items-center gap-2 text-xs text-gray-300">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={reg.paid}
                      disabled={pendingId === reg.id}
                      onChange={() => togglePaid(reg)}
                    />
                    Bezahlt
                  </label>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select
                    className="border border-gray-700 bg-gray-800 text-gray-100 rounded px-2 py-1.5 text-xs focus:outline-none focus:border-teal-500"
                    value={reg.busId}
                    disabled={pendingId === reg.id}
                    onChange={(e) => changeBus(reg, e.target.value)}
                  >
                    {buses.map((bus) => (
                      <option key={bus.id} value={bus.id}>
                        {bus.name}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-gray-400">Newsletter: {reg.newsletterOptIn ? "Ja" : "Nein"}</span>
                  <span className="w-full text-xs text-gray-400">Angemeldet: {formatDateTime(reg.createdAt)}</span>
                  <button
                    type="button"
                    disabled={pendingId === reg.id}
                    onClick={() => setToRemove({ id: reg.id, label: `${reg.firstName} ${reg.lastName}`, isRegistration: true })}
                    className={`${compactDangerButtonClass} ml-auto`}
                  >
                    Entfernen
                  </button>
                </div>
                {showAddress && <p className="mt-2 text-xs text-gray-300">📮 {reg.address || "keine Adresse"}</p>}
                {showComments && reg.comment && (
                  <p className="mt-2 text-xs whitespace-pre-wrap text-gray-300 bg-gray-800/60 rounded p-2">
                    {reg.comment}
                  </p>
                )}
              </div>
            ))}
            {filteredRegistrations.length === 0 && (
              <p className="text-gray-400 py-4">Keine Anmeldungen in dieser Auswahl.</p>
            )}
          </div>

          <div className="hidden md:block bg-gray-900 border border-gray-800 rounded-lg overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead className="bg-gray-800 text-left">
                <tr>
                  <SortHeader field="name">Name</SortHeader>
                  <SortHeader field="email">E-Mail</SortHeader>
                  <SortHeader field="bus">Slot</SortHeader>
                  <SortHeader field="newsletter">Newsletter</SortHeader>
                  <SortHeader field="paid">Bezahlt</SortHeader>
                  <SortHeader field="createdAt">Angemeldet</SortHeader>
                  {showAddress && <th className="px-4 py-2 text-left font-semibold text-gray-500">Adresse</th>}
                  {showComments && <th className="px-4 py-2 text-left font-semibold text-gray-500">Kommentar</th>}
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {filteredRegistrations.map((reg) => (
                  <tr key={reg.id} className="border-t border-gray-800 text-gray-200">
                    <td className="px-4 py-2">
                      {reg.firstName} {reg.lastName}
                    </td>
                    <td className="px-4 py-2">{reg.email}</td>
                    <td className="px-4 py-2">
                      <select
                        className="border border-gray-700 bg-gray-800 text-gray-100 rounded px-2 py-1 text-xs focus:outline-none focus:border-teal-500"
                        value={reg.busId}
                        disabled={pendingId === reg.id}
                        onChange={(e) => changeBus(reg, e.target.value)}
                      >
                        {buses.map((bus) => (
                          <option key={bus.id} value={bus.id}>
                            {bus.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-2">{reg.newsletterOptIn ? "Ja" : "Nein"}</td>
                    <td className="px-4 py-2">
                      <input
                        type="checkbox"
                        checked={reg.paid}
                        disabled={pendingId === reg.id}
                        onChange={() => togglePaid(reg)}
                      />
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap text-xs text-gray-400">{formatDateTime(reg.createdAt)}</td>
                    {showAddress && (
                      <td className="px-4 py-2 max-w-[220px] text-gray-300">
                        {reg.address || <span className="text-gray-600">–</span>}
                      </td>
                    )}
                    {showComments && (
                      <td className="px-4 py-2 max-w-[220px] whitespace-pre-wrap text-gray-300">
                        {reg.comment || <span className="text-gray-600">–</span>}
                      </td>
                    )}
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        disabled={pendingId === reg.id}
                        onClick={() => setToRemove({ id: reg.id, label: `${reg.firstName} ${reg.lastName}`, isRegistration: true })}
                        className={compactDangerButtonClass}
                      >
                        Entfernen
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredRegistrations.length === 0 && (
              <p className="text-gray-500 px-4 py-6">Keine Anmeldungen in dieser Auswahl.</p>
            )}
          </div>

          {registrations.length > 0 && <BulkEmailForm eventId={id} eventTitle={event?.title} />}
        </>
      )}

      <ConfirmDialog
        open={!!overbookRequest}
        title="Slot überbuchen?"
        message={
          overbookRequest
            ? `${overbookRequest.item.firstName} ${overbookRequest.item.lastName} wird ${overbookRequest.kind === "move" ? "nach" : "in"} "${overbookRequest.bus.name}" ${overbookRequest.kind === "move" ? "verschoben" : "zugewiesen"}. Der Slot ist schon voll (${overbookRequest.bus.registeredCount} von ${overbookRequest.bus.capacity}) und hat danach ${overbookRequest.bus.registeredCount + 1} Personen. Auf der Seite für Besucher bleibt er einfach "ausgebucht". Die Person bekommt eine E-Mail.`
            : ""
        }
        confirmLabel={overbookRequest?.kind === "move" ? "Trotzdem verschieben" : "Trotzdem zuweisen"}
        onConfirm={confirmOverbook}
        onCancel={() => setOverbookRequest(null)}
      />

      <ConfirmDialog
        open={!!toRemove}
        title="Person entfernen?"
        message={`${toRemove?.label} wird entfernt und erhält eine Info-E-Mail darüber. Das kann nicht rückgängig gemacht werden.${toRemove?.isRegistration ? ' Unter "Abgesagt" bleibt die Person sichtbar.' : ""}`}
        onConfirm={confirmRemove}
        onCancel={() => setToRemove(null)}
      />

      <ConfirmDialog
        open={bulkRemoveStep === 1}
        title={
          bulkRemoveMode === "unpaid"
            ? "Wirklich alle unbezahlten Anmeldungen entfernen?"
            : "Wirklich ALLE Anmeldungen entfernen?"
        }
        message={
          bulkRemoveMode === "unpaid"
            ? `Alle ${registrations.filter((r) => !r.paid).length} unbezahlten Anmeldungen für diese Veranstaltung werden entfernt, jede Person erhält eine Info-E-Mail darüber.`
            : `Alle ${registrations.length} Anmeldungen für diese Veranstaltung werden entfernt, jede Person erhält eine Info-E-Mail darüber.`
        }
        confirmLabel="Weiter"
        onConfirm={() => setBulkRemoveStep(2)}
        onCancel={() => setBulkRemoveStep(0)}
      />

      <ConfirmDialog
        open={bulkRemoveStep === 2}
        title="Bist du dir wirklich sicher?"
        message={
          bulkRemoveMode === "unpaid"
            ? 'Das kann nicht rückgängig gemacht werden. Alle unbezahlten Anmeldungen für diese Veranstaltung werden entfernt und stehen danach nur noch unter "Abgesagt".'
            : 'Das kann nicht rückgängig gemacht werden. Alle Anmeldungen für diese Veranstaltung werden entfernt und stehen danach nur noch unter "Abgesagt".'
        }
        confirmLabel={bulkRemoving ? "Wird entfernt…" : "Endgültig entfernen"}
        confirmDisabled={bulkRemoving}
        onConfirm={confirmBulkRemove}
        onCancel={() => setBulkRemoveStep(0)}
      />
    </div>
  );
}
