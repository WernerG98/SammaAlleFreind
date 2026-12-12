import { useParams } from "react-router-dom";
import { FaschingProvider } from "../fasching/store.jsx";
import { LinkPage, ManagePage, PaymentPage } from "../fasching/GuestPages.jsx";

const PAGES = { zahlung: PaymentPage, meine: ManagePage };

/** Seiten hinter dem persönlichen Link einer Fasching-Anmeldung. */
export default function FaschingPage({ page }) {
  const { slug, token } = useParams();
  const Page = PAGES[page];
  return (
    <div className="max-w-lg mx-auto px-1 pt-2 pb-8 sm:px-4 sm:pb-12">
      {Page ? (
        <FaschingProvider key={token} slug={slug} token={token}>
          <Page />
        </FaschingProvider>
      ) : (
        <LinkPage slug={slug} />
      )}
    </div>
  );
}
