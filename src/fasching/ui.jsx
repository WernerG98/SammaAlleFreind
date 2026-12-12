import { useState } from "react";
import { Link } from "react-router-dom";
import { trainById } from "./logic.js";

export const inputClass =
  "w-full border border-gray-700 bg-gray-800 text-gray-100 rounded-lg px-3 py-2 placeholder:text-gray-500 focus:outline-none focus:border-teal-500";
export const primaryClass =
  "w-full bg-teal-600 hover:bg-teal-500 text-white rounded-lg px-4 py-3 font-semibold disabled:bg-gray-800 disabled:text-gray-500";
export const smallClass =
  "border border-gray-700 hover:border-teal-600 text-gray-200 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-40 disabled:hover:border-gray-700";

export const euro = (n) => `${n}\u00a0€`;
export function formatDate(iso, options = { weekday: "short", day: "numeric", month: "numeric" }) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC", ...options });
}

/** Bandfarbe als Streifen, daran erkennt man den Zug überall wieder. */
export function Band({ id, color }) {
  return <span aria-hidden="true" className="inline-block h-5 w-1.5 rounded-sm shrink-0" style={{ backgroundColor: color || trainById(id).color }} />;
}

export function Card({ title, children, className = "" }) {
  return (
    <section className={`bg-gray-900 border border-gray-800 rounded-xl p-4 ${className}`}>
      {title && <h2 className="font-semibold text-gray-100 mb-3">{title}</h2>}
      {children}
    </section>
  );
}

export function ErrorText({ children }) {
  return children ? (
    <p role="alert" className="text-sm text-red-300">
      {children}
    </p>
  ) : null;
}

export function AdultCheck({ checked, onChange, children }) {
  return (
    <label className="flex items-start gap-3 text-sm text-gray-300">
      <input required type="checkbox" className="h-5 w-5 shrink-0 accent-teal-500" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

export function NameFields({ value, onChange }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <input required aria-label="Vorname" placeholder="Vorname" className={inputClass} value={value.firstName} onChange={(e) => onChange({ ...value, firstName: e.target.value })} />
      <input required aria-label="Nachname" placeholder="Nachname" className={inputClass} value={value.lastName} onChange={(e) => onChange({ ...value, lastName: e.target.value })} />
    </div>
  );
}

export const emptyAddress = { street: "", zip: "", city: "" };
export function AddressFields({ value, onChange }) {
  return (
    <div className="space-y-2">
      <input required aria-label="Straße und Hausnummer" placeholder="Straße und Hausnummer" autoComplete="street-address" className={inputClass} value={value.street} onChange={(e) => onChange({ ...value, street: e.target.value })} />
      <div className="grid grid-cols-[6rem_1fr] gap-2">
        <input required aria-label="Postleitzahl" placeholder="PLZ" inputMode="numeric" pattern="[0-9]{5}" title="Fünf Ziffern" autoComplete="postal-code" className={inputClass} value={value.zip} onChange={(e) => onChange({ ...value, zip: e.target.value })} />
        <input required aria-label="Ort" placeholder="Ort" autoComplete="address-level2" className={inputClass} value={value.city} onChange={(e) => onChange({ ...value, city: e.target.value })} />
      </div>
    </div>
  );
}

/** Link als ganze Zeile zum Antippen, bewusst neutral ohne Grün und Unterstrich. */
export function LinkRow({ to, title, children, className = "" }) {
  return (
    <Link to={to} className={`flex items-center gap-3 rounded-lg border border-gray-700 bg-gray-900 hover:border-gray-500 px-4 py-3 ${className}`}>
      <span className="flex-1 font-medium text-gray-100">
        {title}
        {children && <span className="block text-sm font-normal text-gray-400">{children}</span>}
      </span>
      <svg aria-hidden="true" viewBox="0 0 8 14" className="h-3.5 w-2 shrink-0 text-gray-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 1l6 6-6 6" /></svg>
    </Link>
  );
}

/** Zeile mit Wert und Knopf zum Kopieren, damit in der Banking-App niemand etwas abtippen muss. */
export function CopyRow({ label, value, copy = value }) {
  const [done, setDone] = useState("");
  return (
    <div className="flex items-center gap-3 py-2.5">
      <span className="flex-1 min-w-0">
        <span className="block text-sm text-gray-400">{label}</span>
        <span className="block text-gray-100 break-words">{value}</span>
      </span>
      {copy && <button
        type="button"
        aria-label={`${label} kopieren`}
        className={smallClass}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(copy);
            setDone("Kopiert");
          } catch {
            setDone("Geht nicht");
          }
          setTimeout(() => setDone(""), 2000);
        }}
      >
        {done || "Kopieren"}
      </button>}
    </div>
  );
}
