import { createRoot, hydrateRoot } from "react-dom/client";
import App from "./App";
import { initHomeVariant } from "./lib/home-variant";
import "./index.css";

// Keep the server's choice of home for the life of this page, including
// ?home=v1|v2 previews, before the first render so hydration matches.
const homeVariant = initHomeVariant();

const rootElement = document.getElementById("root")!;
if (rootElement.hasChildNodes()) {
  hydrateRoot(rootElement, <App homeVariant={homeVariant} />);
} else {
  createRoot(rootElement).render(<App homeVariant={homeVariant} />);
}
