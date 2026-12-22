import React from "react";
import { useUnsavedInstances } from "../contexts/UnsavedInstancesContext";
import { useLeaveGuard } from "../contexts/LeaveConfirmationContext";

const isEditorPath = (pathname: string) => pathname === "/editor" || pathname.startsWith("/editor/");

/**
 * Asks before the user leaves the editor with unsaved changes. Within the suite, the drafts stay for this tab but are
 * only shown in the editor. Closing or reloading the tab (or leaving the suite) is confirmed by the browser - drafts
 * don't outlive the tab.
 */
export default function LeaveEditorGuard() {
  const { drafts } = useUnsavedInstances();
  const instances = drafts.length === 1 ? "1 instance has" : `${drafts.length} instances have`;

  useLeaveGuard(
    drafts.length > 0
      ? {
          leaves: (current, next) => isEditorPath(current.pathname) && !isEditorPath(next.pathname),
          title: "Leave with unsaved changes?",
          message: (
            <>
              <p className="unsaved-action-summary">{instances} unsaved changes.</p>
              <p className="unsaved-action-intro mb-0">
                They are kept while this tab is open and can be saved when you come back to the editor.
              </p>
            </>
          ),
          leaveLabel: "Leave editor",
        }
      : undefined,
  );

  return null;
}
