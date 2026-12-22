import React, { useState } from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import App from "./App";
import { ConfigProvider } from "./contexts/ConfigContext";
import { AuthProvider } from "./contexts/AuthContext";
import { TenantProvider } from "./contexts/TenantContext";
import { ClientErrorReporting, RootErrorBoundary } from "./components/ErrorBoundary";

// The configuration is loaded first, then the user gets authenticated - only then the app is rendered (within one of
// the tenants listed to the user).
// The router is created last so it picks up the URL cleaned up by keycloak after the login redirect. It is a data
// router so leaving the editor with unsaved changes can be blocked.
// Whatever fails to render, the user gets an error page (instead of a blank page) - the errors are reported to the
// backend as soon as the user is logged in.
function AppRouter() {
  const [router] = useState(() => createBrowserRouter([{ path: "*", element: <App /> }]));
  return <RouterProvider router={router} />;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <ConfigProvider>
        <AuthProvider>
          <ClientErrorReporting>
            <TenantProvider>
              <AppRouter />
            </TenantProvider>
          </ClientErrorReporting>
        </AuthProvider>
      </ConfigProvider>
    </RootErrorBoundary>
  </React.StrictMode>,
);
