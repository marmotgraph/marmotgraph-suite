import React, { useState } from "react";
import { Activity, X } from "lucide-react";
import { ProgressBar } from "react-bootstrap";
import { Link, useLocation } from "react-router-dom";
import { useMaintenanceStatus } from "../contexts/MaintenanceStatusContext";
import { MaintenanceActivity, MaintenanceStatus, progressPercent, runningActivities } from "../services/maintenance";
import "./ConfigurationNotices.css";
import "./MaintenanceActivityToast.css";

/** Where the activities are followed and started. */
export const MAINTENANCE_PATH = "/admin/maintenance";

const NUMBER_FORMAT = new Intl.NumberFormat();

/** What the running activity does - e.g. "Validating the instances of myspace". */
export function activityTitle(activity: MaintenanceActivity, status: MaintenanceStatus): string {
  switch (activity) {
    case "validation":
      return `Validating ${status.validation?.space ? `the instances of ${status.validation.space}` : "all instances"}`;
    case "inference":
      return `Inferring ${status.inference?.space ? `the instances of ${status.inference.space}` : "all instances"}`;
    case "reindex": {
      const stages = status.reindex?.stages ?? [];
      return stages.length === 1 ? `Reindexing the graph (${stages[0] === "RELEASED" ? "released" : "in progress"})` : "Reindexing the graph";
    }
  }
}

/** How far the running activity has got - e.g. "1,000 of 4,000 instances · 25%". */
export function activityProgress(activity: MaintenanceActivity, status: MaintenanceStatus): string {
  const counted = activity === "validation" ? status.validation : activity === "inference" ? status.inference : null;
  if (!counted) {
    const done = status.reindex?.results.length ?? 0;
    const stages = status.reindex?.stages.length ?? 0;
    return stages > 1 ? `${done} of ${stages} stages done` : "Running…";
  }
  const percent = progressPercent(counted);
  return percent === undefined
    ? "Preparing…"
    : `${NUMBER_FORMAT.format(counted.processed)} of ${NUMBER_FORMAT.format(counted.total)} instances · ${percent}%`;
}

/**
 * A bar with the progress of the running activity - filled while the graph is reindexed, which doesn't tell how far it
 * has got, and empty while a counted activity is prepared.
 */
export function ActivityProgressBar({ activity, status }: Readonly<{ activity: MaintenanceActivity; status: MaintenanceStatus }>) {
  const counted = activity === "reindex" ? undefined : status[activity];
  const percent = counted ? progressPercent(counted) : undefined;
  return (
    <ProgressBar
      animated
      now={percent ?? (activity === "reindex" ? 100 : 0)}
      className="maintenance-activity-bar"
      aria-label={activityTitle(activity, status)}
    />
  );
}

/**
 * Tells the users who may run the background activities on the graph (validation, inference, reindexing) that one of
 * them is running - a small overlay in the bottom right corner of every screen but the maintenance itself, which shows
 * the details. Every other user is told that the graph is reindexed too - without the details - since they can't change
 * instances meanwhile.
 * It can be dismissed until another activity starts.
 */
export function MaintenanceActivityToast() {
  const { status, runnable } = useMaintenanceStatus();
  const { pathname } = useLocation();
  const [dismissed, setDismissed] = useState<string>();
  // The reindexing is told about to every user - its details only to the ones who may run it
  const running = runningActivities(status).filter((a) => a === "reindex" || runnable.includes(a));
  const detailed = (activity: MaintenanceActivity) => runnable.includes(activity);
  const key = running.join(",");
  // The maintenance shows the details of the activities the user may run
  const onMaintenance = pathname.startsWith(MAINTENANCE_PATH) && running.every(detailed);
  if (!status || running.length === 0 || onMaintenance || dismissed === key) {
    return null;
  }
  // Changes of instances are rejected while the graph is reindexed - worth a warning rather than an information
  const blocking = running.includes("reindex");
  return (
    <div
      className={`configuration-notice maintenance-activity-toast ${blocking ? "configuration-notice--warning" : "configuration-notice--info"}`}
      role="status"
    >
      <Activity size={16} aria-hidden="true" className="configuration-notice-icon" />
      <ul className="configuration-notice-text maintenance-activity-list">
        {running.map((activity) => (
          <li key={activity}>
            <strong>{detailed(activity) ? activityTitle(activity, status) : "Reindexing the graph"}</strong>
            {detailed(activity) && <span className="maintenance-activity-progress"> {activityProgress(activity, status)}</span>}
            {activity === "reindex" && <span> - instances can't be changed until it has finished.</span>}
            <ActivityProgressBar activity={activity} status={status} />
          </li>
        ))}
      </ul>
      <button type="button" className="maintenance-activity-dismiss" aria-label="Dismiss" onClick={() => setDismissed(key)}>
        <X size={14} aria-hidden="true" />
      </button>
      {runnable.length > 0 && (
        <Link to={MAINTENANCE_PATH} className="maintenance-activity-link">
          View maintenance
        </Link>
      )}
    </div>
  );
}
