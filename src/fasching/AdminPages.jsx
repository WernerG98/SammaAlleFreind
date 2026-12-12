import { useState } from "react";
import { Link } from "react-router-dom";
import BulkEmailForm from "../components/BulkEmailForm.jsx";
import ConfirmDialog from "../components/ConfirmDialog.jsx";
import CopyButton from "../components/CopyButton.jsx";
import { useToast } from "../components/Toast.jsx";
import { compactButtonClass, compactDangerButtonClass } from "../components/buttonStyles.js";
import { downloadCsv } from "../lib/csv.js";
import { rememberedHelper } from "./HelperPages.jsx";
import { allPayments, bandsToSend, bookingDue, fullName, openItems, personDue, seatsTaken, TRAINS } from "./logic.js";
import { useFasching } from "./store.jsx";
import { Band, Card, ErrorText, euro, inputClass, LinkRow, smallClass } from "./ui.jsx";

const helperName = () => rememberedHelper().trim() || "Helfer";
const formatTime = (ms) =>
  ms ? new Date(ms).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
const addressLine = ({ street, zip, city }) => `${street}, ${zip} ${city}`;
const stateText = (entry) => (!entry ? "" : entry.state === "paid" ? "bezahlt" : "offen");

/** Führt eine Änderung aus und sagt unten kurz, ob es geklappt hat. */
function useAction() {
  const { run } = useFasching();
  const toast = useToast();
  return async (success, ...args) => {
    const { error } = await run(...args);
    toast(error || success, error ? "error" : "success");
  };
}

function exportBookings(filename, rows) {
  downloadCsv(
    filename,
    ["Nr.", "Vorname", "Name", "E-Mail", "All-Inclusive", ...TRAINS.map((t) => t.name), "Bezahlt €", "Offen €", "Straße", "PLZ", "Ort", "Band verschickt", "Newsletter", "Angemeldet am"],
    rows.map(({ booking, person }) => [
      booking.code,
      person.firstName,
      person.lastName,
      booking.email,
      person.allIn ? "Ja" : "Nein",
      ...TRAINS.map((t) => stateText(person.trains[t.id])),
      person.paid,
      personDue(person),
      ...(person.allIn ? [booking.address.street, booking.address.zip, booking.address.city] : ["", "", ""]),
      person.allIn?.sent ? formatTime(person.allIn.sent.at) : "",
      booking.newsletter ? "Ja" : "Nein",
      formatTime(booking.at),
    ])
  );
}

function PersonLine({ person }) {
  const trains = TRAINS.filter((t) => person.trains[t.id]);
  return (
    <li>
      <p className="font-semibold break-words">{fullName(person)}</p>
      <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
        {person.allIn && <span className={`rounded border px-2 py-1 font-semibold ${person.allIn.state === "paid" ? "border-gray-600 text-white" : "border-red-900 text-red-300"}`}>All-Inclusive{person.allIn.state === "open" && ", offen"}</span>}
        {!person.allIn && trains.map((t) => {
          const open = person.trains[t.id].state === "open";
          return (
            <span key={t.id} className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 ${open ? "border-red-900 text-red-300" : "border-gray-700 text-gray-200"}`}>
              <Band id={t.id} /> {t.name}{open && ", offen"}
            </span>
          );
        })}
        {!person.allIn && trains.length === 0 && <span className="text-gray-500">alles weitergegeben</span>}
      </div>
    </li>
  );
}

function BookingCard({ booking, act, onRemove }) {
  const { base } = useFasching();
  return (
    <li className="rounded-lg border border-gray-800 bg-gray-900 p-3 text-sm text-gray-200">
      <div className="gap-6 md:flex">
        <ul className="min-w-0 flex-1 space-y-3">{booking.persons.map((p) => <PersonLine key={p.id} person={p} />)}</ul>
        <div className="mt-3 space-y-2 md:mt-0 md:w-56 md:shrink-0">
          {allPayments(booking).map((payment) => {
            const paid = payment.state === "paid";
            return (
              <label key={payment.no} className="flex items-center gap-3">
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-teal-500"
                  checked={paid}
                  disabled={paid && !payment.undoable}
                  title={paid && !payment.undoable ? "Danach wurde schon etwas geändert" : undefined}
                  onChange={() =>
                    paid
                      ? act("Als unbezahlt markiert.", "undoPayment", booking.token, { by: helperName(), no: payment.no })
                      : act("Als bezahlt markiert!", "confirmPayment", booking.token, { by: helperName(), no: payment.no })
                  }
                />
                <span>
                  <strong className={paid ? "" : "text-red-300"}>{euro(payment.amount)}</strong> {paid ? "bezahlt" : "offen"}
                  <span className="block text-xs text-gray-400">{payment.code}{paid && `, ${formatTime(payment.at)}`}</span>
                </span>
              </label>
            );
          })}
        </div>
      </div>
      <div className="mt-3 space-y-0.5 border-t border-gray-800 pt-2 text-xs text-gray-400">
        <p className="break-all">{booking.code} · {booking.email || "ohne E-Mail, von Helfern eingetragen"}</p>
        <p>Angemeldet: {formatTime(booking.at)} · Newsletter: {booking.newsletter ? "Ja" : "Nein"}</p>
        {booking.persons.some((p) => p.allIn) && <p>Band per Post an: <span className="text-gray-200">{addressLine(booking.address)}</span></p>}
        {booking.mailFailed && <p className="font-semibold text-red-300">Die letzte Mail ging nicht raus.</p>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link to={`${base}/meine/${booking.token}`} className={compactButtonClass}>Züge ändern</Link>
        {booking.email && <button type="button" className={compactButtonClass} onClick={() => act("Mail verschickt.", "resendMail", booking.token)}>Mail nochmal schicken</button>}
        <button type="button" className={`${compactDangerButtonClass} ml-auto`} onClick={() => onRemove(booking)}>Entfernen</button>
      </div>
    </li>
  );
}

const STATUS = [["alle", "Alle"], ["offen", "Noch nicht bezahlt"], ["bezahlt", "Bezahlt"]];

/** Wie die Anmeldeliste der anderen Veranstaltungen, nur mit Zügen statt Slots. */
export function RegistrationsTab() {
  const { state, pay, eventId, title } = useFasching();
  const act = useAction();
  const [group, setGroup] = useState("");
  const [status, setStatus] = useState("alle");
  const [search, setSearch] = useState("");
  const [toRemove, setToRemove] = useState(null);
  const [removeUnpaid, setRemoveUnpaid] = useState(false);

  const inGroup = (person) => !group || (group === "allin" ? Boolean(person.allIn) : Boolean(person.trains[group]));
  const persons = state.bookings.flatMap((b) => b.persons);
  const q = search.trim().toLowerCase();
  const visible = state.bookings
    .filter((b) => b.persons.some(inGroup))
    .filter((b) => status === "alle" || (status === "offen") === openItems(b).length > 0)
    .filter((b) => [b.code, b.email, ...b.persons.map(fullName)].some((text) => text.toLowerCase().includes(q)))
    .sort((a, b) => fullName(a.persons[0]).localeCompare(fullName(b.persons[0]), "de"));
  const unpaid = state.bookings.filter((b) => openItems(b).length);
  const chips = [
    ["", `Alle (${persons.length})`],
    ...TRAINS.map((t) => [t.id, `${t.name} (${seatsTaken(state, t.id)}${state.seats[t.id] === null ? "" : `/${state.seats[t.id]}`})`]),
    ["allin", `All-Inclusive (${persons.filter((p) => p.allIn).length})`],
  ];

  return (
    <div>
      {!pay.paypal && !pay.iban && (
        <LinkRow to={`/admin/veranstaltungen/${eventId}`} title="Anmeldung ist noch zu" className="mb-4">PayPal-Link oder IBAN fehlt noch. Hier eintragen, dann geht die Anmeldung auf.</LinkRow>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        {chips.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={group === key} onClick={() => setGroup(key)} className={`text-xs px-3 py-1.5 rounded-full border ${group === key ? "bg-teal-600 text-white border-teal-600" : "bg-gray-900 text-gray-300 border-gray-700"}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Suche" placeholder="Suche nach Name, E-Mail oder Nummer…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:w-72 border border-gray-700 bg-gray-900 text-gray-100 placeholder-gray-500 rounded px-3 py-2 text-sm focus:outline-none focus:border-teal-500" />
        <select aria-label="Bezahlt oder nicht" value={status} onChange={(e) => setStatus(e.target.value)} className="border border-gray-700 bg-gray-900 text-gray-100 rounded px-3 py-2 text-sm focus:outline-none focus:border-teal-500">
          {STATUS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <button type="button" onClick={() => exportBookings("fasching-anmeldungen.csv", visible.flatMap((booking) => booking.persons.filter(inGroup).map((person) => ({ booking, person }))))} className="border border-gray-700 rounded px-3 py-2 text-sm text-gray-300 hover:bg-gray-800">
          ⬇️ CSV exportieren
        </button>
        {unpaid.length > 0 && (
          <button type="button" onClick={() => setRemoveUnpaid(true)} className="border border-amber-800 rounded px-3 py-2 text-sm text-amber-300 hover:bg-amber-950/40">
            🗑️ Alle unbezahlten entfernen
          </button>
        )}
      </div>

      <ul className="space-y-2">
        {visible.map((booking) => <BookingCard key={booking.token} {...{ booking, act }} onRemove={setToRemove} />)}
      </ul>
      {visible.length === 0 && <p className="py-4 text-gray-400">{state.bookings.length ? "Keine Anmeldungen in dieser Auswahl." : "Noch keine Anmeldungen."}</p>}

      <BulkEmailForm eventId={eventId} eventTitle={title} groups={[...TRAINS.map((t) => [t.id, t.name]), ["allin", "All-Inclusive"]]} />

      <ConfirmDialog
        open={Boolean(toRemove)}
        title="Anmeldung entfernen?"
        message={toRemove ? `${toRemove.code} mit ${toRemove.persons.map(fullName).join(", ")} und allen Zügen. ${toRemove.email ? "Darüber geht eine Mail raus. " : ""}Das lässt sich nicht rückgängig machen.` : ""}
        onCancel={() => setToRemove(null)}
        onConfirm={() => {
          act(`${toRemove.code} entfernt.`, "removeBooking", toRemove.token);
          setToRemove(null);
        }}
      />
      <ConfirmDialog
        open={removeUnpaid}
        title="Alle Unbezahlten entfernen?"
        message={`Betrifft ${unpaid.length} ${unpaid.length === 1 ? "Anmeldung" : "Anmeldungen"}. Entfernt wird nur, was nicht bezahlt ist, bezahlte Züge bleiben. Jeder bekommt darüber eine Mail. Das lässt sich nicht rückgängig machen.`}
        onCancel={() => setRemoveUnpaid(false)}
        onConfirm={() => {
          act("Unbezahlte Anmeldungen entfernt.", "removeUnpaid", helperName());
          setRemoveUnpaid(false);
        }}
      />
    </div>
  );
}

/** Alle mit All-Inclusive samt Adresse: wem das Band noch geschickt werden muss und wer es schon hat. */
export function AllInTab() {
  const { state } = useFasching();
  const act = useAction();
  const ready = bandsToSend(state);
  const groups = { send: [], open: [], sent: [] };
  for (const booking of state.bookings) {
    const people = booking.persons.filter((p) => p.allIn);
    if (!people.length) continue;
    const key = ready.some((r) => r.booking === booking) ? "send" : people.some((p) => !p.allIn.sent) ? "open" : "sent";
    groups[key].push({ booking, people });
  }
  const all = [...groups.send, ...groups.open, ...groups.sent];
  const section = (key, title, empty) => (
    <Card title={`${title} (${groups[key].reduce((sum, g) => sum + g.people.length, 0)})`}>
      {groups[key].length === 0 && <p className="text-sm text-gray-500">{empty}</p>}
      <ul className="divide-y divide-gray-800">
        {groups[key].map(({ booking, people }) => (
          <li key={booking.token} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-[12rem] flex-1 text-sm text-gray-200">
              {people.map((p) => (
                <p key={p.id} className="font-semibold text-gray-100">
                  {fullName(p)}
                  {key !== "open" && p.allIn.state === "open" && <span className="font-normal text-red-300">, noch nicht bezahlt</span>}
                </p>
              ))}
              <p>{booking.address.street}</p>
              <p>{booking.address.zip} {booking.address.city}</p>
              <p className="mt-1 text-xs text-gray-400">
                {booking.code}
                {key === "open" && `, ${euro(bookingDue(booking))} offen`}
                {key === "sent" && `, verschickt ${formatTime(people[0].allIn.sent.at)} von ${people[0].allIn.sent.by}`}
              </p>
            </div>
            <CopyButton label="Adresse" text={[people.map(fullName).join(", "), booking.address.street, `${booking.address.zip} ${booking.address.city}`].join("\n")} />
            {key === "send" && <button type="button" className={smallClass} onClick={() => act("Als verschickt markiert.", "markSent", booking.token, helperName())}>Band verschickt</button>}
          </li>
        ))}
      </ul>
    </Card>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-400">Ein weißes Band pro Person, alle Bänder einer Anmeldung in einen Umschlag.</p>
        {all.length > 0 && (
          <button type="button" onClick={() => exportBookings("fasching-all-inclusive.csv", all.flatMap(({ booking, people }) => people.map((person) => ({ booking, person }))))} className="border border-gray-700 rounded px-3 py-2 text-sm text-gray-300 hover:bg-gray-800">
            ⬇️ Adressen als CSV
          </button>
        )}
      </div>
      {section("send", "Bezahlt, Band verschicken", "Gerade ist nichts zu verschicken.")}
      {section("open", "Noch nicht bezahlt", "Niemand.")}
      {section("sent", "Band ist verschickt", "Noch keins.")}
    </div>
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


/** Zahlen je Zug und die Tabelle, wer wo dabei ist. */
export function OverviewTab() {
  const { state } = useFasching();
  const rows = state.bookings.flatMap((booking) => booking.persons.map((person) => ({ booking, person }))).sort((a, b) => fullName(a.person).localeCompare(fullName(b.person), "de"));
  const received = rows.reduce((sum, { person }) => sum + person.paid, 0);
  const open = state.bookings.reduce((sum, b) => sum + bookingDue(b), 0);
  const log = state.bookings.flatMap((b) => b.log.map((entry) => ({ ...entry, code: b.code }))).sort((a, b) => b.at - a.at).slice(0, 15);
  const count = (trainId, test) => rows.filter(({ person }) => person.trains[trainId] && test(person, person.trains[trainId])).length;
  const cell = "px-2 py-2 text-center tabular-nums";
  return (
    <div className="space-y-4">
      <Card title="Stand">
        <p className="text-gray-300 tabular-nums"><strong className="text-gray-100">{euro(received)}</strong> bezahlt, <strong className="text-red-300">{euro(open)}</strong> offen</p>
        <div className="mt-3 -mx-4 overflow-x-auto">
          <table className="w-full text-sm text-gray-200">
            <thead>
              <tr className="text-gray-400">
                <th scope="col" className="px-4 py-2 text-left font-medium">Zug</th>
                {["Dabei", "Bezahlt", "Offen", "All-Incl."].map((h) => <th key={h} scope="col" className="px-2 py-2 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {TRAINS.map((t) => {
                const openCount = count(t.id, (p, e) => e.state === "open");
                return (
                  <tr key={t.id}>
                    <th scope="row" className="px-4 py-2 text-left font-normal"><span className="flex items-center gap-2"><Band id={t.id} /> {t.name}</span></th>
                    <td className={cell}>{seatsTaken(state, t.id)}{state.seats[t.id] !== null && `/${state.seats[t.id]}`}</td>
                    <td className={cell}>{count(t.id, (p, e) => e.state === "paid")}</td>
                    <td className={`${cell} ${openCount ? "text-red-300" : ""}`}>{openCount}</td>
                    <td className={cell}>{count(t.id, (p) => Boolean(p.allIn))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="Wer ist wo dabei?">
        {rows.length === 0 ? <p className="text-sm text-gray-500">Noch niemand.</p> : (
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-gray-400">
                  <th scope="col" className="px-4 py-2 text-left font-medium">Name</th>
                  {TRAINS.map((t) => (
                    <th scope="col" key={t.id} className="px-1 py-2 font-medium"><span className="flex flex-col items-center gap-1"><Band id={t.id} /><abbr title={t.name} className="no-underline">{t.name.slice(0, 3)}</abbr></span></th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {rows.map(({ booking, person }) => (
                  <tr key={person.id}>
                    <th scope="row" className="px-4 py-2 text-left font-normal text-gray-100">{fullName(person)}<span className="block text-xs text-gray-500">{booking.code}{person.allIn && " · All-Inclusive"}</span></th>
                    {TRAINS.map((t) => {
                      const e = person.trains[t.id];
                      return <td key={t.id} className={`px-1 text-center ${!e ? "text-gray-700" : e.state === "open" ? "text-red-300" : "text-emerald-300"}`}>{!e ? "–" : e.band ? "da" : e.state === "paid" ? "ja" : "offen"}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <SeatsCard />
      {log.length > 0 && (
        <Card title="Zuletzt passiert">
          <ul className="space-y-2 text-sm">
            {log.map((e, i) => <li key={i} className="text-gray-300"><span className="text-gray-500">{formatTime(e.at)} · {e.code} · {e.by}</span><span className="block">{e.text}</span></li>)}
          </ul>
        </Card>
      )}
    </div>
  );
}
