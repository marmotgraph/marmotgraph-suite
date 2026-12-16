import React, { Component, ErrorInfo, ReactNode, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useConfig } from "../contexts/ConfigContext";
import {
  ClientError,
  clientErrorCommit,
  describeThrown,
  enableClientErrorReporting,
  formatClientError,
  reportClientError,
} from "../services/clientErrors";
import ProblemMessage from "./ProblemMessage";

const currentUrl = () => window.location.pathname + window.location.search;

interface CaughtError {
  error: ClientError;
  occurredAt: Date;
}

interface BoundaryProps {
  /** The boundary resets (shows the content again) as soon as it changes - e.g. when the user navigates elsewhere */
  resetKey?: string;
  /** Whether the error page takes the whole window - if there's no layout around it */
  fullPage?: boolean;
  children: ReactNode;
}

interface BoundaryState {
  /** Whether the content failed to render */
  failed: boolean;
  /** The error - known as soon as React provides the component stack */
  caught?: CaughtError;
  /** The id the error is logged with - once it's reported */
  id?: string;
  resetKey?: string;
}

class Boundary extends Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { failed: false, resetKey: props.resetKey };
  }

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: BoundaryProps, state: BoundaryState): Partial<BoundaryState> | null {
    return props.resetKey !== state.resetKey ? { failed: false, caught: undefined, id: undefined, resetKey: props.resetKey } : null;
  }

  componentDidCatch(thrown: unknown, info: ErrorInfo) {
    const error: ClientError = {
      source: "render",
      ...describeThrown(thrown),
      componentStack: info.componentStack ?? undefined,
      url: currentUrl(),
      commit: clientErrorCommit(),
    };
    const caught = { error, occurredAt: new Date() };
    this.setState({ caught });
    reportClientError(error).then((id) => {
      // Unless the user moved on in the meantime
      if (this.state.caught === caught) {
        this.setState({ id });
      }
    });
  }

  render() {
    if (!this.state.failed) {
      return this.props.children;
    }
    const page = <ErrorPage caught={this.state.caught} id={this.state.id} />;
    return this.props.fullPage ? <div className="d-flex flex-column min-vh-100">{page}</div> : page;
  }
}

/**
 * The page shown instead of the one which failed to render - offers ways on and the reference to contact support with. It
 * doesn't depend on anything but itself (e.g. no router), since it is shown if anything around it fails as well.
 */
function ErrorPage({ caught, id }: Readonly<{ caught?: CaughtError; id?: string }>) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    if (!caught) {
      return;
    }
    navigator.clipboard
      ?.writeText(formatClientError(caught.error, id, caught.occurredAt))
      .then(() => setCopied(true))
      .catch(() => setCopied(false));
  };

  return (
    <ProblemMessage
      illustration="error"
      kicker="Error"
      title="Something went wrong"
      actions={
        <>
          <button type="button" className="btn btn-dark btn-sm" onClick={() => window.location.reload()}>
            Reload the page
          </button>
          {/* Loads the suite from scratch - nothing of the failed state is kept */}
          <a className="layout-not-found-link" href="/">
            Go to the suite
          </a>
          {caught && (
            <button type="button" className="btn btn-link layout-not-found-link" onClick={copy}>
              {copied ? "Copied" : "Copy error details"}
            </button>
          )}
        </>
      }
    >
      <p>This page ran into a problem and couldn't be shown. Reloading it may help.</p>
      {id ? (
        <p>
          The problem has been reported. If it happens again, please contact support and mention the reference{" "}
          <code className="layout-not-found-id">{id}</code>.
        </p>
      ) : (
        // Not reported (e.g. before the login or if the backend can't be reached) - the details are all there is
        <p>If it happens again, please contact support with the error details.</p>
      )}
    </ProblemMessage>
  );
}

/**
 * Enables reporting the errors to the backend - with the token of the user and the commit of the suite. Reporting
 * stays enabled even if this fails to render later on (the error is still to be reported then).
 */
export function ClientErrorReporting({ children }: Readonly<{ children: ReactNode }>) {
  const { getAccessToken } = useAuth();
  const { commit } = useConfig();
  // While rendering (not in an effect) - an error of the very first render of the content is to be reported as well,
  // and the effects of this component only run once its content rendered
  enableClientErrorReporting({ getAccessToken, commit });
  return children;
}

/**
 * The last resort around the whole application - the user never gets a blank page, even if e.g. the layout or the
 * login fail. It reports the uncaught errors as well (e.g. of an event handler or a rejected promise), for which the
 * page stays as it is.
 */
export function RootErrorBoundary({ children }: Readonly<{ children: ReactNode }>) {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      // Errors of scripts of other origins come without any detail ("Script error.") - nothing to report
      if (event.error === undefined && event.filename === "") {
        return;
      }
      void reportClientError({ source: "error", ...describeThrown(event.error ?? event.message), url: currentUrl(), commit: clientErrorCommit() });
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      void reportClientError({ source: "unhandledrejection", ...describeThrown(event.reason), url: currentUrl(), commit: clientErrorCommit() });
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return <Boundary fullPage>{children}</Boundary>;
}

/**
 * Shows the error page in place of the page which failed to render - the layout (e.g. the navigation) stays usable. It
 * resets as soon as the user navigates elsewhere.
 */
export default function ErrorBoundary({ children }: Readonly<{ children: ReactNode }>) {
  const { pathname } = useLocation();
  return <Boundary resetKey={pathname}>{children}</Boundary>;
}
