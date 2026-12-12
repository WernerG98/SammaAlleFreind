import { Link, useParams, useSearchParams } from "react-router-dom";
import { buttonClass } from "../../components/buttonStyles.js";
import { AllInTab, OverviewTab, RegistrationsTab } from "../../fasching/AdminPages.jsx";
import { ListPage } from "../../fasching/HelperPages.jsx";
import { FaschingProvider, useFasching } from "../../fasching/store.jsx";

const TABS = [
  ["anmeldungen", "Anmeldungen", RegistrationsTab],
  ["allinclusive", "All-Inclusive", AllInTab],
  ["uebersicht", "Übersicht", OverviewTab],
  ["liste", "Zugtag-Liste", ListPage],
];

function Heading() {
  const { title } = useFasching();
  return <h1 className="mt-2 mb-4 text-2xl font-bold text-gray-100">Anmeldungen: {title}</h1>;
}

export default function FaschingAdminPage() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const [active, , Tab] = TABS.find(([key]) => key === params.get("ansicht")) || TABS[0];
  return (
    <div>
      <Link to="/admin" className={buttonClass}>← Zurück zur Übersicht</Link>
      <FaschingProvider slug={slug} admin>
        <Heading />
        <nav className="mb-5 flex gap-4 overflow-x-auto border-b border-gray-800 text-sm">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={active === key}
              onClick={() => setParams({ ansicht: key }, { replace: true })}
              className={`border-b-2 py-2 whitespace-nowrap ${active === key ? "border-teal-400 text-white" : "border-transparent text-gray-400 hover:text-gray-200"}`}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className={active === "anmeldungen" ? "" : "max-w-2xl"}><Tab /></div>
      </FaschingProvider>
    </div>
  );
}
