import { useState } from "react";
import { Link } from "react-router-dom";
import ConfirmDialog from "../components/ConfirmDialog.jsx";
import { ALL_IN_BAND, bandFor, bandsToSend, bookingDue, fullName, ON_SITE_EXTRA, openPayments, seatsLeft, seatsTaken, trainById, trainPrice, TRAINS, waitingPayments } from "./logic.js";
import { useFasching, useStore } from "./store.jsx";
import { AdultCheck, Band, Card, ErrorText, euro, formatDate, inputClass, LinkRow, smallClass } from "./ui.jsx";

const rowsFor = (state, trainId) =>
  state.bookings
    .flatMap((booking) => booking.persons.filter((p) => p.trains[trainId]).map((person) => ({ booking, person, entry: person.trains[trainId] })))
    .sort((a, b) => fullName(a.person).localeCompare(fullName(b.person), "de"));

function ListRow({ booking, person, entry, trainId, helper, setError }) {
  const { run } = useFasching();
  const [asking, setAsking] = useState(false);
  // Nur die Zahlung abhaken, zu der dieser Zug gehört. Ist noch keine angekündigt, gilt die ganze Anmeldung.
  const payment = openPayments(booking).find((p) => p.no === entry.pay);
  const due = payment ? payment.amount : bookingDue(booking);
  const code = payment ? payment.code : booking.code;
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
            {entry.state === "paid" ? booking.code : code} · {entry.band ? `abgehakt von ${entry.band.by}` : entry.state === "paid" ? "bezahlt" : `${euro(due)} offen`}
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
          <button type="button" className={`${smallClass} py-3`} onClick={() => setAsking(!asking)}>Abhaken</button>
        )}
      </div>
      {asking && (
        <div className="mt-2 rounded-lg border border-gray-700 p-3">
          <p className="text-sm text-gray-300">
            Sind die {euro(due)} für {code} angekommen?
            {payment ? ` Damit bezahlt: ${[...new Set(payment.items.map((i) => fullName(i.person)))].join(", ")}.` : " Das gilt für die ganze Anmeldung."}
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" className={smallClass} onClick={() => act("confirmPayment", booking.token, { by: helper, no: payment?.no, text: payment ? undefined : `${euro(due)} von Hand abgehakt` })}>Ja, ist da</button>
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
    const { token, error } = await run("createBooking", { email: "", adult, people: [{ ...name, trains: [trainId] }] }, helper);
    if (error) return setError(error);
    if (paid) await run("confirmPayment", token, { by: helper, text: "Zahlung auf dem Handy gesehen" });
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
function rememberedHelper() {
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

function WaitingRow({ booking, payment }) {
  const { run } = useFasching();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const amount = euro(payment.amount);
  const what = [...new Set(payment.items.map(({ trainId, person }) => (!trainId ? "All-Inclusive" : person.trains[trainId].pack ? null : trainById(trainId).name)).filter(Boolean))].join(", ");
  const confirm = async () => setError((await run("confirmPayment", booking.token, { by: rememberedHelper().trim() || "Helfer", no: payment.no })).error || "");
  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <span className="flex-1 min-w-0 text-gray-100">
          <strong className="text-lg">{payment.code}</strong> · {amount}
          <span className="block text-sm text-gray-400">{[...new Set(payment.items.map((i) => fullName(i.person)))].join(", ")} per {payment.method}</span>
          <span className="block text-sm text-gray-400">{what}</span>
        </span>
        {!asking && <button type="button" className={smallClass} onClick={() => setAsking(true)}>Geld ist da</button>}
      </div>
      {asking && (
        <div className="mt-2 flex items-center gap-2">
          <span className="flex-1 text-sm text-gray-300">{payment.code} mit {amount} gesehen?</span>
          <button type="button" className={smallClass} onClick={confirm}>Ja, abhaken</button>
          <button type="button" className={smallClass} onClick={() => setAsking(false)}>Nein</button>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

/** Plätze je Zug. Solange nichts drinsteht, kann sich jeder anmelden. */
function SeatsCard() {
  const { state, run } = useFasching();
  const [seats, setSeats] = useState(() => Object.fromEntries(TRAINS.map((t) => [t.id, state.seats[t.id] ?? ""])));
  const [message, setMessage] = useState({});
  const missing = TRAINS.some((t) => state.seats[t.id] === null);
  async function submit(e) {
    e.preventDefault();
    const { error } = await run("setSeats", seats);
    setMessage(error ? { error } : { done: "Gespeichert." });
  }
  return (
    <Card title="Plätze je Zug">
      {missing && <p className="mb-3 text-sm text-amber-300">Wo nichts steht, gibt es keine Grenze.</p>}
      <form onSubmit={submit} className="space-y-2">
        {TRAINS.map((t) => (
          <label key={t.id} className="flex items-center gap-3 text-gray-200">
            <Band id={t.id} />
            <span className="flex-1">{t.name}<span className="block text-sm text-gray-400">{seatsTaken(state, t.id)} belegt</span></span>
            <input type="number" min="0" inputMode="numeric" placeholder="keine Grenze" className={`${inputClass} max-w-[9rem]`} value={seats[t.id]} onChange={(e) => { setSeats({ ...seats, [t.id]: e.target.value }); setMessage({}); }} />
          </label>
        ))}
        <button type="submit" className={smallClass}>Plätze speichern</button>
        {message.done && <span role="status" className="ml-3 text-sm text-gray-300">{message.done}</span>}
        <ErrorText>{message.error}</ErrorText>
      </form>
    </Card>
  );
}

function RemoveCard() {
  const { state, run } = useFasching();
  const [token, setToken] = useState("");
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const booking = state.bookings.find((b) => b.token === token);
  if (!state.bookings.length) return null;
  const label = (b) => [b.code, b.persons.map(fullName).join(", "), b.email].filter(Boolean).join(" · ");
  return (
    <Card title="Anmeldung löschen">
      <select aria-label="Anmeldung" className={inputClass} value={booking ? token : ""} onChange={(e) => setToken(e.target.value)}>
        <option value="">Bitte auswählen</option>
        {state.bookings.map((b) => <option key={b.token} value={b.token}>{label(b)}</option>)}
      </select>
      <button type="button" className={`${smallClass} mt-3`} disabled={!booking} onClick={() => setAsking(true)}>Löschen</button>
      <ErrorText>{error}</ErrorText>
      <ConfirmDialog
        open={asking && Boolean(booking)}
        title="Anmeldung löschen?"
        confirmLabel="Löschen"
        message={booking ? `${label(booking)} mit allen Zügen. Das lässt sich nicht rückgängig machen, und es geht keine Mail raus.` : ""}
        onCancel={() => setAsking(false)}
        onConfirm={async () => {
          setAsking(false);
          setError((await run("removeBooking", token)).error || "");
        }}
      />
    </Card>
  );
}

export function OverviewPage() {
  const { state, run, pay, base, eventId, title } = useFasching();
  const persons = state.bookings.flatMap((booking) => booking.persons.map((person) => ({ booking, person })));
  const waiting = waitingPayments(state);
  const toSend = bandsToSend(state);
  const envelopes = [...new Set(toSend.map((t) => t.booking))];
  const received = persons.reduce((sum, { person }) => sum + person.paid, 0);
  const open = state.bookings.reduce((sum, b) => sum + bookingDue(b), 0);
  const log = state.bookings.flatMap((b) => b.log.map((entry) => ({ ...entry, code: b.code }))).sort((a, b) => b.at - a.at).slice(0, 12);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-gray-100">{title}</h1>
      {(!pay.paypal || !pay.iban) && (
        <LinkRow to={`/admin/veranstaltungen/${eventId}`} title={!pay.paypal && !pay.iban ? "Anmeldung ist noch zu" : pay.paypal ? "Nur PayPal möglich" : "Nur Überweisung möglich"}>
          {[!pay.paypal && "PayPal-Link", !pay.iban && "IBAN"].filter(Boolean).join(" und ")} fehlt noch. Hier eintragen.
        </LinkRow>
      )}
      <Card title={waiting.length ? `Wartet auf Geld (${waiting.length})` : "Wartet auf Geld"}>
        {waiting.length === 0 ? <p className="text-gray-500">Niemand, alles abgehakt.</p> : (
          <>
            <p className="text-sm text-gray-400">Jede Zeile ist eine Zahlung. Nummer bei PayPal oder auf dem Konto suchen, Betrag vergleichen, abhaken.</p>
            <ul className="mt-1 divide-y divide-gray-800 -mb-3">
              {waiting.map((w) => <WaitingRow key={w.payment.code} {...w} />)}
            </ul>
          </>
        )}
      </Card>
      {toSend.length > 0 && (
        <Card title={`${toSend.length} ${toSend.length === 1 ? "Band" : "Bänder"} verschicken`}>
          <ul className="space-y-3">
            {envelopes.map((booking) => (
              <li key={booking.token} className="flex items-center gap-3">
                <span className="flex-1 text-gray-100">
                  {toSend.filter((t) => t.booking === booking).map((t) => fullName(t.person)).join(", ")}
                  <span className="block text-sm text-gray-400">{booking.address.street}, {booking.address.zip} {booking.address.city}</span>
                </span>
                <button type="button" className={smallClass} onClick={() => run("markSent", booking.token, rememberedHelper().trim() || "Helfer")}>Verschickt</button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="Wer ist wo dabei?">
        <p className="text-gray-300 tabular-nums">
          <strong className="text-gray-100">{euro(received)}</strong> bezahlt, <strong className="text-red-300">{euro(open)}</strong> offen
        </p>
        <div className="mt-3 -mx-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-gray-400">
                <th scope="col" className="text-left font-medium px-4 py-2">Name</th>
                {TRAINS.map((t) => (
                  <th scope="col" key={t.id} className="font-medium px-1 py-2">
                    <span className="flex flex-col items-center gap-1"><Band id={t.id} /><abbr title={t.name} className="no-underline">{t.name.slice(0, 3)}</abbr></span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {persons.map(({ booking, person }) => (
                <tr key={person.id}>
                  <th scope="row" className="text-left font-normal px-4 py-2">
                    <Link to={`${base}/meine/${booking.token}`} className="text-gray-100 hover:text-white">{fullName(person)}</Link>
                    <span className="block text-xs text-gray-500">{booking.code}{person.allIn && " · All-Inclusive"}</span>
                  </th>
                  {TRAINS.map((t) => {
                    const e = person.trains[t.id];
                    return (
                      <td key={t.id} className={`text-center px-1 ${!e ? "text-gray-700" : e.state === "open" ? "text-red-300" : "text-emerald-300"}`}>
                        {!e ? "–" : e.band ? "da" : e.state === "paid" ? "ja" : "offen"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="text-gray-400 border-t border-gray-700 tabular-nums">
                <th scope="row" className="text-left font-medium px-4 py-2">Belegt</th>
                {TRAINS.map((t) => <td key={t.id} className="text-center px-1 py-2">{seatsTaken(state, t.id)}{state.seats[t.id] !== null && `/${state.seats[t.id]}`}</td>)}
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
      <SeatsCard />
      <RemoveCard />
      {log.length > 0 && <Card title="Zuletzt passiert">
        <ul className="space-y-2 text-sm">
          {log.map((e, i) => (
            <li key={i} className="text-gray-300"><span className="text-gray-500">{e.code} · {e.by}</span><span className="block">{e.text}</span></li>
          ))}
        </ul>
      </Card>}
    </div>
  );
}
