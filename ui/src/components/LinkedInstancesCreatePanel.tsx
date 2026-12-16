import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Collapse, Form } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronDown, faChevronUp, faPlus } from "@fortawesome/free-solid-svg-icons";
import {
  buildBulkInstanceNames,
  createDraftLinkedInstances,
  LinkedInstance,
} from "../modules/editor/editorMockData";
import {
  findSpace,
  spaceLabel,
  useQuerySpaces,
} from "../modules/query-builder/useQueryBuilderData";
import { SingleSelectDropdown } from "./MultiSelectFilterDropdown";
import "./LinkedInstancesCreatePanel.css";

// Only a guard against typos (e.g. 10000 instead of 100) - all instances are created as drafts in the browser
const MAX_BULK_CREATE = 1000;

type LinkedInstancesCreatePanelProps = {
  allowedTypes: string[];
  defaultSpace: string;
  show?: boolean;
  /** If only one instance can be created at a time (no quantity) */
  single?: boolean;
  onCreate: (instances: LinkedInstance[]) => void;
};

export default function LinkedInstancesCreatePanel({
  allowedTypes,
  defaultSpace,
  show = true,
  single = false,
  onCreate,
}: LinkedInstancesCreatePanelProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [createType, setCreateType] = useState(allowedTypes[0] ?? "");
  const [namePrefix, setNamePrefix] = useState("");
  // Kept as typed so the field can be cleared and retyped - validated instead of clamped
  const [quantityInput, setQuantityInput] = useState("1");
  const [chosenSpace, setChosenSpace] = useState<string>();
  const { data: spaces, error: spacesError } = useQuerySpaces();
  const creatableSpaces = useMemo(
    () => spaces?.filter((candidate) => candidate.canCreate) ?? [],
    [spaces],
  );
  const spaceOptions = useMemo(
    () => creatableSpaces.map((candidate) => candidate.identifier),
    [creatableSpaces],
  );
  const formatSpace = useCallback(
    (identifier: string) => spaceLabel(findSpace(creatableSpaces, identifier), identifier),
    [creatableSpaces],
  );
  // The chosen space - initially the one of the parent if the user can create instances in it, otherwise the first
  // (their private one)
  const space = (
    findSpace(creatableSpaces, chosenSpace) ??
    findSpace(creatableSpaces, defaultSpace) ??
    creatableSpaces[0]
  )?.identifier ?? "";

  useEffect(() => {
    if (!show) {
      return;
    }

    setIsExpanded(false);
    setCreateType(allowedTypes[0] ?? "");
    setNamePrefix("");
    setQuantityInput("1");
    setChosenSpace(undefined);
  }, [allowedTypes, defaultSpace, show]);

  const parsedQuantity = /^\d+$/.test(quantityInput.trim()) ? Number(quantityInput.trim()) : Number.NaN;
  const isQuantityValid = single || (parsedQuantity >= 1 && parsedQuantity <= MAX_BULK_CREATE);
  const quantity = single || !isQuantityValid ? 1 : parsedQuantity;
  const previewNames = useMemo(
    () => buildBulkInstanceNames(namePrefix, quantity).slice(0, 5),
    [namePrefix, quantity],
  );
  const hiddenPreviewCount = Math.max(
    buildBulkInstanceNames(namePrefix, quantity).length - previewNames.length,
    0,
  );
  const canCreate =
    createType.trim().length > 0 &&
    namePrefix.trim().length > 0 &&
    isQuantityValid &&
    space.length > 0;
  let noSpaceMessage = "Loading spaces...";
  if (spacesError) {
    noSpaceMessage = "Could not load the spaces";
  } else if (spaces) {
    noSpaceMessage = "No spaces you can create in";
  }
  let createLabel = "Create & select";
  if (!single) {
    createLabel = quantity > 1 ? `Create & add (${quantity})` : "Create & add";
  }

  const handleCreate = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const names = buildBulkInstanceNames(namePrefix, quantity);

    if (names.length === 0) {
      return;
    }

    onCreate(
      createDraftLinkedInstances(createType, names, space),
    );

    setNamePrefix("");
    setQuantityInput("1");
    if (single) {
      setIsExpanded(false);
    }
  };

  return (
    <div className="linked-instances-create-panel mb-3">
      <Button
        type="button"
        variant="link"
        size="sm"
        className="linked-instances-create-panel-toggle p-0"
        onClick={() => setIsExpanded((previous) => !previous)}
        aria-expanded={isExpanded}
        aria-controls="linked-instances-create-panel-form"
      >
        <FontAwesomeIcon icon={faPlus} className="me-2" />
        Create new instance
        <FontAwesomeIcon
          icon={isExpanded ? faChevronUp : faChevronDown}
          className="ms-2 linked-instances-create-panel-toggle-icon"
        />
      </Button>

      <Collapse in={isExpanded}>
        <div
          id="linked-instances-create-panel-form"
          className="linked-instances-create-panel-form"
        >
          <div
            className={`linked-instances-create-panel-fields${
              single ? " linked-instances-create-panel-fields--single" : ""
            }`}
          >
            <Form.Group className="linked-instances-create-panel-field">
              <Form.Label>Type</Form.Label>
              <Form.Select
                value={createType}
                onChange={(event) => setCreateType(event.target.value)}
                aria-label="Type for new instance"
              >
                {allowedTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Form.Select>
            </Form.Group>

            <Form.Group className="linked-instances-create-panel-field linked-instances-create-panel-field--name">
              <Form.Label>
                {quantity > 1 ? "Name prefix" : "Name"}
              </Form.Label>
              <Form.Control
                type="text"
                value={namePrefix}
                onChange={(event) => setNamePrefix(event.target.value)}
                placeholder={
                  quantity > 1 ? "e.g. Blade-Rack-A" : "e.g. Blade-Rack-A1"
                }
              />
            </Form.Group>

            {!single && (
              <Form.Group className="linked-instances-create-panel-field linked-instances-create-panel-field--quantity">
                <Form.Label>Qty</Form.Label>
                <Form.Control
                  type="number"
                  min={1}
                  max={MAX_BULK_CREATE}
                  value={quantityInput}
                  isInvalid={!isQuantityValid}
                  onChange={(event) => setQuantityInput(event.target.value)}
                  onBlur={() => {
                    if (quantityInput.trim() === "") {
                      setQuantityInput("1");
                    }
                  }}
                />
              </Form.Group>
            )}

            <Form.Group className="linked-instances-create-panel-field linked-instances-create-panel-field--space">
              <Form.Label>Space</Form.Label>
              <SingleSelectDropdown
                label="Space for new instance"
                options={spaceOptions}
                selected={space}
                onChange={setChosenSpace}
                formatOption={formatSpace}
                placeholder={noSpaceMessage}
                disabled={creatableSpaces.length === 0}
                searchPlaceholder="Search spaces..."
                emptyMessage="No spaces found"
                menuClassName="multi-select-filter-dropdown-menu--wide"
              />
            </Form.Group>
          </div>

          {!isQuantityValid && (
            <div className="linked-instances-create-panel-preview text-danger">
              The quantity has to be between 1 and {MAX_BULK_CREATE}
            </div>
          )}
          {previewNames.length > 0 && quantity > 1 && (
            <div className="linked-instances-create-panel-preview text-muted">
              Will create: {previewNames.join(", ")}
              {hiddenPreviewCount > 0 && `, +${hiddenPreviewCount} more`}
            </div>
          )}

          <div className="linked-instances-create-panel-actions">
            <Button
              type="button"
              variant="outline-dark"
              size="sm"
              onClick={handleCreate}
              disabled={!canCreate}
            >
              {createLabel}
            </Button>
          </div>
        </div>
      </Collapse>
    </div>
  );
}
