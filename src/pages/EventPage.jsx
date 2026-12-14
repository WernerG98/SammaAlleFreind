import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { downloadEventIcs } from "../lib/ics.js";
import Honeypot from "../components/Honeypot.jsx";
import AlreadyRegisteredBox from "../components/AlreadyRegisteredBox.jsx";
import CapacityBar from "../components/CapacityBar.jsx";
import Skeleton from "../components/Skeleton.jsx";
import StickyCta from "../components/StickyCta.jsx";
import AttendeesStrip from "../components/AttendeesStrip.jsx";
import { ATTENDEES_SHOWN_FROM } from "../lib/attendees.js";
import { formatDeadlineHint } from "../lib/deadline.js";
import { useToast } from "../components/Toast.jsx";
import { timeSuffix } from "../lib/eventTime.js";
import { buttonClass, textLinkClass, compactButtonClass, compactDangerButtonClass } from "../components/buttonStyles.js";

function EventFlyer({ event }) {
  if (!event.imageUrl) return null;
  return (
    <a href={event.imageUrl} target="_blank" rel="noreferrer" className="mt-4 mb-2 block" title="Flyer groß anzeigen">
      <img
      src={event.mediumUrl || event.imageUrl}
      alt={`Flyer: ${event.title}`}
      onError={(e) => {
        if (e.currentTarget.dataset.fallback) return;
        e.currentTarget.dataset.fallback = "1";
        e.currentTarget.src = event.imageUrl;
      }}
      className="mx-auto block w-auto max-w-full max-h-[60vh] rounded-xl shadow-md cursor-zoom-in"
    />
    </a>
  );
}

function AddToCalendarButton({ event }) {
  return (
    <button
      type="button"
      onClick={() => downloadEventIcs(event)}
      className={`${buttonClass} mt-2`}
    >
      <span aria-hidden="true">📅</span>
      Zum Kalender hinzufügen
    </button>
  );
}

const WAITLIST_OPTION = "__waitlist__";

function ShareButton({ event }) {
  const toast = useToast();

  async function handleShare() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: event.title, text: `Schau dir "${event.title}" an!`, url });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return; // user cancelled the share sheet
        // any other failure (e.g. share not permitted here): fall back to copying the link
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("Link kopiert!");
    } catch {
      toast("Kopieren fehlgeschlagen.", "error");
    }
  }

  return (
    <button
      type="button"
      onClick={handleShare}
      className={`${buttonClass} mt-2`}
    >
      <span aria-hidden="true">🔗</span>
      Teilen
    </button>
  );
}

export default function EventPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [event, setEvent] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [waitlistDone, setWaitlistDone] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [showPasswordInput, setShowPasswordInput] = useState(false);
  const [accessPassword, setAccessPassword] = useState("");
  const [unlockError, setUnlockError] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [gasModalOpen, setGasModalOpen] = useState(false);
  const [showVollgasImage, setShowVollgasImage] = useState(false);
  const [vollgasCountdown, setVollgasCountdown] = useState(5);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    busId: "",
    newsletterOptIn: false,
    comment: "",
    address: { street: "", zip: "", city: "" },
    website: "",
  });
  const [additionalPeople, setAdditionalPeople] = useState([]);

  function updateAdditionalPerson(index, field, value) {
    setAdditionalPeople((prev) => prev.map((p, i) => (i === index ? { ...p, [field]: value } : p)));
  }

  function removeAdditionalPerson(index) {
    setAdditionalPeople((prev) => prev.filter((_, i) => i !== index));
  }

  useEffect(() => {
    api
      .get(`/events/${slug}`)
      .then(setEvent)
      .catch((err) => setError(err.message));
  }, [slug]);

  async function handleUnlock(e) {
    e.preventDefault();
    setUnlockError("");
    setUnlocking(true);
    try {
      const trimmedPassword = passwordInput.trim();
      const unlocked = await api.get(`/events/${slug}?password=${encodeURIComponent(trimmedPassword)}`);
      if (unlocked.locked) {
        setUnlockError("Falsches Passwort.");
      } else {
        setAccessPassword(trimmedPassword);
        setEvent(unlocked);
      }
    } catch (err) {
      setUnlockError(err.message);
    } finally {
      setUnlocking(false);
    }
  }

  async function submitRegistration() {
    setError("");
    setSubmitting(true);
    try {
      const result = await api.post("/register", {
        eventId: event.id,
        ...form,
        additionalPeople,
        password: accessPassword,
      });
      navigate(`/anmeldung/${result.id}/zahlung`);
    } catch (err) {
      if (err.data?.registrationId) {
        navigate(`/anmeldung/${err.data.registrationId}/zahlung`);
        return;
      }
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (form.busId === WAITLIST_OPTION) {
      await submitWaitlist();
      return;
    }
    if (event?.slug === "ausflug-haslinger-hof-2026") {
      setGasModalOpen(true);
      return;
    }
    await submitRegistration();
  }

  function handleVollgas() {
    setGasModalOpen(false);
    setVollgasCountdown(5);
    setShowVollgasImage(true);
  }

  function handleKeinGas() {
    const audio = new Audio("/keingas.mp3");
    audio.volume = 0.75;
    audio.play().catch(() => {});
    setTimeout(() => audio.pause(), 3000);
  }

  useEffect(() => {
    if (!showVollgasImage) return;
    if (vollgasCountdown <= 0) {
      setShowVollgasImage(false);
      submitRegistration();
      return;
    }
    const timer = setTimeout(() => setVollgasCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [showVollgasImage, vollgasCountdown]);

  async function submitWaitlist() {
    setError("");
    setSubmitting(true);
    try {
      await api.post("/register", {
        eventId: event.id,
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        website: form.website,
        waitlist: true,
        password: accessPassword,
      });
      setWaitlistDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (error && !event) {
    return <p className="max-w-lg mx-auto px-1 pt-2 pb-8 sm:px-4 sm:pb-12 text-red-400">{error}</p>;
  }
  if (!event) {
    return (
      <div className="max-w-lg mx-auto px-1 pt-2 pb-8 sm:px-4 sm:pb-12">
        <Skeleton className="h-48 w-full rounded-xl mb-6" />
        <Skeleton className="h-7 w-2/3 mb-3" />
        <Skeleton className="h-4 w-1/2 mb-2" />
        <Skeleton className="h-4 w-1/3 mb-6" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    );
  }
  if (event.locked) {
    return (
      <div className="max-w-lg mx-auto px-1 pt-2 pb-8 sm:px-4 sm:pb-12">
        <h1 className="text-2xl font-bold text-gray-100">{event.title}</h1>
        <p className="mt-2 text-amber-400 font-semibold">
          {event.isPrivate ? "🔒 Privat" : "🔒 Vorabzugang"}, nur mit Passwort sichtbar.
        </p>
        {event.registrationDeadline && (
          <p className="mt-1 text-sm text-gray-400">
            Anmeldefrist:{" "}
            {new Date(event.registrationDeadline).toLocaleDateString("de-DE", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            })}
          </p>
        )}
        <p className="mt-1 text-sm text-gray-400">
          {event.pricePerPerson
            ? `${Number(event.pricePerPerson).toLocaleString("de-DE", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })} € pro Person`
            : "Kostenlos"}
        </p>

        <form onSubmit={handleUnlock} className="mt-8 space-y-4 bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-sm">
          <div>
            <label className="block text-sm font-medium mb-1 text-gray-300">Passwort</label>
            <div className="relative">
              <input
                required
                type={showPasswordInput ? "text" : "password"}
                autoFocus
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg pl-3 pr-16 py-2 focus:outline-none focus:border-teal-500"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPasswordInput((s) => !s)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 hover:text-gray-200"
              >
                {showPasswordInput ? "Verbergen" : "Anzeigen"}
              </button>
            </div>
          </div>
          {unlockError && <p className="text-sm text-red-400">{unlockError}</p>}
          <button
            type="submit"
            disabled={unlocking}
            className="w-full bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white rounded-lg py-2 font-medium shadow-md shadow-amber-950/30 disabled:opacity-50 active:scale-[0.98] transition-all"
          >
            {unlocking ? "Wird geprüft…" : "Freischalten"}
          </button>
        </form>
      </div>
    );
  }
  if (event.comingSoon) {
    return (
      <div className="max-w-lg mx-auto px-1 pt-2 pb-28 sm:px-4 md:pb-12">
        <h1 className="text-2xl font-bold text-gray-100">{event.title}</h1>
        {event.isExternal && (
          <p className="mt-2 text-xs text-amber-300 bg-amber-950/40 border border-amber-800 rounded-lg px-3 py-2 inline-block">
            🤝 Veranstaltet von {event.externalOrganizer || "einem externen Verein"}
            {event.externalContactEmail && (
              <>
                {" "}
                · Kontakt:{" "}
                <a href={`mailto:${event.externalContactEmail}`} className={textLinkClass}>
                  {event.externalContactEmail}
                </a>
              </>
            )}
          </p>
        )}
        {event.eventDate && (
          <p className="text-sm text-gray-400 mt-1">
            {new Date(event.eventDate).toLocaleDateString("de-DE", {
              timeZone: "Europe/Berlin",
              weekday: "long",
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            })}
            {timeSuffix(event.eventDate)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {event.eventDate && <AddToCalendarButton event={event} />}
          <ShareButton event={event} />
        </div>
        <p className="mt-2 text-teal-400 font-semibold">✨ Coming Soon. Details folgen in Kürze.</p>
        <EventFlyer event={event} />
        {event.description && (
          <div className="mt-4 text-gray-300" dangerouslySetInnerHTML={{ __html: event.description }} />
        )}

        {event.collectInterest && event.waitlistCount >= 5 && (
          <AttendeesStrip icon="🔥" className="mt-6">
            {event.waitlistCount} sind schon dabei
          </AttendeesStrip>
        )}

        {event.collectInterest && !waitlistDone && (
          <StickyCta targetId="vormerken" label="🙋 Wer wär dabei? Vormerken" />
        )}

        {event.collectInterest &&
          (waitlistDone ? (
            <div className="mt-6 bg-gradient-to-br from-emerald-950/60 to-emerald-900/20 border border-emerald-800 rounded-xl p-5 text-emerald-300">
              🙋 Danke, du bist vorgemerkt! Sobald die Veranstaltung feststeht, melden wir uns per E-Mail bei dir.
              Angemeldet bist du damit noch nicht.
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitWaitlist();
              }}
              id="vormerken"
              className="mt-6 scroll-mt-24 space-y-4 bg-gray-900 border border-teal-800 rounded-xl p-6 shadow-sm"
            >
              <Honeypot value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
              <div>
                <h2 className="font-semibold text-gray-100">🙋 Wer wär dabei?</h2>
                <p className="text-sm text-gray-400 mt-1">
                  Termin, Preis und Details stehen noch nicht fest. Lass dich unverbindlich vormerken, wir melden
                  uns per E-Mail, sobald es konkret wird.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1 text-gray-300">Vorname</label>
                  <input
                    required
                    className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-500"
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1 text-gray-300">Name</label>
                  <input
                    required
                    className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-500"
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1 text-gray-300">E-Mail-Adresse</label>
                <input
                  required
                  type="email"
                  className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-500"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>

              {error && <p className="text-sm text-red-400">{error}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white rounded-lg py-2 font-medium shadow-md shadow-teal-950/30 disabled:opacity-50 active:scale-[0.98] transition-all"
              >
                {submitting ? "Wird gesendet…" : "Ich wär dabei"}
              </button>
            </form>
          ))}
      </div>
    );
  }

  if (event.noRegistrationRequired) {
    return (
      <div className="max-w-lg mx-auto px-1 pt-2 pb-8 sm:px-4 sm:pb-12">

        <h1 className="text-2xl font-bold text-gray-100">{event.title}</h1>
        {event.isExternal && (
          <p className="mt-2 text-xs text-amber-300 bg-amber-950/40 border border-amber-800 rounded-lg px-3 py-2 inline-block">
            🤝 Veranstaltet von {event.externalOrganizer || "einem externen Verein"}
            {event.externalContactEmail && (
              <>
                {" "}
                · Kontakt:{" "}
                <a href={`mailto:${event.externalContactEmail}`} className={textLinkClass}>
                  {event.externalContactEmail}
                </a>
              </>
            )}
          </p>
        )}
        {event.eventDate && (
          <p className="text-sm text-gray-400 mt-1">
            {new Date(event.eventDate).toLocaleDateString("de-DE", {
              timeZone: "Europe/Berlin",
              weekday: "long",
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            })}
            {timeSuffix(event.eventDate)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {event.eventDate && <AddToCalendarButton event={event} />}
          <ShareButton event={event} />
        </div>
        <EventFlyer event={event} />
        {event.description && (
          <div className="mt-4 text-gray-300" dangerouslySetInnerHTML={{ __html: event.description }} />
        )}

        <div className="mt-8 bg-teal-950/40 border border-teal-800 rounded-xl p-5 text-teal-300">
          🎉 Diese Veranstaltung ist öffentlich zugänglich, eine Anmeldung ist nicht nötig, komm einfach vorbei!
        </div>
      </div>
    );
  }

  const availableBuses = event.buses.filter((b) => b.enabled && (b.remaining === null || b.remaining > 0));
  const allFull = availableBuses.length === 0;
  const deadlinePassed = !event.registrationOpen;
  const isWaitlistSelected = form.busId === WAITLIST_OPTION;
  const deadlineHint = formatDeadlineHint(event.registrationDeadline);
  const hasUnlimitedSlot = event.buses.some((b) => b.enabled && b.remaining === null);
  const registeredTotal = event.buses.reduce((sum, b) => sum + (b.registered || 0), 0);

  return (
    <div className="max-w-lg mx-auto px-1 pt-2 pb-28 sm:px-4 md:pb-12">

      <h1 className="text-2xl font-bold text-gray-100">{event.title}</h1>
      {event.isExternal && (
        <p className="mt-2 text-xs text-amber-300 bg-amber-950/40 border border-amber-800 rounded-lg px-3 py-2 inline-block">
          🤝 Veranstaltet von {event.externalOrganizer || "einem externen Verein"}
          {event.externalContactEmail && (
            <>
              {" "}
              · Kontakt:{" "}
              <a href={`mailto:${event.externalContactEmail}`} className={textLinkClass}>
                {event.externalContactEmail}
              </a>
            </>
          )}
        </p>
      )}
      <p className="text-sm text-gray-400 mt-1">
        {new Date(event.eventDate).toLocaleDateString("de-DE", {
          timeZone: "Europe/Berlin",
          weekday: "long",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        })}
        {timeSuffix(event.eventDate)}
      </p>
      <div className="flex flex-wrap gap-2">
        <AddToCalendarButton event={event} />
        <ShareButton event={event} />
      </div>
      {event.registrationDeadline && !deadlinePassed && (
        <p className="text-sm text-gray-400">
          Anmeldeschluss:{" "}
          {new Date(event.registrationDeadline).toLocaleDateString("de-DE", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
          })}
          {deadlineHint && (
            <span className={`ml-2 font-semibold ${deadlineHint.urgent ? "text-red-300" : "text-amber-300"}`}>
              ⏰ {deadlineHint.text}
            </span>
          )}
        </p>
      )}
      <EventFlyer event={event} />
      {event.description && (
        <div className="mt-4 text-gray-300" dangerouslySetInnerHTML={{ __html: event.description }} />
      )}

      {hasUnlimitedSlot && registeredTotal >= ATTENDEES_SHOWN_FROM && (
        <AttendeesStrip className="mt-6">
          {registeredTotal} Personen sind dabei
        </AttendeesStrip>
      )}

      <AlreadyRegisteredBox slug={event.slug} />

      {deadlinePassed ? (
        <div className="mt-8 bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-sm">
          <p className="text-red-400 font-medium">Die Anmeldefrist für diese Veranstaltung ist abgelaufen.</p>
        </div>
      ) : waitlistDone ? (
        <div className="mt-8 bg-gradient-to-br from-emerald-950/60 to-emerald-900/20 border border-emerald-800 rounded-xl p-5 text-emerald-300">
          ✋ Danke! Du stehst jetzt auf der Warteliste, wir melden uns, sobald ein Platz frei wird.
        </div>
      ) : (
        <form
          id="anmeldung"
          onSubmit={handleSubmit}
          className="mt-8 scroll-mt-24 space-y-4 bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-sm"
        >
          <Honeypot value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
          <h2 className="font-semibold text-gray-100">Anmeldung</h2>

          <div>
            <label className="block text-sm font-medium mb-2 text-gray-300">Slot</label>
            {allFull && <p className="text-sm text-red-400 mb-2">Alle Slots sind ausgebucht.</p>}
            <div className="grid grid-cols-2 gap-2">
              {event.buses.map((bus) => {
                const full = bus.enabled && bus.remaining === 0;
                const comingSoonBus = !bus.enabled;
                const disabled = full || comingSoonBus;
                const selectable = !full && !comingSoonBus;
                const selected = form.busId === bus.id;
                return (
                  <div
                    key={bus.id}
                    role={selectable ? "button" : undefined}
                    tabIndex={selectable ? 0 : undefined}
                    onClick={selectable ? () => setForm({ ...form, busId: bus.id }) : undefined}
                    onKeyDown={
                      selectable
                        ? (e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setForm({ ...form, busId: bus.id });
                            }
                          }
                        : undefined
                    }
                    className={`rounded-lg border-2 px-3 py-2 text-left text-sm transition-colors ${
                      disabled
                        ? "bg-gray-800 border-gray-700 text-gray-400"
                        : selected
                          ? "border-teal-500 bg-teal-950/40 text-teal-300 cursor-pointer"
                          : "border-gray-700 text-gray-300 hover:border-teal-600 cursor-pointer"
                    }`}
                  >
                    <span className="font-medium flex items-center gap-1">
                      {disabled && <span aria-hidden="true">{comingSoonBus ? "⏳" : "🔒"}</span>}
                      {bus.name}
                    </span>
                    <span className="block text-xs mt-0.5">
                      {comingSoonBus
                        ? "Bei genügend Nachfrage"
                        : full
                          ? "ausgebucht"
                          : bus.remaining === null
                            ? "unbegrenzt verfügbar"
                            : `noch ${bus.remaining} Plätze frei`}
                    </span>
                    {!comingSoonBus && <CapacityBar capacity={bus.capacity} remaining={bus.remaining} className="mt-1.5" />}
                  </div>
                  );
                })}
                {allFull && (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setForm({ ...form, busId: WAITLIST_OPTION });
                      setAdditionalPeople([]);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setForm({ ...form, busId: WAITLIST_OPTION });
                        setAdditionalPeople([]);
                      }
                    }}
                    className={`rounded-lg border-2 px-3 py-2 text-left text-sm cursor-pointer transition-colors ${
                      isWaitlistSelected
                        ? "border-teal-500 bg-teal-950/40 text-teal-300"
                        : "border-gray-700 text-gray-300 hover:border-teal-600"
                    }`}
                  >
                    <span className="font-medium flex items-center gap-1">
                      <span aria-hidden="true">✋</span>
                      Warteliste
                    </span>
                    <span className="block text-xs mt-0.5">
                      Wir melden uns, wenn ein Platz frei wird
                      {event.waitlistCount > 0 &&
                        ` · ${event.waitlistCount} ${event.waitlistCount === 1 ? "wartet" : "warten"} schon`}
                    </span>
                  </div>
                )}
              </div>
            {isWaitlistSelected && (
              <p className="mt-2 text-xs text-teal-300">
                Die Warteliste gilt nur für Einzelpersonen, damit wir dich per E-Mail erreichen können. Weitere
                Personen tragen sich bitte jeweils einzeln mit ihrer eigenen E-Mail-Adresse ein.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-300">Vorname</label>
              <input
                required
                className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-500"
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-300">Name</label>
              <input
                required
                className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-500"
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 text-gray-300">E-Mail-Adresse</label>
            <input
              required
              type="email"
              className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-500"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            {form.busId && !isWaitlistSelected && (
              <p className="text-xs text-gray-400 mt-1">
                Gilt auch für weitere Personen unten, sie dürfen dieselbe E-Mail-Adresse haben.
              </p>
            )}
          </div>

          {form.busId && !isWaitlistSelected && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-medium text-gray-300">Weitere Personen (optional)</label>
                <button
                  type="button"
                  onClick={() => setAdditionalPeople([...additionalPeople, { firstName: "", lastName: "" }])}
                  className={compactButtonClass}
                >
                  + Person hinzufügen
                </button>
              </div>
              {additionalPeople.length > 0 && (
                <div className="space-y-2">
                  {additionalPeople.map((person, i) => (
                    <div key={i} className="flex gap-2">
                      <input
                        required
                        placeholder="Vorname"
                        className="flex-1 min-w-0 border border-gray-700 bg-gray-800 text-gray-100 placeholder-gray-500 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-teal-500"
                        value={person.firstName}
                        onChange={(e) => updateAdditionalPerson(i, "firstName", e.target.value)}
                      />
                      <input
                        required
                        placeholder="Nachname"
                        className="flex-1 min-w-0 border border-gray-700 bg-gray-800 text-gray-100 placeholder-gray-500 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-teal-500"
                        value={person.lastName}
                        onChange={(e) => updateAdditionalPerson(i, "lastName", e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => removeAdditionalPerson(i)}
                        aria-label="Person entfernen"
                        className={compactDangerButtonClass}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {event.addressRequired && !isWaitlistSelected && (
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1 text-gray-300" htmlFor="address-street">Straße und Hausnummer</label>
                <input
                  required
                  id="address-street"
                  autoComplete="street-address"
                  className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-500"
                  value={form.address.street}
                  onChange={(e) => setForm({ ...form, address: { ...form.address, street: e.target.value } })}
                />
              </div>
              <div className="grid grid-cols-[7rem_1fr] gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1 text-gray-300" htmlFor="address-zip">PLZ</label>
                  <input
                    required
                    id="address-zip"
                    autoComplete="postal-code"
                    inputMode="numeric"
                    pattern="[0-9]{4,5}"
                    title="4 oder 5 Ziffern"
                    className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-500"
                    value={form.address.zip}
                    onChange={(e) => setForm({ ...form, address: { ...form.address, zip: e.target.value } })}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1 text-gray-300" htmlFor="address-city">Ort</label>
                  <input
                    required
                    id="address-city"
                    autoComplete="address-level2"
                    className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-500"
                    value={form.address.city}
                    onChange={(e) => setForm({ ...form, address: { ...form.address, city: e.target.value } })}
                  />
                </div>
              </div>
              <p className="text-xs text-gray-400">
                Wir schicken alles per Post an diese Adresse
                {additionalPeople.length > 0 ? ", auch für die weiteren Personen." : "."}
              </p>
            </div>
          )}

          {event.commentsEnabled && !isWaitlistSelected && (
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-300">Kommentar (optional)</label>
              <textarea
                rows={3}
                className="w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-500"
                value={form.comment}
                onChange={(e) => setForm({ ...form, comment: e.target.value })}
              />
            </div>
          )}

          {!isWaitlistSelected && (
            <div>
              <label className="flex items-center gap-2 text-sm text-gray-300">
                <input
                  type="checkbox"
                  checked={form.newsletterOptIn}
                  onChange={(e) => setForm({ ...form, newsletterOptIn: e.target.checked })}
                />
                Ich möchte den Newsletter zu zukünftigen Veranstaltungen erhalten.
              </label>
              {form.newsletterOptIn && (
                <p className="text-xs text-gray-400 mt-1 ml-6">
                  Die automatische Bestätigungsmail landet manchmal im Spam-Ordner, bitte dort auch kurz
                  nachschauen.
                </p>
              )}
            </div>
          )}

          {isWaitlistSelected ? (
            <div className="bg-teal-950/40 border border-teal-800 rounded-lg p-3 text-xs text-teal-300">
              Du bekommst eine E-Mail, sobald wieder ein Platz frei wird. Das ist unverbindlich, du bist damit
              noch nicht angemeldet.
            </div>
          ) : event.pricePerPerson ? (
            <div className="bg-amber-950/40 border border-amber-800 rounded-lg p-3 text-xs text-amber-300 space-y-2">
              <p>
                Das Geld wird nur bis 14 Tage vor der Veranstaltung zurückerstattet. Danach ist eine
                Rückerstattung nicht mehr möglich.
              </p>
              <p>
                Bezahlt wird nach der Anmeldung per PayPal oder Überweisung. Dein Platz ist erst reserviert,
                sobald deine Zahlung bei uns eingegangen und bestätigt ist. Bis dahin ist noch kein Platz für
                dich fest eingeplant.
              </p>
              <p>
                Du möchtest anders bezahlen? Melde dich ganz normal an und schreib uns danach über das
                Kontaktformular auf der Startseite.
              </p>
              <label className="flex items-center gap-2 font-medium pt-1">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                />
                Ich habe das gelesen und bin einverstanden.
              </label>
            </div>
          ) : (
            <div className="bg-emerald-950/40 border border-emerald-800 rounded-lg p-3 text-xs text-emerald-300">
              Diese Veranstaltung ist kostenlos, dein Platz ist direkt nach der Anmeldung fest für dich
              reserviert.
            </div>
          )}

          {error && <p className="text-sm text-red-400">{error}</p>}

          {!form.busId && <p className="text-sm text-amber-400">Bitte zuerst einen Slot auswählen.</p>}
          {!isWaitlistSelected &&
            form.busId &&
            Boolean(event.pricePerPerson) &&
            !acceptedTerms && (
              <p className="text-sm text-amber-400">Bitte die Bedingungen oben bestätigen.</p>
            )}

          <button
            type="submit"
            disabled={
              submitting ||
              !form.busId ||
              (!isWaitlistSelected && availableBuses.length === 0) ||
              (!isWaitlistSelected && Boolean(event.pricePerPerson) && !acceptedTerms)
            }
            className="w-full bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white rounded-lg py-2 font-medium shadow-md shadow-teal-950/30 disabled:opacity-50 disabled:shadow-none active:scale-[0.98] transition-all"
          >
            {submitting
              ? "Wird gesendet…"
              : isWaitlistSelected
                ? "Auf die Warteliste setzen"
                : additionalPeople.length > 0
                  ? `Anmelden (${additionalPeople.length + 1} Personen)`
                  : "Anmelden"}
          </button>
        </form>
      )}

      {!deadlinePassed && !waitlistDone && (
        <StickyCta targetId="anmeldung" label={allFull ? "✋ Auf die Warteliste" : "🎉 Jetzt anmelden"} />
      )}

      {gasModalOpen && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-4">
          <div className="bg-gray-900 border border-gray-800 rounded-xl shadow-xl max-w-sm w-full p-6 text-center">
            <h3 className="font-semibold text-lg mb-4 text-gray-100">🚌💨 Wie viel Gas willst du geben?</h3>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={handleVollgas}
                className="w-full bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-400 hover:to-rose-500 text-white rounded-lg py-3 font-bold text-lg shadow-md shadow-red-950/30 active:scale-[0.98] transition-all"
              >
                Vollgas
              </button>
              <button
                type="button"
                onClick={handleKeinGas}
                className="w-full bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg py-3 font-medium active:scale-[0.98] transition-all"
              >
                Kein Gas
              </button>
            </div>
          </div>
        </div>
      )}

      {showVollgasImage && (
        <div className="fixed inset-0 bg-black/80 flex flex-col items-center justify-center z-50 px-4">
          <p className="text-white/80 text-sm font-semibold mb-2">
            Weiterleitung in {vollgasCountdown}s…
          </p>
          <p className="text-white text-2xl font-extrabold mb-4">Gute Wahl! 😎</p>
          <img
            src="/Vollgas.jpg"
            alt="Vollgas"
            className="max-w-full max-h-[70vh] rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
