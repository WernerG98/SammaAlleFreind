import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import HighlightRow from "../components/HighlightRow.jsx";
import {
  ALL_IN_UNTIL, allInBlocked, allInOpen, canAdd, canChange, canTransfer, CHANGE_DAYS_BEFORE, CLOSE_HOUR, fullName, MAX_PEOPLE, newDue, newItems, ON_SITE_EXTRA,
  onlineOpen, openItems, openPayments, personDue, PRICE_ALL_IN, PRICE_ALL_SINGLE, priceFor, REFUND_DAYS_BEFORE, seatsLeft, trainById, trainPrice, TRAINS,
} from "./logic.js";
import { useFasching } from "./store.jsx";
import { AddressFields, Band, Card, CopyRow, emptyAddress, ErrorText, euro, formatDate, LinkRow, NameFields, inputClass, primaryClass, smallClass } from "./ui.jsx";
import { compactDangerButtonClass } from "../components/buttonStyles.js";

const ALL_IDS = TRAINS.map((t) => t.id);
const emptyPerson = () => ({ firstName: "", lastName: "", allIn: false, trains: [] });
const UNTIL = formatDate(ALL_IN_UNTIL, { day: "numeric", month: "long" });
const ALL_IN_TEXT = `Alle fünf Züge, einzeln wären es ${euro(PRICE_ALL_SINGLE)}. Band kommt per Post. Nur bis ${UNTIL}.`;
const chosenTrains = (person) => (person.allIn ? ALL_IDS : person.trains);

function PlanChoice({ name, allIn, blocked, onChange }) {
  const option = (value, title, text, disabled) => (
    <label className={`flex gap-3 rounded-lg border px-3 py-3 ${allIn === value ? "border-teal-600 bg-teal-950/40" : "border-gray-800"} ${disabled ? "opacity-50" : "cursor-pointer hover:border-gray-600"}`}>
      <input type="radio" name={name} className="mt-0.5 h-5 w-5 accent-teal-500" checked={allIn === value} disabled={disabled} onChange={() => onChange(value)} />
      <span className="text-gray-100">
        {title}
        <span className="block text-sm text-gray-400">{text}</span>
      </span>
    </label>
  );
  return (
    <div className="space-y-2">
      {option(false, "Einzelne Züge", "Nur die Züge, die du anhakst", false)}
      {option(true, `All-Inclusive für ${euro(PRICE_ALL_IN)}`, blocked || ALL_IN_TEXT, Boolean(blocked))}
    </div>
  );
}

function TrainCheckbox({ train, price, checked, onChange, disabled, note }) {
  return (
    <label
      className={`flex items-center gap-3 rounded-lg border px-3 py-3 ${
        checked ? "border-teal-600 bg-teal-950/40" : "border-gray-800"
      } ${disabled ? "opacity-50" : "cursor-pointer hover:border-gray-600"}`}
    >
      <input type="checkbox" className="h-5 w-5 accent-teal-500" checked={checked} disabled={disabled} onChange={onChange} />
      <Band id={train.id} />
      <span className="flex-1 text-gray-100">
        {train.name}
        <span className="block text-sm text-gray-400">{formatDate(train.date)}{note && ` · ${note}`}</span>
      </span>
      <span className="text-gray-100 tabular-nums">{euro(price)}</span>
    </label>
  );
}

function seatNote(state, train, wanted = 0) {
  if (!canAdd(train.id, state)) return "vorbei";
  if (!onlineOpen(train.id, state)) return "online geschlossen";
  const left = seatsLeft(state, train.id) - wanted;
  if (seatsLeft(state, train.id) === 0) return "ausgebucht";
  return left <= 5 ? `noch ${Math.max(0, left)} frei` : "";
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
  const [address, setAddress] = useState(emptyAddress);
  const [error, setError] = useState("");

  const update = (index, patch) => setPeople((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  const wantedByOthers = (index, id) => people.filter((p, i) => i !== index && chosenTrains(p).includes(id)).length;
  const available = (index, id) => onlineOpen(id, state) && seatsLeft(state, id) - wantedByOthers(index, id) > 0;
  const total = people.reduce((sum, p) => sum + priceFor(chosenTrains(p), p.allIn, state), 0);

  async function submit(e) {
    e.preventDefault();
    const { token, error: message } = await run("createBooking", { email, people, accepted, address });
    if (message) setError(message);
    else navigate(`${base}/zahlung/${token}`);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-100">{title}</h1>
        <a href="#anmelden" className={`${smallClass} mt-3 inline-block`}>Direkt zur Anmeldung</a>
        {children}
        <h2 id="anmelden" className="mt-8 scroll-mt-20 text-xl font-bold text-gray-100">Anmelden</h2>
        <p className="mt-1 text-gray-400">
          Fünf Züge, einzeln oder als All-Inclusive. Getränke sind immer dabei. Mitfahren ab 18, nimm bitte den Ausweis mit.
          Anmelden geht bis zum Vorabend um {CLOSE_HOUR} Uhr. Danach nur noch direkt bei uns und {euro(ON_SITE_EXTRA)} teurer.
        </p>
        <HighlightRow to={`${base}/link`} title="Schon angemeldet?" className="mt-4">Zug dazunehmen, tauschen oder weitergeben</HighlightRow>
      </div>

      {people.map((person, index) => {
        const missing = TRAINS.find((t) => !available(index, t.id));
        const blocked = !allInOpen(state.today) ? `Ging nur bis ${UNTIL}, weil das Band per Post kommt.` : missing && `Geht nicht, ${missing.name} ist ${onlineOpen(missing.id, state) ? "voll" : "vorbei"}`;
        return (
          <Card key={index} title={people.length > 1 ? `Person ${index + 1}` : "Wer fährt mit?"}>
            <div className="grid grid-cols-2 gap-3">
              <input required aria-label="Vorname" placeholder="Vorname" className={inputClass} value={person.firstName} onChange={(e) => update(index, { firstName: e.target.value })} />
              <input required aria-label="Nachname" placeholder="Nachname" className={inputClass} value={person.lastName} onChange={(e) => update(index, { lastName: e.target.value })} />
            </div>
            <div className="mt-4">
              <PlanChoice name={`plan-${index}`} allIn={person.allIn} blocked={person.allIn ? null : blocked} onChange={(allIn) => update(index, { allIn })} />
            </div>
            {!person.allIn && <div className="mt-4 space-y-2">
              {TRAINS.map((train) => {
                const checked = person.trains.includes(train.id);
                return (
                  <TrainCheckbox
                    key={train.id}
                    train={train}
                    price={train.price}
                    checked={checked}
                    disabled={!checked && !available(index, train.id)}
                    note={seatNote(state, train, wantedByOthers(index, train.id))}
                    onChange={() =>
                      update(index, { trains: checked ? person.trains.filter((id) => id !== train.id) : [...person.trains, train.id] })
                    }
                  />
                );
              })}
            </div>}
            {!person.allIn && !blocked && priceFor(person.trains, false, state) >= PRICE_ALL_IN && (
              <div className="mt-3 rounded-lg border border-teal-700 px-3 py-3 text-sm text-gray-200">
                Für {euro(PRICE_ALL_IN)} bekommst du alle fünf Züge.
                <button type="button" className={`${smallClass} mt-2 block`} onClick={() => update(index, { allIn: true })}>All-Inclusive nehmen</button>
              </div>
            )}
            <div>
              {people.length > 1 && (
                <button type="button" className={`${compactDangerButtonClass} mt-3`} onClick={() => setPeople((prev) => prev.filter((_, i) => i !== index))}>
                  Person entfernen
                </button>
              )}
            </div>
          </Card>
        );
      })}

      <button type="button" className={`${smallClass} w-full`} disabled={people.length >= MAX_PEOPLE} onClick={() => setPeople((prev) => [...prev, emptyPerson()])}>
        Noch eine Person mitzahlen
      </button>

      {people.some((p) => p.allIn) && (
        <Card title={people.filter((p) => p.allIn).length > 1 ? "Wohin sollen die Bänder?" : "Wohin soll das Band?"}>
          <AddressFields value={address} onChange={setAddress} />
        </Card>
      )}

      <Card>
        <label className="block text-sm text-gray-300 mb-1" htmlFor="email">E-Mail</label>
        <input id="email" required type="email" autoComplete="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
        <p className="mt-2 text-sm text-gray-400">Dahin schicken wir die Bezahldaten und deinen persönlichen Link.</p>
      </Card>

      <div className="space-y-2 rounded-lg border border-amber-800 bg-amber-950/40 p-4 text-sm text-amber-200">
        <p>
          Das Geld wird nur bis {REFUND_DAYS_BEFORE} Tage vor dem jeweiligen Zug zurückerstattet, bei All-Inclusive bis {UNTIL}. Danach
          ist eine Rückerstattung nicht mehr möglich. Schreib uns dafür über das Kontaktformular auf der Startseite.
        </p>
        <p>Weitergeben kannst du deinen Platz bis {CHANGE_DAYS_BEFORE} Tage vorher, einzelne Züge auch tauschen.</p>
        <p>
          Bezahlt wird nach der Anmeldung per PayPal oder Überweisung. Fest dabei bist du erst, wenn deine Zahlung bei uns
          angekommen und bestätigt ist.
        </p>
        <label className="flex items-center gap-3 pt-1 font-medium">
          <input required type="checkbox" className="h-5 w-5 shrink-0 accent-teal-500" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
          Ich habe das gelesen und bin einverstanden.
        </label>
      </div>

      <div className="sticky bottom-0 -mx-4 px-4 py-3 bg-gray-900 border-t border-gray-800 space-y-2">
        <ErrorText>{error}</ErrorText>
        {!ready && <p className="text-sm text-amber-300">{NOT_READY}</p>}
        <div className="flex items-center gap-4">
          <p className="text-gray-400 text-sm">
            Gesamt
            <span className="block text-2xl font-bold text-gray-100 tabular-nums">{euro(total)}</span>
          </p>
          <button type="submit" disabled={total === 0 || !ready} className={primaryClass}>Weiter zum Bezahlen</button>
        </div>
      </div>
    </form>
  );
}

function NotFound() {
  const { base } = useFasching();
  return (
    <Card title="Anmeldung nicht gefunden">
      <p className="text-gray-400">Wahrscheinlich ist die Reservierung verfallen, weil 30 Minuten lang kein Bezahlweg gewählt wurde.</p>
      <LinkRow to={base} title="Neu anmelden" className="mt-3" />
    </Card>
  );
}

function ItemList({ items }) {
  // Offene Züge, die zum All-Inclusive-Paket gehören, stehen nicht noch einmal einzeln da.
  const listed = items.filter(({ person, trainId }) => !trainId || !person.trains[trainId].pack);
  return (
    <ul className="space-y-1.5">
      {listed.map(({ person, trainId }) => (
        <li key={person.id + trainId} className="flex items-center gap-2 text-gray-300">
          {trainId ? <><Band id={trainId} /> {trainById(trainId).name}{person.trains[trainId].swapFrom && ` statt ${trainById(person.trains[trainId].swapFrom).name}`}</> : "All-Inclusive, alle fünf Züge"}
          <span className="text-gray-500">{fullName(person)}</span>
        </li>
      ))}
    </ul>
  );
}

const isWebLink = (value) => /^https?:\/\//i.test(value || "");

/** Angekündigte Zahlung: was der Gast bei PayPal oder in der Banking-App einträgt. */
function PaymentCard({ booking, payment }) {
  const { state, run, pay } = useFasching();
  const [notice, setNotice] = useState("");
  const paypal = payment.method === "PayPal";
  return (
    <Card title={`${paypal ? "Mit PayPal zahlen" : "Überweisen"}: ${payment.code}`}>
      <ItemList items={payment.items} />
      <div className="mt-3 divide-y divide-gray-800 border-t border-gray-800">
        {!paypal && pay.holder && <CopyRow label="Empfänger" value={pay.holder} />}
        {!paypal && <CopyRow label="IBAN" value={pay.iban || "schicken wir dir noch"} copy={pay.iban} />}
        {!paypal && pay.bic && <CopyRow label="BIC" value={pay.bic} />}
        {paypal && !isWebLink(pay.paypal) && <CopyRow label="PayPal" value={pay.paypal || "schicken wir dir noch"} copy={pay.paypal} />}
        <CopyRow label="Betrag" value={<strong className="text-lg">{euro(payment.amount)}</strong>} copy={String(payment.amount)} />
        <CopyRow label={paypal ? "Mitteilung" : "Verwendungszweck"} value={<strong className="text-lg">{payment.code}</strong>} copy={payment.code} />
      </div>
      {paypal && isWebLink(pay.paypal) && (
        <a href={pay.paypal} target="_blank" rel="noreferrer" className={`${primaryClass} mt-3 block text-center`}>PayPal öffnen</a>
      )}
      <p className="mt-3 text-sm text-gray-400">
        Bitte genau {payment.code} dazuschreiben, daran erkennen wir diese Zahlung. Schon erledigt? Dann musst du nichts mehr tun, wir haken sie von Hand ab und geben dir per Mail Bescheid.
      </p>
      {(paypal ? pay.iban && canTransfer(booking, state.today, payment.no) : pay.paypal) && (
        <button
          type="button"
          className={`${smallClass} w-full mt-4 py-3`}
          onClick={async () => setNotice((await run("choosePayment", paypal ? "Überweisung" : "PayPal", payment.no)).error || "")}
        >
          {paypal ? "Doch lieber überweisen" : "Doch lieber mit PayPal"}
        </button>
      )}
      <ErrorText>{notice}</ErrorText>
    </Card>
  );
}

export function PaymentPage() {
  const { state, run, base, token, pay } = useFasching();
  const [notice, setNotice] = useState("");
  const booking = state.bookings[0];
  if (!booking) return <NotFound />;

  const fresh = newItems(booking);
  const payments = openPayments(booking);
  const manageLink = (
    <Link to={`${base}/meine/${token}`} className={`${smallClass} block text-center mt-4`}>Meine Züge ansehen und ändern</Link>
  );

  if (openItems(booking).length === 0) {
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
            All-Inclusive: Das Band kommt per Post an {booking.address.street}, {booking.address.zip} {booking.address.city}. Es gilt für alle fünf Züge, bitte jedes Mal mitnehmen.
          </p>
        )}
        {booking.persons.some((p) => !p.allIn) && <p className="mt-3 text-sm text-gray-400">Einzelne Züge: Am Zugtag reicht der Name, dann gibt es das Band.</p>}
        {manageLink}
      </Card>
    );
  }

  const tooLate = !canTransfer(booking, state.today);
  const choose = async (method) => setNotice((await run("choosePayment", method)).error || "");
  return (
    <div className="space-y-4">
      {fresh.length > 0 && (
        <Card title={payments.length ? "Neu dazu" : "Noch zu zahlen"}>
          <ItemList items={fresh} />
          <p className="mt-4 text-3xl font-bold text-gray-100 tabular-nums">{euro(newDue(booking))}</p>
          {booking.payments.length > 0 && <p className="mt-1 text-sm text-gray-400">Nur das Neue, alles Frühere ist schon abgezogen.</p>}
          <p className="mt-1 text-sm text-gray-400">Der Platz ist 30 Minuten reserviert. Wie möchtest du zahlen?</p>
          <div className="mt-4 space-y-2">
            {pay.paypal && <button type="button" className={primaryClass} onClick={() => choose("PayPal")}>Mit PayPal</button>}
            {pay.iban && <button type="button" className={primaryClass} disabled={tooLate} onClick={() => choose("Überweisung")}>Mit Überweisung</button>}
          </div>
          {pay.iban && tooLate && <p className="mt-2 text-sm text-gray-400">Für eine Überweisung ist es zu knapp.</p>}
          <ErrorText>{notice}</ErrorText>
        </Card>
      )}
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
                <Band id={t.id} /> {t.name}{trainPrice(t.id, state) > entry.price && `, ${euro(trainPrice(t.id, state) - entry.price)} mehr`}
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
        <p className="text-gray-100">All-Inclusive</p>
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
            <p className="text-sm text-gray-400">All-Inclusive geht nur ganz auf jemand anderen über. Das Band gibst du selbst weiter.</p>
            <NameFields value={name} onChange={setName} />
            <button type="submit" className={smallClass}>All-Inclusive weitergeben</button>
          </form>
        )}
      </div>
    );
  }
  if (person.allIn) {
    return (
      <div className={box}>
        <span className="flex-1 text-gray-100">All-Inclusive<span className="block text-sm text-amber-300">noch {euro(personDue(person))} zu zahlen</span></span>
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
          {person.paid >= PRICE_ALL_IN ? "All-Inclusive ohne Aufpreis" : `All-Inclusive für ${euro(PRICE_ALL_IN - person.paid)}${person.paid > 0 ? " Aufpreis" : ""}`}
          <span className="block text-sm text-gray-400">Alle fünf Züge, nur bis {UNTIL}</span>
        </span>
        {!open && <button type="button" className={smallClass} onClick={() => setOpen(true)}>Wechseln</button>}
      </div>
      {open && (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-gray-400">Wohin soll das Band?</p>
          <AddressFields value={address} onChange={setAddress} />
          <button type="submit" className={smallClass}>Zu All-Inclusive wechseln</button>
        </div>
      )}
    </form>
  );
}

export function ManagePage() {
  const { state, run, base, token, title } = useFasching();
  const navigate = useNavigate();
  const [picked, setPicked] = useState([]); // "personId|trainId"
  const [message, setMessage] = useState(null);
  const booking = state.bookings[0];
  if (!booking) return <NotFound />;

  const additions = picked
    .map((key) => key.split("|"))
    .map(([personId, trainId]) => ({ personId, trainId }))
    .filter(({ personId, trainId }) => booking.persons.some((p) => p.id === personId && !p.trains[trainId]));
  const previewDue = booking.persons.reduce((sum, p) => {
    const trains = { ...p.trains };
    for (const a of additions) if (a.personId === p.id) trains[a.trainId] = { state: "open", price: trainPrice(a.trainId, state) };
    return sum + personDue({ ...p, trains });
  }, 0);
  const announced = openPayments(booking).reduce((sum, p) => sum + p.amount, 0);
  const hasNew = additions.length > 0 || newItems(booking).length > 0;

  async function report(pending, success, swappedTo) {
    const { error, state: next } = await pending;
    const unpaidSwap = swappedTo && !error && next?.bookings[0]?.persons.some((p) => p.trains[swappedTo]?.swapFrom);
    if (unpaidSwap) return navigate(`${base}/zahlung/${token}`);
    setMessage(error ? { error } : { success });
  }
  async function checkout() {
    const { error } = await run("addTrains", additions);
    if (error) return setMessage({ error });
    setPicked([]);
    navigate(`${base}/zahlung/${token}`);
  }

  async function upgrade(personId, address) {
    const { error } = await run("upgradeToAllIn", personId, address);
    if (error) return setMessage({ error });
    navigate(`${base}/zahlung/${token}`);
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-100">Meine Züge</h1>
        <p className="mt-1 text-gray-400">{title}, Anmeldung {booking.code}</p>
      </div>
      {message?.success && <p role="status" className="rounded-lg border border-emerald-800 bg-emerald-950/40 px-3 py-2 text-emerald-200">{message.success}</p>}
      <ErrorText>{message?.error}</ErrorText>

      {booking.persons.map((person) => (
        <Card key={person.id} title={fullName(person)}>
          <AllInStatus
            {...{ state, booking, person }}
            onUpgrade={(address) => upgrade(person.id, address)}
            onPassOn={(name) => report(run("passOnAllIn", person.id, name), `All-Inclusive an ${name.firstName} weitergegeben.`)}
            onCancel={() => report(run("cancelAllIn", person.id), "All-Inclusive entfernt.")} />
          <ul className="space-y-2">
            {TRAINS.map((train) => {
              const entry = person.trains[train.id];
              if (entry?.state === "paid") return <PaidTrain key={train.id + (entry.swapTo || "")} {...{ person, train, report }} />;
              if (entry) {
                return (
                  <li key={train.id} className="flex items-center gap-3 rounded-lg border border-amber-900 bg-amber-950/20 px-3 py-3">
                    <Band id={train.id} />
                    <span className="flex-1 text-gray-100">{train.name}<span className="block text-sm text-amber-300">{entry.swapFrom ? `Tausch gegen ${trainById(entry.swapFrom).name}, ` : ""}{entry.pay ? "wartet, bis wir die Zahlung sehen" : "noch nicht bezahlt"}</span></span>
                    {!entry.pack && <button type="button" className={smallClass} onClick={() => report(run("removeOpenTrain", person.id, train.id), `${train.name} entfernt.`)}>Entfernen</button>}
                  </li>
                );
              }
              const key = `${person.id}|${train.id}`;
              const checked = picked.includes(key);
              const others = additions.filter((a) => a.trainId === train.id && a.personId !== person.id).length;
              return (
                <li key={train.id}>
                  <TrainCheckbox
                    train={train}
                    price={train.price}
                    checked={checked}
                    disabled={!checked && (!onlineOpen(train.id, state) || seatsLeft(state, train.id) - others < 1)}
                    note={seatNote(state, train, others)}
                    onChange={() => setPicked((prev) => (checked ? prev.filter((k) => k !== key) : [...prev, key]))}
                  />
                </li>
              );
            })}
          </ul>
        </Card>
      ))}

      {(hasNew || announced > 0) && (
        <div className="sticky bottom-0 -mx-4 px-4 py-3 bg-gray-900 border-t border-gray-800 flex items-center gap-4">
          <p className="text-gray-400 text-sm whitespace-nowrap">
            {hasNew ? "Neu zu zahlen" : "Noch nicht abgehakt"}
            <span className="block text-2xl font-bold text-gray-100 tabular-nums">{euro(hasNew ? previewDue - announced : announced)}</span>
          </p>
          <button type="button" className={primaryClass} onClick={checkout}>{hasNew ? "Bezahlen" : "Zahlung ansehen"}</button>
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
