import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { ConfigProvider } from "./contexts/ConfigContext";
import { AuthProvider } from "./contexts/AuthContext";
import { TenantProvider } from "./contexts/TenantContext";
import { ClientErrorReporting, RootErrorBoundary } from "./components/ErrorBoundary";

// The configuration is loaded first, then the user gets authenticated - only then the app is rendered (within one of
// the tenants listed to the user).
// The router is mounted last so it picks up the URL cleaned up by keycloak after the login redirect.
// Whatever fails to render, the user gets an error page (instead of a blank page) - the errors are reported to the
// backend as soon as the user is logged in.
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <ConfigProvider>
        <AuthProvider>
          <ClientErrorReporting>
            <TenantProvider>
              <BrowserRouter>
                <App />
              </BrowserRouter>
            </TenantProvider>
          </ClientErrorReporting>
        </AuthProvider>
      </ConfigProvider>
    </RootErrorBoundary>
  </React.StrictMode>,
);
