import { useParams, useSearchParams } from "react-router-dom";
import { FaschingProvider } from "../../fasching/store.jsx";
import { ListPage, OverviewPage } from "../../fasching/HelperPages.jsx";

const TABS = [
  ["uebersicht", "Übersicht"],
  ["liste", "Zugtag-Liste"],
];

export default function FaschingAdminPage() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get("ansicht") === "liste" ? "liste" : "uebersicht";
  return (
    <div className="max-w-lg mx-auto">
      <nav className="mb-5 flex gap-4 border-b border-gray-800 text-sm">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => setParams({ ansicht: key }, { replace: true })}
            className={`-mb-px border-b-2 py-2 ${tab === key ? "border-teal-400 text-white" : "border-transparent text-gray-400 hover:text-gray-200"}`}
          >
            {label}
          </button>
        ))}
      </nav>
      <FaschingProvider slug={slug} admin>{tab === "liste" ? <ListPage /> : <OverviewPage />}</FaschingProvider>
    </div>
  );
}
