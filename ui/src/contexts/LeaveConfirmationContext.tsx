import React, { createContext, ReactNode, useContext, useEffect, useId, useRef } from "react";
import { Button, Modal } from "react-bootstrap";
import { Location, useBlocker } from "react-router-dom";
import "../components/UnsavedInstancesPanel.css";

/** Unsaved work that is to be confirmed before the user navigates away from it. */
export type LeaveGuard = {
  /** Whether going from the current to the next location leaves the unsaved work */
  leaves: (current: Location, next: Location) => boolean;
  title: string;
  message: ReactNode;
  leaveLabel: string;
};

type Guards = Map<string, React.RefObject<LeaveGuard | undefined>>;

const LeaveConfirmationContext = createContext<Guards | undefined>(undefined);

/**
 * Confirms leaving unsaved work - a router only supports one blocker, so the screens register their unsaved work here
 * (by useLeaveGuard) instead of blocking themselves.
 */
export function LeaveConfirmationProvider({ children }: { children: ReactNode }) {
  const guards = useRef<Guards>(new Map()).current;
  const blocking = useRef<LeaveGuard>(undefined);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    blocking.current = [...guards.values()]
      .map((guard) => guard.current)
      .find((guard) => guard?.leaves(currentLocation, nextLocation));
    return !!blocking.current;
  });

  const guard = blocking.current;
  const stay = () => blocker.reset?.();

  return (
    <LeaveConfirmationContext.Provider value={guards}>
      {children}
      <Modal
        show={blocker.state === "blocked" && !!guard}
        onHide={stay}
        centered
        animation={false}
        dialogClassName="leave-confirmation-dialog"
        aria-labelledby="leave-confirmation-title"
        aria-describedby="leave-confirmation-description"
      >
        <Modal.Header closeButton>
          <Modal.Title id="leave-confirmation-title">{guard?.title}</Modal.Title>
        </Modal.Header>
        <Modal.Body id="leave-confirmation-description">{guard?.message}</Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={stay}>
            Keep editing
          </Button>
          <Button variant="dark" onClick={() => blocker.proceed?.()}>
            {guard?.leaveLabel}
          </Button>
        </Modal.Footer>
      </Modal>
    </LeaveConfirmationContext.Provider>
  );
}

/**
 * Asks before the user leaves unsaved work - within the suite by a dialog, when the tab is closed or reloaded (or the
 * suite is left) by the browser. Nothing is asked while the guard is undefined.
 */
export function useLeaveGuard(guard: LeaveGuard | undefined) {
  const guards = useContext(LeaveConfirmationContext);
  if (!guards) {
    throw new Error("useLeaveGuard must be used within a LeaveConfirmationProvider");
  }
  const id = useId();
  // The latest guard is asked - it changes with every render
  const current = useRef(guard);
  current.current = guard;

  useEffect(() => {
    guards.set(id, current);
    return () => {
      guards.delete(id);
    };
  }, [guards, id]);

  const active = !!guard;
  useEffect(() => {
    if (!active) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older browsers only prompt if a return value is set
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);
}
