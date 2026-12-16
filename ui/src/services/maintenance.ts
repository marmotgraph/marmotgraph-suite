import { getJson, send } from "./http";
import { BulkValidationStatus } from "./statistics";

export type { BulkValidationStatus };

export type ActivityState = "IDLE" | "RUNNING" | "DONE" | "FAILED" | "UNKNOWN" | null;

/** The status of the current (or last) inference of the instances. */
export interface InferenceStatus {
  state: ActivityState;
  /** The space the inference is restricted to - null for all spaces. */
  space?: string | null;
  /** If even the instances which haven't changed are inferred again. */
  force: boolean;
  startedAt?: string | null;
  finishedAt?: string | null;
  total: number;
  processed: number;
  /** The number of batches which couldn't be inferred. */
  failedBatches: number;
  error?: string | null;
}

export type Stage = "IN_PROGRESS" | "RELEASED";

export interface ReindexResult {
  stage: Stage | null;
  instances: number;
  skippedInstances: number;
  nodes: number;
  relations: number;
  droppedRelations: number;
}

/** The status of the current (or last) reindexing of the graph database - instances can't be changed while it runs. */
export interface ReindexStatus {
  state: ActivityState;
  stages: Stage[];
  startedAt?: string | null;
  finishedAt?: string | null;
  /** One entry per finished stage. */
  results: ReindexResult[];
  error?: string | null;
}

/**
 * The status of each background activity - null for the ones the user isn't allowed to run but the reindexing, which
 * every user gets (without the results and the error if they may not run it).
 */
export interface MaintenanceStatus {
  validation: BulkValidationStatus | null;
  inference: InferenceStatus | null;
  reindex: ReindexStatus | null;
}

export type MaintenanceActivity = keyof MaintenanceStatus;

/** The global functionalities required to run (and to follow) the activities. */
export const VALIDATE_INSTANCES = "VALIDATE_INSTANCES";
export const INFER_SPACE = "INFER_SPACE";
export const REINDEX_GRAPH = "REINDEX_GRAPH";
export const RESOLVE_RELATIONS = "RESOLVE_RELATIONS";

/** The functionality required for each activity with a status. */
export const ACTIVITY_FUNCTIONALITIES: Record<MaintenanceActivity, string> = {
  validation: VALIDATE_INSTANCES,
  inference: INFER_SPACE,
  reindex: REINDEX_GRAPH,
};

/** The activities with a status the user may run (and follow in detail) - in the order they are listed. */
export function runnableActivities(functionalities: string[] | undefined): MaintenanceActivity[] {
  return (Object.keys(ACTIVITY_FUNCTIONALITIES) as MaintenanceActivity[]).filter((a) => !!functionalities?.includes(ACTIVITY_FUNCTIONALITIES[a]));
}

/** If the user may follow at least one of the activities with a status. */
export function followsMaintenance(functionalities: string[] | undefined): boolean {
  return runnableActivities(functionalities).length > 0;
}

/** If the user may run any of the activities - the maintenance section is available then. */
export function canRunMaintenance(functionalities: string[] | undefined): boolean {
  return followsMaintenance(functionalities) || !!functionalities?.includes(RESOLVE_RELATIONS);
}

/** The activities which are running right now - in the order they are listed. */
export function runningActivities(status: MaintenanceStatus | undefined): MaintenanceActivity[] {
  return status ? (Object.keys(ACTIVITY_FUNCTIONALITIES) as MaintenanceActivity[]).filter((a) => status[a]?.state === "RUNNING") : [];
}

/** The share of the processed instances in percent - undefined while the total isn't known yet. */
export function progressPercent(status: { total: number; processed: number }): number | undefined {
  return status.total > 0 ? Math.min(100, Math.floor((100 * status.processed) / status.total)) : undefined;
}

export function fetchMaintenanceStatus(accessToken: string): Promise<MaintenanceStatus> {
  return getJson("/api/maintenance/status", "the status of the maintenance", accessToken);
}

/** Validates the instances of the space (all spaces if none) - rejected (409) while a validation runs. */
export function startValidation(accessToken: string, space?: string): Promise<BulkValidationStatus> {
  return send("POST", `/api/maintenance/validation${query({ space })}`, "start the validation", accessToken);
}

/** Infers the instances of the space (all spaces if none) - rejected (409) while an inference runs. */
export function startInference(accessToken: string, space: string | undefined, force: boolean): Promise<InferenceStatus> {
  return send("POST", `/api/maintenance/inference${query({ space, force: String(force) })}`, "start the inference", accessToken);
}

/** Rebuilds the graph database of the stage (all stages if none) - rejected (409) while a reindexing runs. */
export function startReindex(accessToken: string, stage?: Stage): Promise<ReindexStatus> {
  return send("POST", `/api/maintenance/reindex${query({ stage })}`, "start the reindexing", accessToken);
}

/** Resolves the links to instances which weren't known so far - returns once done. */
export function resolveRelations(accessToken: string): Promise<void> {
  return send("POST", "/api/maintenance/resolve", "resolve the links", accessToken);
}

function query(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString();
  return search ? `?${search}` : "";
}
