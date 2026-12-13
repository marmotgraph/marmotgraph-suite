import React from "react";
import { Activity } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useMaintenanceStatus } from "../contexts/MaintenanceStatusContext";
import { MaintenanceActivity, MaintenanceStatus, progressPercent, runningActivities } from "../services/maintenance";
import "./ConfigurationNotices.css";
import "./MaintenanceActivityBar.css";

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
 * Tells the users who may run the background activities on the graph (validation, inference, reindexing) that one of
 * them is running - on every screen but the maintenance itself, which shows the details.
 */
export function MaintenanceActivityBar() {
  const { status } = useMaintenanceStatus();
  const { pathname } = useLocation();
  const running = runningActivities(status);
  if (!status || running.length === 0 || pathname.startsWith(MAINTENANCE_PATH)) {
    return null;
  }
  // Changes of instances are rejected while the graph is reindexed - worth a warning rather than an information
  const blocking = running.includes("reindex");
  return (
    <div
      className={`configuration-notice configuration-notice--bar ${blocking ? "configuration-notice--warning" : "configuration-notice--info"}`}
      role="status"
    >
      <Activity size={16} aria-hidden="true" className="configuration-notice-icon" />
      <ul className="configuration-notice-text maintenance-activity-list">
        {running.map((activity) => (
          <li key={activity}>
            <strong>{activityTitle(activity, status)}</strong>
            <span className="maintenance-activity-progress"> {activityProgress(activity, status)}</span>
            {activity === "reindex" && <span> - instances can't be changed until it has finished.</span>}
          </li>
        ))}
      </ul>
      <Link to={MAINTENANCE_PATH} className="maintenance-activity-link">
        View maintenance
      </Link>
    </div>
  );
}
