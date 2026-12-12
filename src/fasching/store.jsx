// Verbindung zum Server für die Fasching-Seiten. Gerechnet und gespeichert wird nur dort
// (api/_lib/fasching.js), hier liegt die letzte Antwort zum Anzeigen.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api.js";

const ADMIN_POLL_MS = 15000; // mehrere Helfer haken gleichzeitig ab
const IDLE_MS = 10 * 60000;
const Context = createContext(null);

export const useFasching = () => useContext(Context);
export const useStore = () => useFasching().state;

/** Gäste: password (Veranstaltung) oder token (persönlicher Link). Admins: admin, geprüft über die Sitzung. */
export function FaschingProvider({ slug, password, token, admin = false, children }) {
  const [view, setView] = useState(null); // { state, pay, title, eventId }
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const latest = useRef(0); // Antworten, die eine neuere überholt hat, werden verworfen
  const queue = useRef(Promise.resolve());

  const request = useCallback(
    async (body) => {
      latest.current += 1;
      const mine = latest.current;
      const data = await api.post(`/events/${encodeURIComponent(slug)}`, { fasching: true, admin, password, token, ...body });
      if (data.state && mine === latest.current) setView(data);
      return data;
    },
    [slug, admin, password, token]
  );

  const load = useCallback(async () => {
    try {
      await request();
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, [request]);

  useEffect(() => {
    load();
    let lastUse = Date.now();
    const used = () => (lastUse = Date.now());
    const visible = () => document.visibilityState === "visible" && load();
    const timer =
      admin &&
      setInterval(() => document.visibilityState === "visible" && Date.now() - lastUse < IDLE_MS && load(), ADMIN_POLL_MS);
    document.addEventListener("visibilitychange", visible);
    document.addEventListener("pointerdown", used);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      document.removeEventListener("pointerdown", used);
    };
  }, [load, admin]);

  /** Führt eine Änderung aus logic.js auf dem Server aus. Gibt { token, state } oder { error } zurück. */
  const run = useCallback(
    (action, ...args) => {
      queue.current = queue.current.then(async () => {
        setSaving(true);
        try {
          return await request({ action, args });
        } catch (err) {
          return { error: err instanceof TypeError ? "Keine Verbindung. Bitte noch einmal versuchen." : err.message };
        } finally {
          setSaving(false);
        }
      });
      return queue.current;
    },
    [request]
  );

  const value = useMemo(() => ({ ...view, run, base: `/veranstaltung/${slug}`, token }), [view, run, slug, token]);
  if (!view) return <p className={error ? "text-red-300" : "text-gray-400"}>{error || "Lädt…"}</p>;
  return (
    <Context.Provider value={value}>
      <div aria-busy={saving} className={saving ? "pointer-events-none opacity-80" : ""}>
        {error && <p role="alert" className="mb-3 text-sm text-red-300">{error}</p>}
        {children}
      </div>
    </Context.Provider>
  );
}
