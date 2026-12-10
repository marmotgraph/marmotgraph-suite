import React, { useState } from "react";
import { Alert, Button, Form, Modal } from "react-bootstrap";
import { GitBranch, Lock, Upload } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useConfigurationMode } from "../contexts/ConfigurationModeContext";
import { useGlobalFunctionalities } from "../hooks/useGlobalFunctionalities";
import { hasUnsyncedChanges, PUSH_CONFIGURATION, pushConfiguration } from "../services/configuration";
import { Timestamp } from "./Timestamp";
import "./ConfigurationNotices.css";

/**
 * Tells that the configuration is applied from a git repository and can't be changed here (PULL mode) - nothing is
 * shown in the other modes.
 */
export function ConfigurationReadOnlyNotice() {
  const { mode, readOnly } = useConfigurationMode();
  if (!readOnly) {
    return null;
  }
  return (
    <div className="configuration-notice configuration-notice--info" role="status">
      <Lock size={16} aria-hidden="true" className="configuration-notice-icon" />
      <div className="configuration-notice-text">
        <strong>The configuration is read-only.</strong> It is applied from a git repository
        {mode?.branch && (
          <>
            {" "}
            (branch <code className="configuration-notice-branch">{mode.branch}</code>)
          </>
        )}
        . Make changes there - they are applied automatically.
      </div>
    </div>
  );
}

/**
 * Disables the controls within while the configuration is read-only (see ConfigurationReadOnlyNotice) - they stay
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
