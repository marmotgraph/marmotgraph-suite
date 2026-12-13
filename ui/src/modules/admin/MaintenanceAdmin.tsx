import React, { useState } from "react";
import { Alert, Button, Form, Modal, ProgressBar, Spinner } from "react-bootstrap";
import { CircleCheck, Link2, Play } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useMaintenanceStatus } from "../../contexts/MaintenanceStatusContext";
import { useGlobalFunctionalities } from "../../hooks/useGlobalFunctionalities";
import { useManagedSpaces } from "../../hooks/useManagedSpaces";
import { ManagedSpace } from "../../services/spaces";
import { Timestamp } from "../../components/Timestamp";
import { activityProgress, activityTitle } from "../../components/MaintenanceActivityBar";
import {
  ActivityState,
  followsMaintenance,
  MaintenanceActivity,
  MaintenanceStatus,
  progressPercent,
  RESOLVE_RELATIONS,
  resolveRelations,
  Stage,
  startInference,
  startReindex,
  startValidation,
} from "../../services/maintenance";

const NUMBER_FORMAT = new Intl.NumberFormat();
const STAGE_LABELS: Record<Stage, string> = { IN_PROGRESS: "In progress", RELEASED: "Released" };

/**
 * The background activities which maintain the whole graph - their current (or last) run and starting them again. Each
 * activity is only shown to the users who may run it. The status is kept in memory by the core - it is lost on its
 * restart.
 */
export default function MaintenanceAdmin() {
  const functionalities = useGlobalFunctionalities();
  const { status, error } = useMaintenanceStatus();
  const { spaces } = useManagedSpaces();
  const canResolve = !!functionalities?.includes(RESOLVE_RELATIONS);

  return (
    <div>
      <p className="admin-transfer-hint">
        These activities run in the background on the whole graph. Only one run of each activity is possible at a time.
        The status is kept until the core restarts.
      </p>
      {error && <Alert variant="warning">The status couldn't be updated: {error}</Alert>}
      {!status && !error && followsMaintenance(functionalities) && (
        <div className="admin-loading">
          <Spinner animation="border" size="sm" /> Loading status...
        </div>
      )}
      {status?.validation && <ValidationCard status={status} spaces={spaces} />}
      {status?.inference && <InferenceCard status={status} spaces={spaces} />}
      {status?.reindex && <ReindexCard status={status} />}
      {canResolve && <ResolveCard />}
    </div>
  );
}

/** Starts an activity and reloads the status - the error of the start is kept to be shown on the card. */
function useStart(start: (accessToken: string) => Promise<unknown>) {
  const { getAccessToken } = useAuth();
  const { refresh } = useMaintenanceStatus();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await start(await getAccessToken());
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, error, clearError: () => setError(undefined) };
}

const STATE_LABELS: Record<Exclude<ActivityState, null>, string> = {
  IDLE: "Not run yet",
  RUNNING: "Running",
  DONE: "Completed",
  FAILED: "Failed",
  UNKNOWN: "Unknown",
};

function StateBadge({ state }: Readonly<{ state: ActivityState }>) {
  const s = state ?? "UNKNOWN";
  return <span className={`maintenance-state maintenance-state--${s.toLowerCase()}`}>{STATE_LABELS[s]}</span>;
}

interface CardProps {
  id: MaintenanceActivity | "resolve";
  title: string;
  state?: ActivityState;
  description: React.ReactNode;
  children: React.ReactNode;
}

function ActivityCard({ id, title, state, description, children }: Readonly<CardProps>) {
  return (
    <section className="admin-space-card" aria-labelledby={`maintenance-${id}-title`}>
      <div className="admin-space-header admin-transfer-header">
        <span id={`maintenance-${id}-title`}>{title}</span>
        {state !== undefined && <StateBadge state={state} />}
      </div>
      <div className="admin-space-body admin-transfer-body">
        <p className="admin-transfer-hint">{description}</p>
        {children}
      </div>
    </section>
  );
}

/** The progress of the running activity - or the outcome of its last run. */
function Run({
  activity,
  status,
  details,
}: Readonly<{ activity: MaintenanceActivity; status: MaintenanceStatus; details?: React.ReactNode }>) {
  const run = status[activity]!;
  if (run.state === "IDLE") {
    return <p className="admin-space-empty">It hasn't run since the core was started.</p>;
  }
  const counted = activity === "reindex" ? undefined : status[activity];
  const percent = counted ? progressPercent(counted) : undefined;
  return (
    <div className="maintenance-run">
      {run.state === "RUNNING" && (
        <div className="maintenance-run-progress" role="status">
          <div className="maintenance-run-progress-header">
            <span className="maintenance-run-title">{activityTitle(activity, status)}</span>
            <span className="admin-result-count">{activityProgress(activity, status)}</span>
          </div>
          <ProgressBar
            animated
            now={percent ?? (activity === "reindex" ? 100 : 0)}
            className="maintenance-run-bar"
            aria-label={activityTitle(activity, status)}
          />
        </div>
      )}
      <dl className="maintenance-run-facts">
        <dt>Started</dt>
        <dd>
          <Timestamp value={run.startedAt ?? undefined} fallback="-" />
        </dd>
        {run.state !== "RUNNING" && (
          <>
            <dt>Finished</dt>
            <dd>
              <Timestamp value={run.finishedAt ?? undefined} fallback="-" />
            </dd>
          </>
        )}
        {details}
      </dl>
      {run.state === "FAILED" && (
        <Alert variant="danger" className="maintenance-run-error">
          {run.error || "The run failed."}
        </Alert>
      )}
    </div>
  );
}

function SpaceSelect({
  id,
  value,
  spaces,
  disabled,
  onChange,
}: Readonly<{ id: string; value: string; spaces?: ManagedSpace[]; disabled: boolean; onChange: (space: string) => void }>) {
  return (
    <Form.Group controlId={id} className="maintenance-option">
      <Form.Label>Space</Form.Label>
      <Form.Select size="sm" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">All spaces</option>
        {spaces?.map((s) => (
          <option key={s.identifier} value={s.identifier}>
            {s.name && s.name !== s.identifier ? `${s.name} (${s.identifier})` : s.identifier}
          </option>
        ))}
      </Form.Select>
    </Form.Group>
  );
}

function StartError({ error, onClose }: Readonly<{ error?: string; onClose: () => void }>) {
  return error ? (
    <Alert variant="danger" dismissible onClose={onClose} className="maintenance-start-error">
      {error}
    </Alert>
  ) : null;
}

function StartButton({ label, busy, disabled, onClick }: Readonly<{ label: string; busy: boolean; disabled: boolean; onClick: () => void }>) {
  return (
    <Button variant="outline-dark" size="sm" disabled={busy || disabled} onClick={onClick}>
      {busy ? <Spinner animation="border" size="sm" /> : <Play size={14} aria-hidden />} {label}
    </Button>
  );
}

function ValidationCard({ status, spaces }: Readonly<{ status: MaintenanceStatus; spaces?: ManagedSpace[] }>) {
  const validation = status.validation!;
  const [space, setSpace] = useState("");
  const start = useStart((token) => startValidation(token, space || undefined));
  const running = validation.state === "RUNNING";
  const result = validation.result;
  return (
    <ActivityCard
      id="validation"
      title="Validation"
      state={validation.state}
      description="Validates the in progress instances against the validation schemas of their types and replaces their stored validation results."
    >
      <Run
        activity="validation"
        status={status}
        details={
          <>
            <dt>Scope</dt>
            <dd>{validation.space ?? "All spaces"}</dd>
            {result && validation.state !== "RUNNING" && (
              <>
                <dt>Result</dt>
                <dd>
                  {NUMBER_FORMAT.format(result.validated)} of {NUMBER_FORMAT.format(result.instances)} instances validated,{" "}
                  {NUMBER_FORMAT.format(result.failed)} violate a schema
                </dd>
              </>
            )}
          </>
        }
      />
      <StartError error={start.error} onClose={start.clearError} />
      <div className="maintenance-options">
        <SpaceSelect id="maintenance-validation-space" value={space} spaces={spaces} disabled={start.busy} onChange={setSpace} />
        <StartButton label="Start validation" busy={start.busy} disabled={running} onClick={start.run} />
      </div>
    </ActivityCard>
  );
}

function InferenceCard({ status, spaces }: Readonly<{ status: MaintenanceStatus; spaces?: ManagedSpace[] }>) {
  const inference = status.inference!;
  const [space, setSpace] = useState("");
  const [force, setForce] = useState(false);
  const start = useStart((token) => startInference(token, space || undefined, force));
  const running = inference.state === "RUNNING";
  return (
    <ActivityCard
      id="inference"
      title="Inference"
      state={inference.state}
      description="Combines the contributions to each instance into the instance the users see - e.g. after the inference rules have changed."
    >
      <Run
        activity="inference"
        status={status}
        details={
          <>
            <dt>Scope</dt>
            <dd>
              {inference.space ?? "All spaces"}
              {inference.force && " - forced"}
            </dd>
            {inference.state !== "RUNNING" && inference.state !== "IDLE" && (
              <>
                <dt>Result</dt>
                <dd>
                  {NUMBER_FORMAT.format(inference.processed)} of {NUMBER_FORMAT.format(inference.total)} instances processed
                  {inference.failedBatches > 0 && `, ${inference.failedBatches} failed batches`}
                </dd>
              </>
            )}
          </>
        }
      />
      <StartError error={start.error} onClose={start.clearError} />
      <div className="maintenance-options">
        <SpaceSelect id="maintenance-inference-space" value={space} spaces={spaces} disabled={start.busy} onChange={setSpace} />
        <Form.Check
          id="maintenance-inference-force"
          className="maintenance-option maintenance-option--check"
          label="Also the unchanged instances"
          checked={force}
          disabled={start.busy}
          onChange={(e) => setForce(e.target.checked)}
        />
        <StartButton label="Start inference" busy={start.busy} disabled={running} onClick={start.run} />
      </div>
    </ActivityCard>
  );
}

function ReindexCard({ status }: Readonly<{ status: MaintenanceStatus }>) {
  const reindex = status.reindex!;
  const [stage, setStage] = useState<Stage | "">("");
  const [confirming, setConfirming] = useState(false);
  const start = useStart((token) => startReindex(token, stage || undefined));
  const running = reindex.state === "RUNNING";
  return (
    <ActivityCard
      id="reindex"
      title="Graph reindexing"
      state={reindex.state}
      description="Rebuilds the graph database from the primary store. Instances can't be created, changed or released while it runs."
    >
      <Run
        activity="reindex"
        status={status}
        details={
          <>
            <dt>Stages</dt>
            <dd>{reindex.stages.length > 0 ? reindex.stages.map((s) => STAGE_LABELS[s]).join(", ") : "-"}</dd>
            {reindex.results.map((r) => (
              <React.Fragment key={r.stage ?? "unknown"}>
                <dt>{r.stage ? STAGE_LABELS[r.stage] : "Stage"}</dt>
                <dd>
                  {NUMBER_FORMAT.format(r.instances)} instances, {NUMBER_FORMAT.format(r.relations)} relations
                  {r.skippedInstances > 0 && `, ${NUMBER_FORMAT.format(r.skippedInstances)} instances skipped`}
                  {r.droppedRelations > 0 && `, ${NUMBER_FORMAT.format(r.droppedRelations)} relations dropped`}
                </dd>
              </React.Fragment>
            ))}
          </>
        }
      />
      <StartError error={start.error} onClose={start.clearError} />
      <div className="maintenance-options">
        <Form.Group controlId="maintenance-reindex-stage" className="maintenance-option">
          <Form.Label>Stage</Form.Label>
          <Form.Select size="sm" value={stage} disabled={start.busy} onChange={(e) => setStage(e.target.value as Stage | "")}>
            <option value="">All stages</option>
            <option value="IN_PROGRESS">{STAGE_LABELS.IN_PROGRESS}</option>
            <option value="RELEASED">{STAGE_LABELS.RELEASED}</option>
          </Form.Select>
        </Form.Group>
        <StartButton label="Start reindexing" busy={start.busy} disabled={running} onClick={() => setConfirming(true)} />
      </div>
      {confirming && (
        <Modal show onHide={() => setConfirming(false)} centered className="admin-modal">
          <Modal.Header closeButton>
            <Modal.Title>Reindex the graph</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            The graph database of {stage ? `the stage "${STAGE_LABELS[stage]}"` : "all stages"} is rebuilt. Until it has finished,
            nobody can create, change or release instances. Depending on the size of the graph, this can take a while.
          </Modal.Body>
          <Modal.Footer>
            <Button variant="outline-secondary" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              variant="dark"
              onClick={() => {
                setConfirming(false);
                void start.run();
              }}
            >
              Start reindexing
            </Button>
          </Modal.Footer>
        </Modal>
      )}
    </ActivityCard>
  );
}

function ResolveCard() {
  const [done, setDone] = useState(false);
  const start = useStart(async (token) => {
    setDone(false);
    await resolveRelations(token);
    setDone(true);
  });
  return (
    <ActivityCard
      id="resolve"
      title="Link resolution"
      description="Resolves the links pointing to instances which weren't known when the links were stored. It has no status - the request returns once it is done."
    >
      <StartError error={start.error} onClose={start.clearError} />
      <div className="maintenance-options">
        <Button variant="outline-dark" size="sm" disabled={start.busy} onClick={start.run}>
          {start.busy ? <Spinner animation="border" size="sm" /> : <Link2 size={14} aria-hidden />} Resolve links
        </Button>
        {done && !start.busy && (
          <span className="maintenance-done" role="status">
            <CircleCheck size={14} aria-hidden /> Resolved
          </span>
        )}
      </div>
    </ActivityCard>
  );
}
