import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";
import App from "./App";
import ErrorBoundary from "./components/ErrorBoundary";
import { AuthProvider } from "./auth";
import { I18nProvider } from "./i18n";
import { ThemeProvider } from "./theme";
import "./index.css";
import { syncDemoClock } from "./lib/clock";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: false } },
});

// Mode démo : on se cale sur le même « aujourd'hui » que le serveur avant le premier rendu
syncDemoClock().finally(() => {
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
        <I18nProvider>
        <BrowserRouter>
          <AuthProvider>
            <ErrorBoundary><App /></ErrorBoundary>
            <Toaster position="top-right" richColors closeButton theme="system" />
          </AuthProvider>
        </BrowserRouter>
        </I18nProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </React.StrictMode>,
  );
});
