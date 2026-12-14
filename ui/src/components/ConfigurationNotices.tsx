import React, { useState } from "react";
import { Alert, Button, Form, Modal } from "react-bootstrap";
import { GitBranch, Lock, RefreshCw, Upload } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useConfigurationMode } from "../contexts/ConfigurationModeContext";
import { useGlobalFunctionalities } from "../hooks/useGlobalFunctionalities";
import {
  ConfigurationSyncResult,
  hasUnsyncedChanges,
  PUSH_CONFIGURATION,
  pushConfiguration,
  SYNC_CONFIGURATION,
  syncConfiguration,
} from "../services/configuration";
import { Timestamp } from "./Timestamp";
import "./ConfigurationNotices.css";

/**
 * Tells where the configuration of the configuration screens comes from if it isn't the default (the core's database):
 * a git repository it is applied from and can't be changed here (PULL mode), or a git repository it is applied from
 * and the changes made here can be synced back to (BIDIRECTIONAL mode) - and lets the repository be applied right away.
 */
export function ConfigurationSourceNotice() {
  const { mode } = useConfigurationMode();
  if (mode?.readOnly) {
    return (
      <div className="configuration-notice configuration-notice--info" role="status">
        <Lock size={16} aria-hidden="true" className="configuration-notice-icon" />
        <div className="configuration-notice-text">
          <strong>The configuration is read-only.</strong> It is applied from a git repository
          <Branch branch={mode.branch} />. Make changes there - they are applied automatically.
        </div>
        <SyncNow />
      </div>
    );
  }
  if (mode?.mode === "BIDIRECTIONAL") {
    return (
      <div className="configuration-notice configuration-notice--info" role="status">
        <GitBranch size={16} aria-hidden="true" className="configuration-notice-icon" />
        <div className="configuration-notice-text">
          <strong>The configuration is kept in a git repository.</strong> It is applied from the repository
          <Branch branch={mode.branch} /> and the changes made here can be synced back to it.
        </div>
        {/* New commits aren't applied while there are unsynced changes - the UnsyncedConfigurationBar deals with them */}
        {!hasUnsyncedChanges(mode) && <SyncNow />}
      </div>
    );
  }
  return null;
}

/**
 * Lets the users who are allowed to (SYNC_CONFIGURATION) apply the repository right away instead of waiting for the
 * periodic check - e.g. right after a commit.
 */
function SyncNow() {
  const functionalities = useGlobalFunctionalities();
  const { getAccessToken } = useAuth();
  const { refresh } = useConfigurationMode();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ConfigurationSyncResult>();
  const [error, setError] = useState<string>();
  if (!functionalities?.includes(SYNC_CONFIGURATION)) {
    return null;
  }

  const sync = async () => {
    setBusy(true);
    setResult(undefined);
    setError(undefined);
    try {
      setResult(await syncConfiguration(await getAccessToken()));
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const failure = error ?? result?.error;
  return (
    <>
      <Button variant="outline-dark" size="sm" className="configuration-notice-action" onClick={sync} disabled={busy}>
        <RefreshCw size={14} aria-hidden="true" /> {busy ? "Syncing..." : "Sync now"}
      </Button>
      {failure && (
        <div className="configuration-notice-result configuration-notice-result--error">
          <strong>The repository couldn't be applied:</strong> {failure}
        </div>
      )}
      {result && !failure && (
        <div className="configuration-notice-result">
          {result.applied ? (
            <>
              Applied commit <Commit commit={result.commit} /> of the repository.{" "}
              <Button variant="link" size="sm" className="configuration-notice-reload" onClick={() => window.location.reload()}>
                Reload to see the changes
              </Button>
            </>
          ) : (
            <>
              Up to date with the repository
              {result.commit && (
                <>
                  {" "}
                  (commit <Commit commit={result.commit} />)
                </>
              )}
              .
            </>
          )}
        </div>
      )}
    </>
  );
}

function Commit({ commit }: Readonly<{ commit: string | null }>) {
  return commit ? <code className="configuration-notice-branch">{commit.slice(0, 7)}</code> : null;
}

function Branch({ branch }: Readonly<{ branch: string | null }>) {
  return branch ? (
    <>
      {" "}
      (branch <code className="configuration-notice-branch">{branch}</code>)
    </>
  ) : null;
}

/**
 * Disables the controls within while the configuration is read-only (see ConfigurationSourceNotice) - they stay
 * visible so the configuration can still be inspected.
 */
export function ConfigurationLock({ children }: Readonly<{ children: React.ReactNode }>) {
  const { readOnly } = useConfigurationMode();
  return (
    <fieldset className="configuration-lock" disabled={readOnly}>
      {children}
    </fieldset>
  );
}

/**
 * Tells the users who are allowed to sync the configuration to the git repository (BIDIRECTIONAL mode) that it was
 * changed through the API and these changes aren't in the repository yet - and lets them sync them.
 */
export function UnsyncedConfigurationBar() {
  const { mode } = useConfigurationMode();
  return hasUnsyncedChanges(mode) ? <UnsyncedConfigurationBarForAdministrators since={mode!.unsavedChangesSince!} branch={mode!.branch} /> : null;
}

function UnsyncedConfigurationBarForAdministrators({ since, branch }: Readonly<{ since: string; branch: string | null }>) {
  const functionalities = useGlobalFunctionalities();
  const [syncing, setSyncing] = useState(false);
  if (!functionalities?.includes(PUSH_CONFIGURATION)) {
    return null;
  }
  return (
    <div className="configuration-notice configuration-notice--warning configuration-notice--bar" role="status">
      <GitBranch size={16} aria-hidden="true" className="configuration-notice-icon" />
      <div className="configuration-notice-text">
        <strong>Configuration not synced to git.</strong> It has been changed here since{" "}
        <Timestamp value={since} fallback="recently" /> and these changes aren't in the git repository yet. New commits of
        the repository aren't applied until they are synced.
      </div>
      <Button variant="outline-dark" size="sm" className="configuration-notice-action" onClick={() => setSyncing(true)}>
        <Upload size={14} aria-hidden="true" /> Sync to repository
      </Button>
      {syncing && <SyncConfigurationModal branch={branch} onClose={() => setSyncing(false)} />}
    </div>
  );
}

function SyncConfigurationModal({ branch, onClose }: Readonly<{ branch: string | null; onClose: () => void }>) {
  const { getAccessToken } = useAuth();
  const { refresh } = useConfigurationMode();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const sync = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await pushConfiguration(await getAccessToken(), message.trim() || undefined);
      refresh();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal show onHide={onClose} centered className="admin-modal">
      <Modal.Header closeButton>
        <Modal.Title>Sync the configuration to the repository</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {error && <Alert variant="danger">{error}</Alert>}
        <p className="configuration-notice-hint">
          The changes are committed with you as the author and pushed to
          {branch ? (
            <>
              {" "}
              the branch <code>{branch}</code>
            </>
          ) : (
            " the followed branch"
          )}
          .
        </p>
        <Form.Group controlId="configuration-commit-message">
          <Form.Label>Commit message</Form.Label>
          <Form.Control
            as="textarea"
            rows={3}
            value={message}
            placeholder="Optional - a default message is used if empty"
            onChange={(event) => setMessage(event.target.value)}
          />
        </Form.Group>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="dark" onClick={sync} disabled={busy}>
          {busy ? "Syncing..." : "Sync to repository"}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
