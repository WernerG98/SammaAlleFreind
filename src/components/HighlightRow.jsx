import { Link } from "react-router-dom";

/** Auffällige Zeile zum Antippen ("Schon angemeldet?"), bei allen Veranstaltungen gleich. Mit to ein Link, sonst ein Knopf. */
export default function HighlightRow({ to, onClick, title, children, className = "" }) {
  const Tag = to ? Link : "button";
  return (
    <Tag
      {...(to ? { to } : { type: "button", onClick })}
      className={`flex w-full items-center gap-3 rounded-xl border-2 border-teal-500 bg-teal-900/50 px-4 py-3.5 text-left shadow-md shadow-teal-950/40 transition-colors hover:border-teal-300 hover:bg-teal-900/80 ${className}`}
    >
      <span className="flex-1 text-base font-bold text-white">
        {title}
        <span className="mt-0.5 block text-sm font-normal text-gray-200">{children}</span>
      </span>
      <svg aria-hidden="true" viewBox="0 0 8 14" className="h-4 w-2.5 shrink-0 text-teal-200" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M1 1l6 6-6 6" />
      </svg>
    </Tag>
  );
}
