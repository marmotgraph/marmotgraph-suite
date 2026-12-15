import React, { useEffect, useState } from "react";
import { Alert, Button, Form, Modal } from "react-bootstrap";
import { ChevronDown, ChevronRight, GitBranch, Lock, RefreshCw, RotateCcw, Upload } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useConfigurationMode } from "../contexts/ConfigurationModeContext";
import { useGlobalFunctionalities } from "../hooks/useGlobalFunctionalities";
import {
  ConfigurationPendingChange,
  ConfigurationSyncResult,
  fetchConfigurationChanges,
  hasUnsyncedChanges,
  PUSH_CONFIGURATION,
  pushConfiguration,
  revertConfiguration,
  SYNC_CONFIGURATION,
  syncConfiguration,
} from "../services/configuration";
import { Timestamp } from "./Timestamp";
import "./ConfigurationNotices.css";

/**
 * Tells where the configuration of the configuration screens comes from if it isn't the default (the core's database):
 * a git repository it is applied from and can't be changed here (PULL mode), or a git repository it is applied from
 * and the changes made here can be synced back to (BIDIRECTIONAL mode) - and lets the repository be applied right away,
 * or the changes made here be synced to it.
 */
export function ConfigurationSourceNotice() {
  const { mode } = useConfigurationMode();
  const unsyncedChangesShown = useUnsyncedChangesShown();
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
  // One notice for both - where the configuration is kept and that the changes made here aren't synced yet
  if (mode?.mode === "BIDIRECTIONAL" && unsyncedChangesShown) {
    return <UnsyncedConfigurationNotice since={mode.unsavedChangesSince!} branch={mode.branch} />;
  }
  if (mode?.mode === "BIDIRECTIONAL") {
    return (
      <div className="configuration-notice configuration-notice--info" role="status">
        <GitBranch size={16} aria-hidden="true" className="configuration-notice-icon" />
        <div className="configuration-notice-text">
          <strong>The configuration is kept in a git repository.</strong> It is applied from the repository
          <Branch branch={mode.branch} /> and the changes made here can be synced back to it.
        </div>
        {/* Applies the latest state of the repository also if it has been applied already - the unsynced changes of
            others (which this user can't sync) are only discarded after a confirmation */}
        {hasUnsyncedChanges(mode) ? <RevertButton branch={mode.branch} /> : <SyncNow force />}
      </div>
    );
  }
  return null;
}

/**
 * Lets the users who are allowed to (SYNC_CONFIGURATION) apply the repository right away instead of waiting for the
 * periodic check - e.g. right after a commit. Forced (BIDIRECTIONAL mode), the latest state of the repository is
 * applied also if it has been applied already - e.g. to update to it after a failed or partial synchronization.
 */
function SyncNow({ force = false }: Readonly<{ force?: boolean }>) {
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
      const accessToken = await getAccessToken();
      setResult(await (force ? revertConfiguration(accessToken) : syncConfiguration(accessToken)));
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
          {result.applied || force ? (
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

/** If there are unsynced changes (BIDIRECTIONAL mode) and the user is allowed to sync them to the repository. */
function useUnsyncedChangesShown(): boolean {
  const { mode } = useConfigurationMode();
  const functionalities = useGlobalFunctionalities();
  return hasUnsyncedChanges(mode) && !!functionalities?.includes(PUSH_CONFIGURATION);
}

/**
 * Tells the users who are allowed to sync the configuration to the git repository that it was changed through the API
 * and these changes aren't in the repository yet - lets them review the changes, sync them or (if they may apply the
 * repository, SYNC_CONFIGURATION) revert them.
 */
function UnsyncedConfigurationNotice({ since, branch }: Readonly<{ since: string; branch: string | null }>) {
  const [showChanges, setShowChanges] = useState(false);
  const [syncing, setSyncing] = useState(false);
  return (
    <div className="configuration-notice configuration-notice--warning" role="status">
      <GitBranch size={16} aria-hidden="true" className="configuration-notice-icon" />
      <div className="configuration-notice-text">
        <strong>Configuration not synced to git.</strong> It is kept in a git repository
        <Branch branch={branch} /> and has been changed here since <Timestamp value={since} fallback="recently" /> -
        these changes aren't in the repository yet. New commits of the repository aren't applied until they are synced.
      </div>
      <div className="configuration-notice-actions">
        <Button
          variant="link"
          size="sm"
          className="configuration-notice-toggle"
          aria-expanded={showChanges}
          onClick={() => setShowChanges(!showChanges)}
        >
          {showChanges ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
          {showChanges ? "Hide changes" : "Show changes"}
        </Button>
        <RevertButton branch={branch} />
        <Button variant="outline-dark" size="sm" className="configuration-notice-action" onClick={() => setSyncing(true)}>
          <Upload size={14} aria-hidden="true" /> Sync to repository
        </Button>
      </div>
      {showChanges && <PendingChanges since={since} />}
      {syncing && <SyncConfigurationModal branch={branch} onClose={() => setSyncing(false)} />}
    </div>
  );
}

const CHANGE_LABELS: Record<ConfigurationPendingChange["change"], string> = {
  ADDED: "Added",
  MODIFIED: "Modified",
  DELETED: "Deleted",
};

/** The files a sync would change, with their diff - loaded again whenever there are new changes (since moves on). */
function PendingChanges({ since }: Readonly<{ since: string }>) {
  const { getAccessToken } = useAuth();
  const [changes, setChanges] = useState<ConfigurationPendingChange[]>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let current = true;
    setError(undefined);
    getAccessToken()
      .then(fetchConfigurationChanges)
      .then((loaded) => current && setChanges(loaded))
      .catch((e: unknown) => current && setError((e as Error).message));
    return () => {
      current = false;
    };
  }, [getAccessToken, since]);

  if (error) {
    return <div className="configuration-notice-result configuration-notice-result--error">{error}</div>;
  }
  if (!changes) {
    return <div className="configuration-notice-result">Loading the changes…</div>;
  }
  if (changes.length === 0) {
    return <div className="configuration-notice-result">The configuration matches the repository - there is nothing to sync.</div>;
  }
  return (
    <ul className="configuration-changes" aria-label="Changes which aren't synced">
      {changes.map((change) => (
        <li key={change.path}>
          <details className="configuration-change">
            <summary>
              <code className="configuration-change-path">{change.path}</code>
              <span className={`configuration-change-kind configuration-change-kind--${change.change.toLowerCase()}`}>
                {CHANGE_LABELS[change.change]}
              </span>
            </summary>
            {change.diff === null ? (
              <p className="configuration-change-binary">A binary file - no preview.</p>
            ) : (
              <Diff diff={change.diff} />
            )}
          </details>
        </li>
      ))}
    </ul>
  );
}

/** The hunks of a unified diff - added and removed lines are marked with + and - as well as with their color. */
function Diff({ diff }: Readonly<{ diff: string }>) {
  const lines = diff.endsWith("\n") ? diff.slice(0, -1).split("\n") : diff.split("\n");
  return (
    <pre className="configuration-diff">
      {lines.map((line, index) => {
        const kind = line.startsWith("@@") ? "hunk" : line.startsWith("+") ? "added" : line.startsWith("-") ? "removed" : "context";
        return (
          <span key={index} className={`configuration-diff-line configuration-diff-line--${kind}`}>
            {line}
            {"\n"}
          </span>
        );
      })}
    </pre>
  );
}

/**
 * Discards the changes which aren't synced to the repository and applies its latest state - after a confirmation, for
 * the users who are allowed to apply the repository (SYNC_CONFIGURATION).
 */
function RevertButton({ branch }: Readonly<{ branch: string | null }>) {
  const functionalities = useGlobalFunctionalities();
  const [reverting, setReverting] = useState(false);
  if (!functionalities?.includes(SYNC_CONFIGURATION)) {
    return null;
  }
  return (
    <>
      <Button variant="outline-dark" size="sm" className="configuration-notice-action" onClick={() => setReverting(true)}>
        <RotateCcw size={14} aria-hidden="true" /> Revert
      </Button>
      {reverting && <RevertConfigurationModal branch={branch} onClose={() => setReverting(false)} />}
    </>
  );
}

function RevertConfigurationModal({ branch, onClose }: Readonly<{ branch: string | null; onClose: () => void }>) {
  const { getAccessToken } = useAuth();
  const { refresh } = useConfigurationMode();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const revert = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const result = await revertConfiguration(await getAccessToken());
      if (result.error) {
        setError(result.error);
        setBusy(false);
        return;
      }
      refresh();
      // The screens still show the reverted configuration
      window.location.reload();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal show onHide={onClose} centered className="admin-modal">
      <Modal.Header closeButton>
        <Modal.Title>Revert the configuration</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {error && <Alert variant="danger">{error}</Alert>}
        <p className="configuration-notice-hint">
          The configuration is reset to the latest state of the repository
          {branch ? (
            <>
              {" "}
              (branch <code>{branch}</code>)
            </>
          ) : null}
          . The changes made here which aren't synced are lost - also those of other administrators.
        </p>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="danger" onClick={revert} disabled={busy}>
          {busy ? "Reverting..." : "Revert changes"}
        </Button>
      </Modal.Footer>
    </Modal>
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
