/** Einheitliche kleine Knöpfe statt farbiger oder unterstrichener Textlinks. */
const base =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border whitespace-nowrap transition-colors disabled:opacity-40 disabled:pointer-events-none";
const neutral = "border-gray-600 bg-gray-800 text-gray-100 hover:border-gray-400 hover:bg-gray-700";
const danger = "border-red-800 bg-red-950/40 text-red-200 hover:border-red-600 hover:bg-red-900/60";
const normalSize = "px-3.5 py-2 text-sm font-semibold";
const compactSize = "px-2.5 py-1.5 text-xs font-medium";

export const buttonClass = `${base} ${neutral} ${normalSize}`;
export const compactButtonClass = `${base} ${neutral} ${compactSize}`;
export const dangerButtonClass = `${base} ${danger} ${normalSize}`;
export const compactDangerButtonClass = `${base} ${danger} ${compactSize}`;

/** Links mitten im Satz (Mail-Adresse, Webadresse): weiß und etwas kräftiger. */
export const textLinkClass = "font-semibold text-white break-words hover:text-gray-300";
