import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { formatIban } from "../lib/iban.js";
import HighlightRow from "../components/HighlightRow.jsx";
import {
  ALL_IN_UNTIL, allInBlocked, allInOpen, canChange, canTransfer, CHANGE_DAYS_BEFORE, fullName, MAX_PEOPLE, onlineOpen, openPayments,
  personDue, PRICE_ALL_IN, PRICE_ALL_SINGLE, REFUND_DAYS_BEFORE, REFUND_UNTIL, seatsLeft, trainById, trainPrice, TRAINS,
} from "./logic.js";
import { useFasching } from "./store.jsx";
import { AddressFields, Band, Card, CopyRow, emptyAddress, ErrorText, euro, formatDate, LinkRow, NameFields, inputClass, primaryClass, smallClass } from "./ui.jsx";
import { compactDangerButtonClass } from "../components/buttonStyles.js";

const emptyPerson = () => ({ firstName: "", lastName: "" });
const UNTIL = formatDate(ALL_IN_UNTIL, { day: "numeric", month: "long" });
const REFUND_DATE = formatDate(REFUND_UNTIL, { day: "numeric", month: "long" });

/** Warum es das Flat-Band für so viele Personen gerade nicht gibt, sonst null. */
function soldOut(state, count) {
  if (!allInOpen(state.today)) return `Das Flat-Band gab es nur bis ${UNTIL}, weil es per Post kommt. Tagesbänder bekommst du direkt am Wagen.`;
  const full = TRAINS.find((t) => seatsLeft(state, t.id) < count);
  if (!full) return null;
  const left = seatsLeft(state, full.id);
  return left === 0 ? "Das Flat-Band ist ausgebucht." : `Es ${left === 1 ? "ist nur noch 1 Flat-Band" : `sind nur noch ${left} Flat-Bänder`} frei.`;
}

const NOT_READY = "Anmelden geht, sobald wir die Bezahldaten eingetragen haben.";
const isReady = (pay) => Boolean(pay.paypal || pay.iban);

/** children: Flyer und Beschreibung der Veranstaltung. */
export function SignupPage({ children }) {
  const { state, run, base, title, pay } = useFasching();
  const ready = isReady(pay);
  const navigate = useNavigate();
  const [people, setPeople] = useState([emptyPerson()]);
  const [email, setEmail] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [newsletter, setNewsletter] = useState(false);
  const [address, setAddress] = useState(emptyAddress);
  const [error, setError] = useState("");

  const update = (index, patch) => setPeople((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  const closed = soldOut(state, 1); // gar nichts mehr frei, dann braucht es auch kein Formular
  const blocked = soldOut(state, people.length);

  async function submit(e) {
    e.preventDefault();
    const order = { email, people: people.map((p) => ({ ...p, allIn: true })), accepted, address, newsletter };
    const { token, error: message } = await run("createBooking", order);
    if (message) setError(message);
    else navigate(`${base}/zahlung/${token}`);
  }

  const intro = (
    <div>
      <h1 className="text-2xl font-bold text-gray-100">{title}</h1>
      <a href="#anmelden" className={`${smallClass} mt-3 inline-block`}>Direkt zur Anmeldung</a>
      {children}
      <h2 id="anmelden" className="mt-8 scroll-mt-20 text-xl font-bold text-gray-100">Anmeldung</h2>
      <HighlightRow to={`${base}/link`} title="Schon angemeldet?" className="mt-4">Hier deine Anmeldung ansehen, weitergeben oder nochmal zum Bezahllink</HighlightRow>
    </div>
  );
  if (closed) return <div className="space-y-4">{intro}<Card><p className="text-gray-300">{closed}</p></Card></div>;

  return (
    <form onSubmit={submit} className="space-y-4">
      {intro}

      <Card>
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="text-lg font-semibold text-gray-100">⭐ Flat-Band</h3>
          <span className="text-lg font-bold text-gray-100 tabular-nums">{euro(PRICE_ALL_IN)}</span>
        </div>
        <p className="mt-1 text-sm text-gray-400">
          Alle fünf Züge statt {euro(PRICE_ALL_SINGLE)} mit Tagesbändern, ohne Busfahrt. Das Band kommt per Post, deshalb nur bis {UNTIL}.
          Tagesbänder gibt es nur direkt am Wagen. Mitfahren ab 18.
        </p>
      </Card>

      {people.map((person, index) => (
        <Card key={index} title={people.length > 1 ? `Person ${index + 1}` : "Wer fährt mit?"}>
          <NameFields value={person} onChange={(name) => update(index, name)} />
          {people.length > 1 && (
            <button type="button" className={`${compactDangerButtonClass} mt-3`} onClick={() => setPeople((prev) => prev.filter((_, i) => i !== index))}>
              Person entfernen
            </button>
          )}
        </Card>
      ))}

      <button type="button" className={`${smallClass} w-full`} disabled={people.length >= MAX_PEOPLE} onClick={() => setPeople((prev) => [...prev, emptyPerson()])}>
        Noch eine Person mitzahlen
      </button>

      <Card title={people.length > 1 ? "Wohin sollen die Bänder?" : "Wohin soll das Band?"}>
        <AddressFields value={address} onChange={setAddress} />
      </Card>

      <Card>
        <label className="block text-sm text-gray-300 mb-1" htmlFor="email">E-Mail</label>
        <input id="email" required type="email" autoComplete="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
        <p className="mt-2 text-sm text-gray-400">Dahin schicken wir die Bezahldaten, deinen persönlichen Link und die Bestätigung.</p>
        <label className="mt-3 flex items-start gap-3 text-sm text-gray-300">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-teal-500" checked={newsletter} onChange={(e) => setNewsletter(e.target.checked)} />
          Ich möchte den Newsletter zu zukünftigen Veranstaltungen erhalten.
        </label>
      </Card>

      <div className="space-y-2 rounded-lg border border-amber-800 bg-amber-950/40 p-4 text-sm text-amber-200">
        <p>
          Das Geld wird nur bis {REFUND_DAYS_BEFORE} Tage vor dem ersten Zug zurückerstattet, also bis {REFUND_DATE}. Danach ist eine
          Rückerstattung nicht mehr möglich. Schreib uns dafür über das Kontaktformular auf der Startseite.
        </p>
        <p>Weitergeben kannst du das Flat-Band bis {CHANGE_DAYS_BEFORE} Tage vor dem ersten Zug.</p>
        <p>
          Bezahlt wird nach der Anmeldung per PayPal oder Überweisung. Fest dabei bist du erst, wenn deine Zahlung bei uns
          angekommen und bestätigt ist.
        </p>
        <p>Alle angemeldeten Personen sind mindestens 18 Jahre alt und haben am Zugtag ihren Ausweis dabei.</p>
        <label className="flex items-center gap-3 pt-1 font-medium">
          <input required type="checkbox" className="h-5 w-5 shrink-0 accent-teal-500" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
          Ich habe das gelesen und bin einverstanden.
        </label>
      </div>

      <div className="sticky bottom-0 -mx-4 px-4 py-3 bg-gray-900 border-t border-gray-800 space-y-2">
        <ErrorText>{error || blocked}</ErrorText>
        {!ready && <p className="text-sm text-amber-300">{NOT_READY}</p>}
        <div className="flex items-center gap-4">
          <p className="text-gray-400 text-sm">
            Gesamt
            <span className="block text-2xl font-bold text-gray-100 tabular-nums">{euro(people.length * PRICE_ALL_IN)}</span>
          </p>
          <button type="submit" disabled={Boolean(blocked) || !ready} className={primaryClass}>Anmelden</button>
        </div>
      </div>
    </form>
  );
}

function NotFound() {
  const { base } = useFasching();
  return (
    <Card title="Anmeldung nicht gefunden">
      <p className="text-gray-400">Sie wurde entfernt, oder der Link stimmt nicht ganz.</p>
      <LinkRow to={base} title="Neu anmelden" className="mt-3" />
    </Card>
  );
}

function ItemList({ items }) {
  // Offene Züge, die zum Flat-Band gehören, stehen nicht noch einmal einzeln da.
  const listed = items.filter(({ person, trainId }) => !trainId || !person.trains[trainId].pack);
  return (
    <ul className="space-y-1.5">
      {listed.map(({ person, trainId }) => (
        <li key={person.id + trainId} className="flex items-center gap-2 text-gray-300">
          {trainId ? <><Band id={trainId} /> {trainById(trainId).name}{person.trains[trainId].swapFrom && ` statt ${trainById(person.trains[trainId].swapFrom).name}`}</> : "Flat-Band, alle fünf Züge"}
          <span className="text-gray-500">{fullName(person)}</span>
        </li>
      ))}
    </ul>
  );
}

const isWebLink = (value) => /^https?:\/\//i.test(value || "");

/** Offene Zahlung mit allem, was der Gast bei PayPal oder in der Banking-App einträgt. */
function PaymentCard({ booking, payment }) {
  const { state, pay } = useFasching();
  const transfer = pay.iban && canTransfer(booking, state.today, payment.no);
  return (
    <Card title="Noch zu zahlen">
      <ItemList items={payment.items} />
      <div className="mt-3 divide-y divide-gray-800 border-y border-gray-800">
        <CopyRow label="Betrag" value={<strong className="text-lg">{euro(payment.amount)}</strong>} copy={String(payment.amount)} />
        <CopyRow label="Verwendungszweck oder PayPal-Mitteilung" value={<strong className="text-lg">{payment.code}</strong>} copy={payment.code} />
      </div>
      <p className="mt-3 text-sm text-amber-300">Bitte genau {payment.code} dazuschreiben, damit wir deine Zahlung zuordnen können.</p>
      {pay.paypal && (
        <div className="mt-4">
          <h3 className="text-sm font-medium text-gray-300">Per PayPal</h3>
          {isWebLink(pay.paypal) ? (
            <a href={pay.paypal} target="_blank" rel="noreferrer" className={`${primaryClass} mt-2 block text-center`}>Jetzt per PayPal bezahlen</a>
          ) : (
            <CopyRow label="PayPal" value={pay.paypal} copy={pay.paypal} />
          )}
        </div>
      )}
      {pay.iban && (
        <div className="mt-4">
          <h3 className="text-sm font-medium text-gray-300">Per Überweisung</h3>
          {transfer ? (
            <div className="mt-1 divide-y divide-gray-800">
              {pay.holder && <CopyRow label="Empfänger" value={pay.holder} />}
              <CopyRow label="IBAN" value={formatIban(pay.iban)} copy={pay.iban} />
              {pay.bic && <CopyRow label="BIC" value={pay.bic} />}
            </div>
          ) : (
            <p className="mt-1 text-sm text-gray-400">Dafür ist es zu knapp, das Geld käme nicht mehr rechtzeitig an.</p>
          )}
        </div>
      )}
    </Card>
  );
}

export function PaymentPage() {
  const { state, base, token } = useFasching();
  const booking = state.bookings[0];
  if (!booking) return <NotFound />;

  const payments = openPayments(booking);
  const manageLink = (
    <Link to={`${base}/meine/${token}`} className={`${smallClass} block text-center mt-4`}>Meine Anmeldung ansehen</Link>
  );

  if (payments.length === 0) {
    return (
      <Card title={booking.persons.length > 1 ? "Bezahlt, ihr seid dabei" : "Bezahlt, du bist dabei"}>
        <ul className="space-y-2">
          {booking.persons.map((p) => (
            <li key={p.id} className="text-gray-300">
              <span className="text-gray-100">{fullName(p)}:</span>{" "}
              {TRAINS.filter((t) => p.trains[t.id]).map((t) => t.name).join(", ") || "alle Plätze weitergegeben"}
            </li>
          ))}
        </ul>
        {booking.persons.some((p) => p.allIn) && (
          <p className="mt-3 text-sm text-gray-300">
            Das Flat-Band kommt per Post an {booking.address.street}, {booking.address.zip} {booking.address.city}. Es gilt für alle fünf Züge, bitte jedes Mal mitnehmen.
          </p>
        )}
        {booking.persons.some((p) => !p.allIn) && <p className="mt-3 text-sm text-gray-400">Einzelne Züge: Am Zugtag reicht der Name, dann gibt es das Band.</p>}
        {manageLink}
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-100">{booking.persons.length > 1 ? "Ihr seid angemeldet" : "Du bist angemeldet"}</h1>
        <p className="mt-2 text-gray-300">
          Fest dabei {booking.persons.length > 1 ? "seid ihr" : "bist du"}, sobald die Zahlung bei uns angekommen ist. Wir haken sie von Hand ab, das kann etwas dauern. Dann kommt die Bestätigung per Mail.
        </p>
        {booking.email && <p className="mt-2 text-sm text-gray-400">Die Bezahldaten und deinen persönlichen Link haben wir auch an {booking.email} geschickt. Schau bitte auch im Spam nach.</p>}
      </div>
      {[...payments].reverse().map((payment) => <PaymentCard key={payment.no} {...{ booking, payment }} />)}
      {manageLink}
    </div>
  );
}

function PaidTrain({ person, train, report }) {
  const { state, run } = useFasching();
  const [mode, setMode] = useState(null);
  const [name, setName] = useState({ firstName: "", lastName: "" });
  const entry = person.trains[train.id];
  const changeable = !entry.band && !entry.swapTo && canChange(train.id, state.today) && !person.allIn;
  const targets = TRAINS.filter((t) => !person.trains[t.id] && onlineOpen(t.id, state) && seatsLeft(state, t.id) > 0);

  return (
    <li className="rounded-lg border border-emerald-900 bg-emerald-950/30 px-3 py-3">
      <div className="flex items-center gap-3">
        <Band id={train.id} />
        <span className="flex-1 text-gray-100">
          {train.name}
          <span className="block text-sm text-gray-400">{formatDate(train.date)}</span>
        </span>
        <span className="text-sm text-right font-medium text-emerald-300">{entry.swapTo ? `gilt, bis ${trainById(entry.swapTo).name} bezahlt ist` : !entry.band ? "bezahlt" : person.allIn ? "dabei" : "Band ausgegeben"}</span>
      </div>
      {changeable && (
        <div className="mt-3 flex gap-2">
          <button type="button" className={smallClass} aria-expanded={mode === "swap"} onClick={() => setMode(mode === "swap" ? null : "swap")}>Tauschen</button>
          <button type="button" className={smallClass} aria-expanded={mode === "pass"} onClick={() => setMode(mode === "pass" ? null : "pass")}>Weitergeben</button>
        </div>
      )}
      {!entry.band && !person.allIn && !canChange(train.id, state.today) && <p className="mt-2 text-xs text-gray-500">Tauschen und Weitergeben geht nicht mehr.</p>}
      {changeable && mode === "swap" && (
        <div className="mt-3">
          <p className="text-sm text-gray-400 mb-2">{targets.length ? "Gegen welchen Zug? Ist der neue billiger, gibt es kein Geld zurück." : "Gerade ist kein anderer Zug frei."}</p>
          <div className="flex flex-wrap gap-2">
            {targets.map((t) => (
              <button key={t.id} type="button" className={`${smallClass} inline-flex items-center gap-2`} onClick={() => report(run("swapTrain", person.id, train.id, t.id), `${train.name} gegen ${t.name} getauscht.`, t.id)}>
                <Band id={t.id} /> {t.name}{trainPrice(t.id) > entry.price && `, ${euro(trainPrice(t.id) - entry.price)} mehr`}
              </button>
            ))}
          </div>
        </div>
      )}
      {changeable && mode === "pass" && (
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            report(run("passOn", person.id, train.id, name), `${train.name} an ${name.firstName} weitergegeben.`);
          }}
        >
          <p className="text-sm text-gray-400">Wer fährt stattdessen mit? Bezahlt bleibt bezahlt.</p>
          <NameFields value={name} onChange={setName} />
          <button type="submit" className={smallClass}>Platz weitergeben</button>
        </form>
      )}
    </li>
  );
}

function AllInStatus({ state, booking, person, onUpgrade, onPassOn, onCancel }) {
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState(booking.address || emptyAddress);
  const [name, setName] = useState({ firstName: "", lastName: "" });
  const box = "mb-3 rounded-lg border border-gray-700 px-3 py-3 flex items-center gap-3";
  if (person.allIn?.state === "paid") {
    const { address: to } = booking;
    return (
      <div className="mb-3 rounded-lg border border-emerald-900 bg-emerald-950/30 px-3 py-3">
        <p className="text-gray-100">Flat-Band</p>
        <p className="text-sm text-gray-400">
          {person.allIn.sent ? "Band ist unterwegs oder schon da." : `Band kommt per Post an ${to.street}, ${to.zip} ${to.city}.`} Es gilt für alle fünf Züge.
        </p>
        {canChange(TRAINS[0].id, state.today) && (
          <button type="button" className={`${smallClass} mt-3`} aria-expanded={open} onClick={() => setOpen(!open)}>Weitergeben</button>
        )}
        {open && (
          <form
            className="mt-3 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              setOpen(false);
              onPassOn(name);
            }}
          >
            <p className="text-sm text-gray-400">Das Flat-Band geht nur ganz auf jemand anderen über. Das Band gibst du selbst weiter.</p>
            <NameFields value={name} onChange={setName} />
            <button type="submit" className={smallClass}>Flat-Band weitergeben</button>
          </form>
        )}
      </div>
    );
  }
  if (person.allIn) {
    return (
      <div className={box}>
        <span className="flex-1 text-gray-100">Flat-Band<span className="block text-sm text-amber-300">noch {euro(personDue(person))} zu zahlen</span></span>
        <button type="button" className={smallClass} onClick={onCancel}>Entfernen</button>
      </div>
    );
  }
  if (allInBlocked(state, person)) return null;
  return (
    <form
      className="mb-3 rounded-lg border border-gray-700 px-3 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        onUpgrade(address);
      }}
    >
      <div className="flex items-center gap-3">
        <span className="flex-1 text-gray-100">
          {person.paid >= PRICE_ALL_IN ? "Flat-Band ohne Aufpreis" : `Flat-Band für ${euro(PRICE_ALL_IN - person.paid)}${person.paid > 0 ? " Aufpreis" : ""}`}
          <span className="block text-sm text-gray-400">Alle fünf Züge, nur bis {UNTIL}</span>
        </span>
        {!open && <button type="button" className={smallClass} onClick={() => setOpen(true)}>Wechseln</button>}
      </div>
      {open && (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-gray-400">Wohin soll das Band?</p>
          <AddressFields value={address} onChange={setAddress} />
          <button type="submit" className={smallClass}>Zum Flat-Band wechseln</button>
        </div>
      )}
    </form>
  );
}

export function ManagePage() {
  const { state, run, base, token, title } = useFasching();
  const navigate = useNavigate();
  const [message, setMessage] = useState(null);
  const booking = state.bookings[0];
  if (!booking) return <NotFound />;
  const due = openPayments(booking).reduce((sum, p) => sum + p.amount, 0);

  async function report(pending, success, swappedTo) {
    const { error, state: next } = await pending;
    const unpaidSwap = swappedTo && !error && next?.bookings[0]?.persons.some((p) => p.trains[swappedTo]?.swapFrom);
    if (unpaidSwap) return navigate(`${base}/zahlung/${token}`);
    setMessage(error ? { error } : { success });
  }
  async function upgrade(personId, address) {
    const { error } = await run("upgradeToAllIn", personId, address);
    if (error) return setMessage({ error });
    navigate(`${base}/zahlung/${token}`);
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-100">Meine Anmeldung</h1>
        <p className="mt-1 text-gray-400">{title}, Anmeldung {booking.code}</p>
      </div>
      {message?.success && <p role="status" className="rounded-lg border border-emerald-800 bg-emerald-950/40 px-3 py-2 text-emerald-200">{message.success}</p>}
      <ErrorText>{message?.error}</ErrorText>

      {booking.persons.map((person) => (
        <Card key={person.id} title={fullName(person)}>
          <AllInStatus
            {...{ state, booking, person }}
            onUpgrade={(address) => upgrade(person.id, address)}
            onPassOn={(name) => report(run("passOnAllIn", person.id, name), `Flat-Band an ${name.firstName} weitergegeben.`)}
            onCancel={() => report(run("cancelAllIn", person.id), "Flat-Band entfernt.")} />
          {/* Einzelne Züge hat nur, wer sie früher gebucht oder am Wagen gekauft hat. */}
          {!person.allIn && <ul className="space-y-2">
            {TRAINS.filter((t) => person.trains[t.id]).map((train) => {
              const entry = person.trains[train.id];
              if (entry.state === "paid") return <PaidTrain key={train.id + (entry.swapTo || "")} {...{ person, train, report }} />;
              return (
                <li key={train.id} className="flex items-center gap-3 rounded-lg border border-amber-900 bg-amber-950/20 px-3 py-3">
                  <Band id={train.id} />
                  <span className="flex-1 text-gray-100">{train.name}<span className="block text-sm text-amber-300">{entry.swapFrom ? `Tausch gegen ${trainById(entry.swapFrom).name}, ` : ""}noch nicht bezahlt</span></span>
                  <button type="button" className={smallClass} onClick={() => report(run("removeOpenTrain", person.id, train.id), `${train.name} entfernt.`)}>Entfernen</button>
                </li>
              );
            })}
          </ul>}
        </Card>
      ))}

      {due > 0 && (
        <div className="sticky bottom-0 -mx-4 px-4 py-3 bg-gray-900 border-t border-gray-800 flex items-center gap-4">
          <p className="text-gray-400 text-sm whitespace-nowrap">
            Noch offen
            <span className="block text-2xl font-bold text-gray-100 tabular-nums">{euro(due)}</span>
          </p>
          <button type="button" className={primaryClass} onClick={() => navigate(`${base}/zahlung/${token}`)}>Jetzt bezahlen</button>
        </div>
      )}
    </div>
  );
}

export function LinkPage({ slug }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState({});
  async function submit(e) {
    e.preventDefault();
    setStatus({ busy: true });
    try {
      await api.post(`/events/${encodeURIComponent(slug)}`, { fasching: true, action: "sendLink", args: [email] });
      setStatus({ sent: email.trim() });
    } catch (err) {
      setStatus({ error: err.message });
    }
  }
  return (
    <Card title="Link zur Anmeldung zuschicken">
      <form className="space-y-3" onSubmit={submit}>
        <input required type="email" aria-label="E-Mail" placeholder="E-Mail" autoComplete="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
        <button type="submit" disabled={status.busy} className={primaryClass}>Link schicken</button>
      </form>
      {status.sent && <p role="status" className="mt-4 text-gray-300">Wenn es zu {status.sent} eine Anmeldung gibt, ist die Mail unterwegs. Schau bitte auch im Spam nach.</p>}
      <ErrorText>{status.error}</ErrorText>
    </Card>
  );
}
