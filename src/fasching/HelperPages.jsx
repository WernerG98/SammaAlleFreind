import { useState } from "react";
import { ALL_IN_BAND, bandFor, fullName, ON_SITE_EXTRA, openPayments, seatsLeft, trainById, trainPrice, TRAINS } from "./logic.js";
import { useFasching, useStore } from "./store.jsx";
import { AdultCheck, Band, Card, ErrorText, euro, formatDate, inputClass, smallClass } from "./ui.jsx";

const rowsFor = (state, trainId) =>
  state.bookings
    .flatMap((booking) => booking.persons.filter((p) => p.trains[trainId]).map((person) => ({ booking, person, entry: person.trains[trainId] })))
    .sort((a, b) => fullName(a.person).localeCompare(fullName(b.person), "de"));

function ListRow({ booking, person, entry, trainId, helper, setError }) {
  const { run } = useFasching();
  const [asking, setAsking] = useState(false);
  // Nur die Zahlung abhaken, zu der dieser Zug gehört.
  const payment = entry.state === "open" ? openPayments(booking).find((p) => p.no === entry.pay) : null;
  const band = bandFor(trainId, person);
  const hasBand = Boolean(person.allIn?.sent); // All-Inclusive, Band kam per Post
  const act = async (...args) => {
    setError((await run(...args)).error || "");
    setAsking(false);
  };
  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <span className="flex-1 min-w-0">
          <span className="block text-gray-100 font-medium truncate">{fullName(person)}</span>
          <span className={`text-sm ${entry.state === "paid" ? "text-gray-400" : "text-red-300"}`}>
            {payment ? payment.code : booking.code} · {entry.band ? `abgehakt von ${entry.band.by}` : entry.state === "paid" ? "bezahlt" : `${euro(payment.amount)} offen`}
          </span>
          {entry.state === "paid" && (
            <span className="mt-1 flex items-center gap-2 text-sm text-gray-200">
              <Band color={band.color} /> {band.band}{person.allIn && ", All-Inclusive"}{hasBand && !entry.band && ", hat Band schon"}
            </span>
          )}
        </span>
        {entry.band ? (
          <button type="button" className={smallClass} onClick={() => act("setBand", booking.token, person.id, trainId, false, helper)}>
            Zurücknehmen
          </button>
        ) : entry.state === "paid" ? (
          <button type="button" className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-4 py-3" onClick={() => act("setBand", booking.token, person.id, trainId, true, helper)}>
            {hasBand ? "Ist da" : "Band geben"}
          </button>
        ) : (
          <button type="button" className={`${smallClass} py-3`} onClick={() => setAsking(!asking)}>Bezahlt?</button>
        )}
      </div>
      {asking && payment && (
        <div className="mt-2 rounded-lg border border-gray-700 p-3">
          <p className="text-sm text-gray-300">
            Sind die {euro(payment.amount)} für {payment.code} angekommen? Damit bezahlt: {[...new Set(payment.items.map((i) => fullName(i.person)))].join(", ")}.
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" className={smallClass} onClick={() => act("confirmPayment", booking.token, { by: helper, no: payment.no })}>Ja, ist da</button>
            <button type="button" className={smallClass} onClick={() => setAsking(false)}>Nein</button>
          </div>
        </div>
      )}
    </li>
  );
}

function AddLatecomer({ trainId, helper, setError, onAdded }) {
  const { state, run } = useFasching();
  const [name, setName] = useState({ firstName: "", lastName: "" });
  const [paid, setPaid] = useState(false);
  const [adult, setAdult] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const { token, error } = await run("createBooking", { email: "", people: [{ ...name, trains: [trainId] }] }, helper);
    if (error) return setError(error);
    if (paid) await run("confirmPayment", token, { by: helper, text: "auf dem Handy gesehen" });
    setError("");
    onAdded();
  }
  const price = trainPrice(trainId, state);
  const onSite = price > trainById(trainId).price;
  return (
    <form onSubmit={submit} className="mt-3 rounded-lg border border-gray-700 p-3 space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <input required autoFocus aria-label="Vorname" placeholder="Vorname" className={inputClass} value={name.firstName} onChange={(e) => setName({ ...name, firstName: e.target.value })} />
        <input required aria-label="Nachname" placeholder="Nachname" className={inputClass} value={name.lastName} onChange={(e) => setName({ ...name, lastName: e.target.value })} />
      </div>
      <label className="flex items-center gap-2 text-gray-300">
        <input type="checkbox" className="h-5 w-5 accent-teal-500" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
        {euro(price)} sind schon angekommen
      </label>
      <p className="text-sm text-gray-300">
        Kostet {euro(price)}{onSite && `, davon ${euro(ON_SITE_EXTRA)} Aufschlag, weil online schon zu ist`}. Nur per Handy zahlen lassen, kein Bargeld.
      </p>
      <AdultCheck checked={adult} onChange={setAdult}>Ist mindestens 18, Ausweis gesehen</AdultCheck>
      <button type="submit" className={smallClass}>Auf die Liste setzen</button>
    </form>
  );
}

// Der Name bleibt auf diesem Handy gemerkt.
const HELPER_KEY = "fasching-helfer";
export function rememberedHelper() {
  try {
    return localStorage.getItem(HELPER_KEY) || "";
  } catch {
    return "";
  }
}
function rememberHelper(name) {
  try {
    localStorage.setItem(HELPER_KEY, name);
  } catch {
    // dann gilt er nur bis zum Neuladen
  }
}

export function ListPage() {
  const state = useStore();
  const [trainId, setTrainId] = useState(() => (TRAINS.find((t) => t.date >= state.today) || TRAINS[0]).id);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("alle");
  const [helper, setHelper] = useState(rememberedHelper);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");

  const rows = rowsFor(state, trainId);
  const groups = {
    alle: rows,
    "fehlt noch": rows.filter((r) => r.entry.state === "paid" && !r.entry.band),
    offen: rows.filter((r) => r.entry.state === "open"),
    da: rows.filter((r) => r.entry.band),
  };
  const q = query.trim().toLowerCase();
  const visible = groups[filter].filter((r) => `${fullName(r.person)} ${r.booking.code}`.toLowerCase().includes(q));
  const train = trainById(trainId);
  const unsent = rows.filter((r) => r.person.allIn?.state === "paid" && !r.person.allIn.sent).length;

  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {TRAINS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={t.id === trainId}
            onClick={() => { setTrainId(t.id); setError(""); setAdding(false); }}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm whitespace-nowrap ${t.id === trainId ? "border-teal-500 text-white bg-teal-950/50" : "border-gray-800 text-gray-400"}`}
          >
            <Band id={t.id} /> {t.name}
          </button>
        ))}
      </div>

      <Card>
        <h1 className="text-xl font-bold text-gray-100">{train.name}, {formatDate(train.date)}</h1>
        <p className="text-sm text-gray-400">
          {state.seats[trainId] === null ? `${rows.length} ${rows.length === 1 ? "Platz" : "Plätze"} belegt, keine Grenze eingetragen` : `${rows.length} von ${state.seats[trainId]} Plätzen belegt`}
        </p>
        <ul className="mt-2 space-y-1 text-sm text-gray-200 tabular-nums">
          <li className="flex items-center gap-2"><Band id={trainId} /> {rows.filter((r) => !r.person.allIn).length} × {train.band}, Band hier ausgeben</li>
          <li className="flex items-center gap-2"><Band color={ALL_IN_BAND.color} /> {rows.filter((r) => r.person.allIn).length} × {ALL_IN_BAND.band}, All-Inclusive{unsent > 0 && `, ${unsent} noch nicht verschickt`}</li>
        </ul>
        <p className="mt-3 text-gray-200 tabular-nums">
          <strong className="text-3xl">{groups.da.length}</strong> von {rows.length} da
          {groups.offen.length > 0 && <span className="text-red-300">, {groups.offen.length} noch nicht bezahlt</span>}
        </p>
      </Card>

      <Card>
        <p className="mb-3 text-sm text-gray-400">Mitfahren ab 18. Im Zweifel den Ausweis zeigen lassen.</p>
        <input type="search" aria-label="Name oder Code suchen" placeholder="Name oder Code suchen" className={inputClass} value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="mt-3 flex flex-wrap gap-2">
          {Object.entries(groups).map(([key, list]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className={`rounded-md px-2.5 py-1.5 text-sm ${filter === key ? "bg-gray-700 text-white" : "text-gray-400 hover:text-gray-200"}`}>
              {key} {list.length}
            </button>
          ))}
        </div>
        <div className="mt-2"><ErrorText>{error}</ErrorText></div>
        <ul className="divide-y divide-gray-800">
          {visible.map((r) => <ListRow key={r.person.id + trainId} {...r} {...{ trainId, helper: helper.trim() || "Helfer", setError }} />)}
        </ul>
        {visible.length === 0 && <p className="py-4 text-gray-500">Niemand gefunden.</p>}
        <button type="button" className={`${smallClass} w-full mt-3`} disabled={!adding && seatsLeft(state, trainId) === 0} onClick={() => setAdding(!adding)}>
          {adding ? "Abbrechen" : seatsLeft(state, trainId) === 0 ? "Keine Plätze mehr frei" : "Nachzügler eintragen"}
        </button>
        {adding && <AddLatecomer {...{ trainId, helper: helper.trim() || "Helfer", setError }} onAdded={() => setAdding(false)} />}
      </Card>

      <label className="flex items-center gap-3 text-sm text-gray-400">
        Wer hakt gerade ab?
        <input className={`${inputClass} flex-1`} value={helper} placeholder="Dein Name" onChange={(e) => { setHelper(e.target.value); rememberHelper(e.target.value); }} />
      </label>
    </div>
  );
}
