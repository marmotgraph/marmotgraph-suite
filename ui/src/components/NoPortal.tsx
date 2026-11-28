import React from "react";
import { Button } from "react-bootstrap";
import { useAuth } from "../contexts/AuthContext";
import ProblemMessage from "./ProblemMessage";
import Footer from "./composites/Footer";
import "../views/Layout.css";
import "./Outage.css";

/**
 * The landing page for a user without any tenant listed to them - the user isn't set up to see anything (yet), so the
 * suite isn't offered. Users know tenants as "portals".
 */
export default function NoPortal({ onRetry }: Readonly<{ onRetry: () => void }>) {
  const { keycloak, logout } = useAuth();
  const username = keycloak.tokenParsed?.preferred_username as string | undefined;
  return (
    <div className="outage">
      <div className="d-flex flex-column layout-content">
        <ProblemMessage
          illustration="refused"
          kicker="No access"
          title="No portal is assigned to you"
          actions={
            <>
              <Button variant="dark" size="sm" onClick={onRetry}>
                Check again
              </Button>
              {logout && (
                <Button variant="link" className="layout-not-found-link p-0" onClick={() => logout()}>
                  Sign out
                </Button>
              )}
            </>
          }
        >
          <p>
            You are signed in{username && <> as <strong>{username}</strong></>}, but your account doesn't have access to
            any portal of the knowledge graph yet.
          </p>
          <p>Please contact the person who manages your access - once a portal is assigned to you, it shows up here.</p>
        </ProblemMessage>
        <Footer />
      </div>
    </div>
  );
}
