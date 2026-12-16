import { useEffect, useRef, useState } from "react";

const EMOJIS = [
  "🎉", "🎊", "🥳", "🎈", "🎁", "🍻", "🍺", "🍷",
  "🥂", "🍹", "🍕", "🍔", "🍟", "🎶", "🎵", "🎤",
  "💃", "🕺", "🔥", "✨", "⭐", "🌟", "💥", "❤️",
  "💙", "💚", "🧡", "😀", "😁", "😂", "🤣", "😍",
  "😎", "🤩", "😉", "🙌", "👏", "👍", "🙏", "💪",
  "👋", "🚌", "🚗", "🚐", "🕐", "📅", "📍", "🎿",
  "⛷️", "🏂", "❄️", "⛄", "🎃", "👻", "🦇", "🎄",
  "☀️", "🌙", "🏖️", "🚴", "⚽", "🎯", "📢", "✅",
];

// Farben so gewählt, dass sie auf der dunklen Seite und im weißen Mail-Hintergrund lesbar sind.
const COLORS = [
  { name: "Rot", value: "#e53935" },
  { name: "Orange", value: "#d35400" },
  { name: "Braun", value: "#b45309" },
  { name: "Grün", value: "#15803d" },
  { name: "Türkis", value: "#0d9488" },
  { name: "Blau", value: "#3b82f6" },
  { name: "Lila", value: "#8b5cf6" },
  { name: "Pink", value: "#db2777" },
];

// Platzhalterfarbe für „Standardfarbe“: wird gesetzt und danach samt Span wieder entfernt.
const RESET_COLOR = "#010203";

function removeResetColor(root) {
  root.querySelectorAll("font[color]").forEach((node) => {
    if (node.getAttribute("color").toLowerCase() === RESET_COLOR) node.replaceWith(...node.childNodes);
  });
  // Chrome setzt die Farbe teils direkt an <b>/<i>/<u>, daher alle Elemente mit style prüfen.
  root.querySelectorAll("[style]").forEach((node) => {
    if (node.style.color.replace(/\s/g, "") !== "rgb(1,2,3)") return;
    node.style.removeProperty("color");
    if (node.getAttribute("style").trim()) return;
    node.removeAttribute("style");
    if (node.tagName === "SPAN" && node.attributes.length === 0) node.replaceWith(...node.childNodes);
  });
}

export function isEmptyHtml(html) {
  return !html || html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() === "";
}

function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const toolbarButton = "w-7 h-7 rounded hover:bg-gray-700 text-gray-200 text-sm";

export default function RichTextEditor({ value, onChange, placeholder, minHeight = 120 }) {
  const ref = useRef(null);
  const pickerRef = useRef(null);
  const savedRange = useRef(null);
  const [openPicker, setOpenPicker] = useState(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.innerHTML = value || "";
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!openPicker) return undefined;
    function onPointerDown(e) {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) setOpenPicker(null);
    }
    function onKeyDown(e) {
      if (e.key === "Escape") setOpenPicker(null);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openPicker]);

  function saveSelection() {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0 && ref.current?.contains(selection.anchorNode)) {
      savedRange.current = selection.getRangeAt(0).cloneRange();
    }
  }

  function restoreSelection() {
    const el = ref.current;
    el.focus();
    const selection = window.getSelection();
    selection.removeAllRanges();
    if (savedRange.current) {
      selection.addRange(savedRange.current);
    } else {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      selection.addRange(range);
    }
  }

  function togglePicker(name) {
    saveSelection();
    setOpenPicker((open) => (open === name ? null : name));
  }

  function exec(command) {
    document.execCommand(command, false, null);
    ref.current?.focus();
    onChange(ref.current.innerHTML);
  }

  function insertEmoji(emoji) {
    const el = ref.current;
    if (!el) return;
    restoreSelection();
    document.execCommand("insertText", false, emoji);
    saveSelection();
    onChange(el.innerHTML);
    setOpenPicker(null);
  }

  // Ohne Markierung gilt die Farbe für alles, was ab der Cursorposition getippt wird.
  function applyColor(color) {
    const el = ref.current;
    if (!el) return;
    restoreSelection();
    document.execCommand("styleWithCSS", false, true);
    document.execCommand("foreColor", false, color || RESET_COLOR);
    document.execCommand("styleWithCSS", false, false);
    if (!color) removeResetColor(el);
    el.querySelectorAll('[style=""]').forEach((node) => node.removeAttribute("style"));
    saveSelection();
    onChange(el.innerHTML);
    setOpenPicker(null);
  }

  function handleInput() {
    saveSelection();
    onChange(ref.current.innerHTML);
  }

  // Eingefügtes Formatierungs-Chaos (Farben, Schriften) würde in Mails und auf der Seite
  // seltsam aussehen, daher immer nur den reinen Text übernehmen.
  function handlePaste(e) {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    document.execCommand("insertHTML", false, escapeHtml(text).replace(/\r?\n/g, "<br>"));
    handleInput();
  }

  return (
    <div className="border border-gray-700 rounded-lg">
      <div className="relative flex items-center gap-1 border-b border-gray-700 bg-gray-800 px-2 py-1 rounded-t-lg">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec("bold")}
          className={`${toolbarButton} font-bold`}
          title="Fett"
        >
          B
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec("italic")}
          className={`${toolbarButton} italic`}
          title="Kursiv"
        >
          I
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec("underline")}
          className={`${toolbarButton} underline`}
          title="Unterstrichen"
        >
          U
        </button>

        <div ref={pickerRef} className="flex items-center gap-1">
          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => togglePicker("color")}
              aria-expanded={openPicker === "color"}
              className={`${toolbarButton} flex flex-col items-center justify-center ${openPicker === "color" ? "bg-gray-700" : ""}`}
              title="Textfarbe"
            >
              <span className="font-semibold leading-none">A</span>
              <span
                className="mt-0.5 h-1 w-4 rounded-sm"
                style={{ background: "linear-gradient(90deg, #e53935, #d35400, #15803d, #3b82f6, #8b5cf6)" }}
              />
            </button>
            {openPicker === "color" && (
              <div className="absolute left-0 top-full z-20 mt-1 w-52 max-w-[calc(100vw-3rem)] rounded-lg border border-gray-700 bg-gray-800 p-2 shadow-xl">
                <div className="grid grid-cols-4 gap-1.5">
                  {COLORS.map((color) => (
                    <button
                      key={color.value}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyColor(color.value)}
                      className="h-9 rounded border border-gray-600 hover:ring-2 hover:ring-gray-300"
                      style={{ backgroundColor: color.value }}
                      title={color.name}
                      aria-label={color.name}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyColor(null)}
                  className="mt-2 w-full rounded border border-gray-600 px-2 py-1 text-xs text-gray-200 hover:bg-gray-700"
                >
                  Standardfarbe
                </button>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => togglePicker("emoji")}
              aria-expanded={openPicker === "emoji"}
              className={`${toolbarButton} ${openPicker === "emoji" ? "bg-gray-700" : ""}`}
              title="Emoji einfügen"
            >
              😊
            </button>
            {openPicker === "emoji" && (
              <div className="absolute left-0 top-full z-20 mt-1 grid w-64 max-w-[calc(100vw-3rem)] grid-cols-8 gap-0.5 rounded-lg border border-gray-700 bg-gray-800 p-2 shadow-xl">
                {EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertEmoji(emoji)}
                    className="h-8 w-8 rounded text-xl leading-none hover:bg-gray-700"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <div
        ref={ref}
        contentEditable
        onInput={handleInput}
        onPaste={handlePaste}
        onKeyUp={saveSelection}
        onMouseUp={saveSelection}
        onBlur={saveSelection}
        data-placeholder={placeholder || ""}
        style={{ minHeight }}
        className="w-full px-3 py-2 bg-gray-800 text-gray-100 focus:outline-none text-sm rounded-b-lg empty:before:content-[attr(data-placeholder)] empty:before:text-gray-400"
        suppressContentEditableWarning
      />
    </div>
  );
}
