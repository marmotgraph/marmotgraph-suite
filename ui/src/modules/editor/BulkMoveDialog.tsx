import React, { useEffect, useState } from "react";
import { Alert, Button, Form, Modal, Spinner } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import {
  isCurrentSpace,
  moveDestinationSpaces,
  SPACE_SEARCH_FROM,
  windowSpaces,
} from "../../components/SpacePicker";
import { findSpace, spaceLabel } from "../query-builder/useQueryBuilderData";
import { QuerySpace } from "../../services/queries";
import { InstanceSummary } from "./editorMockData";
import { noPermission } from "../../components/DisabledHint";

/** A released instance stays in its space until it is unreleased. The core rejects the move. */
function isReleased(instance: InstanceSummary) {
  return instance.releaseStatus === "released" || instance.releaseStatus === "has changed";
}

/** The user can move an instance they may edit, once it is unreleased. */
function canMoveInstance(instance: InstanceSummary) {
  return instance.permissions.includes("Edit") && !isReleased(instance);
}

/** Why the bulk move control is disabled, when the selection cannot be moved. */
export function moveDisabledReason(
  instances: InstanceSummary[],
  spaces: QuerySpace[] | undefined,
  spacesError?: string,
): string | undefined {
  if (!instances.some(canMoveInstance)) {
    if (instances.some((instance) => instance.permissions.includes("Edit"))) {
      return "Unrelease the selected instances before changing their space.";
    }
    return noPermission("edit the selected instances");
  }
  if (spacesError) {
    return "Spaces could not be loaded.";
  }
  if (spaces && moveDestinationSpaces(spaces).length === 0) {
    return "No spaces you can create in";
  }
  return undefined;
}

/**
 * Why part of a selection stays behind, when the move is still available for the rest.
 * Empty when every selected instance can move, or when none can (that reason disables the action).
 */
export function moveBlockedSummary(instances: InstanceSummary[]): string | undefined {
  const released = instances.filter(isReleased).length;
  const blocked = instances.filter(
    (instance) => !isReleased(instance) && !instance.permissions.includes("Edit"),
  ).length;
  const skipped = released + blocked;
  if (skipped === 0 || skipped === instances.length) {
    return undefined;
  }
  if (released > 0 && blocked === 0) {
    return released === 1
      ? "1 released instance can't be moved until it is unreleased. The others can."
      : `${released} released instances can't be moved until they are unreleased. The others can.`;
  }
  if (blocked > 0 && released === 0) {
    return blocked === 1
      ? "1 instance can't be moved without the Edit permission. The others can."
      : `${blocked} instances can't be moved without the Edit permission. The others can.`;
  }
  return `${skipped} instances can't be moved: ${released} released, ${blocked} without the Edit permission. The others can.`;
}

function countPhrase(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * Confirms moving the selection to a space the user can create instances in.
 * Released instances and instances the user may not edit stay where they are.
 */
export default function BulkMoveDialog({
  show,
  instances,
  spaces,
  spacesError,
  moving,
  error,
  onHide,
  onRemove,
  onConfirm,
}: {
  show: boolean;
  instances: InstanceSummary[];
  spaces?: QuerySpace[];
  spacesError?: string;
  moving: boolean;
  error?: string;
  onHide: () => void;
  onRemove: (instanceId: string) => void;
  onConfirm: (space: QuerySpace, instanceIds: string[]) => void;
}) {
  const [targetId, setTargetId] = useState<string>();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (show) {
      setTargetId(undefined);
      setQuery("");
    }
  }, [show]);

  const loaded = spaces !== undefined;
  const destinations = moveDestinationSpaces(spaces ?? []);
  const { visible, total } = windowSpaces(destinations, query, targetId ?? "");
  const target = destinations.find((space) => space.identifier === targetId);
  const searchable = destinations.length > SPACE_SEARCH_FROM;
  const released = instances.filter(isReleased);
  const blocked = instances.filter((instance) => !isReleased(instance) && !instance.permissions.includes("Edit"));
  const movable = instances.filter(canMoveInstance);
  const alreadyThere = target ? movable.filter((instance) => isCurrentSpace(target, instance.space)) : [];
  const toMove = target ? movable.filter((instance) => !isCurrentSpace(target, instance.space)) : [];

  let status: string | undefined;
  if (query.trim() && total === 0) {
    status = `No spaces match “${query.trim()}”`;
  } else if (visible.length < total) {
    status = `Showing ${visible.length} of ${total}. Keep typing to narrow the list.`;
  }

  const spaceName = (instance: InstanceSummary) => {
    const known = findSpace(spaces, instance.space);
    return known ? spaceLabel(known) : instance.space;
  };

  return (
    <Modal
      show={show}
      onHide={() => {
        if (!moving) {
          onHide();
        }
      }}
      keyboard={!moving}
      backdrop={moving ? "static" : true}
      centered
      scrollable
      aria-labelledby="bulk-move-title"
    >
      <Modal.Header closeButton={!moving}>
        <Modal.Title id="bulk-move-title">Move to another space</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <p>Choose the space. The move applies when you confirm.</p>
        {spacesError && (
          <Alert variant="danger">{spacesError}</Alert>
        )}
        {!loaded && !spacesError && <p className="text-muted">Loading spaces…</p>}
        {loaded && destinations.length === 0 && (
          <p className="text-muted mb-0">No spaces you can create in.</p>
        )}
        {loaded && destinations.length > 0 && (
          <>
            {searchable && (
              <Form.Control
                type="search"
                size="sm"
                className="bulk-move-search"
                placeholder="Search spaces"
                aria-label="Search spaces"
                autoComplete="off"
                value={query}
                disabled={moving}
                onChange={(event) => setQuery(event.target.value)}
              />
            )}
            {status && (
              <p className="bulk-move-status" role="status">
                {status}
              </p>
            )}
            <div className="bulk-move-spaces" role="radiogroup" aria-label="Space">
              {visible.map((space) => (
                <Form.Check
                  key={space.identifier}
                  type="radio"
                  id={`bulk-move-space-${space.identifier}`}
                  name="bulk-move-space"
                  label={spaceLabel(space)}
                  checked={targetId === space.identifier}
                  disabled={moving}
                  onChange={() => setTargetId(space.identifier)}
                />
              ))}
            </div>
          </>
        )}

        {released.length > 0 && (
          <p className="delete-modal-warning">
            <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
            <span>
              {countPhrase(released.length, "selected instance is", "selected instances are")} released and
              can't be moved. Unrelease {released.length === 1 ? "it" : "them"} before changing{" "}
              {released.length === 1 ? "its" : "their"} space.
              {instances.length > released.length && " Only the remaining ones are moved."}
            </span>
          </p>
        )}
        {blocked.length > 0 && (
          <p className="delete-modal-warning">
            <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
            <span>
              {countPhrase(blocked.length, "selected instance can't", "selected instances can't")} be moved
              without the Edit permission.
              {instances.length > blocked.length && " Only the remaining ones are moved."}
            </span>
          </p>
        )}
        {alreadyThere.length > 0 && target && (
          <p className="delete-modal-warning">
            <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
            <span>
              {countPhrase(alreadyThere.length, "selected instance is", "selected instances are")} already in{" "}
              {spaceLabel(target)} and {alreadyThere.length === 1 ? "stays" : "stay"} there.
            </span>
          </p>
        )}

        <p className="text-muted small mt-3">Click on an instance to remove it from the move.</p>
        <ul className="list-unstyled mb-0">
          {instances.map((instance) => {
            const skipped =
              isReleased(instance) || !instance.permissions.includes("Edit")
                ? "Will not be moved"
                : target && isCurrentSpace(target, instance.space)
                  ? "Already in this space"
                  : undefined;
            return (
              <li key={instance.instanceId}>
                <button
                  type="button"
                  className="bulk-move-instance"
                  disabled={moving}
                  onClick={() => onRemove(instance.instanceId)}
                >
                  <span className="bulk-move-instance-name">{instance.instanceName}</span>
                  <span className="bulk-move-instance-meta">
                    {instance.type}
                    {" · "}
                    {spaceName(instance)}
                  </span>
                  {skipped && <span className="bulk-move-instance-skip">{skipped}</span>}
                </button>
              </li>
            );
          })}
        </ul>
        {instances.length === 0 && (
          <p className="text-muted text-center mt-3 mb-0">No instances selected.</p>
        )}
        {error && (
          <Alert variant="danger" className="mt-3 mb-0">
            {error}
          </Alert>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onHide} disabled={moving}>
          Cancel
        </Button>
        <Button
          variant="dark"
          onClick={() => target && onConfirm(target, toMove.map((instance) => instance.instanceId))}
          disabled={moving || !target || toMove.length === 0}
          aria-busy={moving}
        >
          {moving && <Spinner animation="border" size="sm" className="me-2" aria-hidden="true" />}
          {moving ? "Moving…" : "Move"}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
