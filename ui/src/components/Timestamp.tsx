import React from "react";

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const DATE_ONLY = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const TIME_ONLY = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

/**
 * A timestamp in the locale of the user - the exact (ISO) value is shown as tooltip. The fallback is shown if there is
 * no (valid) value. `stacked` puts the time on the line under the date.
 */
export function Timestamp({
  value,
  fallback,
  stacked = false,
}: {
  value?: string;
  fallback: React.ReactNode;
  stacked?: boolean;
}) {
  const date = value ? new Date(value) : undefined;
  if (!date || Number.isNaN(date.getTime())) {
    return <>{fallback}</>;
  }
  if (!stacked) {
    return (
      <time dateTime={value} title={value}>
        {DATE_FORMAT.format(date)}
      </time>
    );
  }
  return (
    <time dateTime={value} title={value} className="timestamp-stacked">
      <span className="timestamp-date">{DATE_ONLY.format(date)}</span>
      <span className="timestamp-time">{TIME_ONLY.format(date)}</span>
    </time>
  );
}
