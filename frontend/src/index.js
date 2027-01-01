import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/index.css";
import App from "@/App";
import { restoreRoute } from "./lib/routeSession";
import { AppInstallProvider } from "./components/InstallApp";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
    },
  },
});

// Resolve a restarted preview before BrowserRouter reads the initial URL.
restoreRoute();
if (window.isSecureContext && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {
    console.warn("Odds Arena offline support is unavailable.");
  });
}
const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppInstallProvider><App /></AppInstallProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
