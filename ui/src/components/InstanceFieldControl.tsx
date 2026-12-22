import React, { useState } from "react";
import { Button, Form } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTrashCan } from "@fortawesome/free-solid-svg-icons";
import CodeMirror from "@uiw/react-codemirror";
import LinkedInstancesField from "./LinkedInstancesField";
import MultipleTextField from "./MultipleTextField";
import NestedInstancesField from "./NestedInstancesField";
import { jsonEditorSetup, jsonExtensions } from "./jsonEditor";
import { fieldValueText } from "./fieldValueText";
import "./InstanceFieldControl.css";
import { LinkedInstance } from "../modules/editor/editorMockData";
import { FieldKind, InstanceField } from "../services/instances";

/** The props needed by the controls which only show / edit the plain value */
type ValueControlProps = {
  value: unknown;
  onChange: (value: unknown) => void;
  isEditMode: boolean;
};

export type InstanceFieldControlProps = ValueControlProps & {
  field: InstanceField;
  onInstanceClick: (instanceId: string) => void;
  currentInstanceId?: string;
  parentSpace?: string;
};

function asLinkedInstances(value: unknown): LinkedInstance[] {
  if (Array.isArray(value)) {
    return value as LinkedInstance[];
  }
  return value ? [value as LinkedInstance] : [];
}

/** A text based input - shows the plain value when not editing. */
function textInput(type: string, toInputValue: (text: string) => string = (text) => text) {
  return function TextInput({ value, onChange, isEditMode }: Readonly<ValueControlProps>) {
    if (!isEditMode) {
      return <div className="view-value">{fieldValueText(value)}</div>;
    }
    return (
      <Form.Control
        type={type}
        className={type === "color" ? "form-control-color" : undefined}
        value={toInputValue(fieldValueText(value))}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  };
}

function TextArea({ value, onChange, isEditMode }: Readonly<ValueControlProps>) {
  if (!isEditMode) {
    return <div className="view-value" style={{ whiteSpace: "pre-wrap" }}>{fieldValueText(value)}</div>;
  }
  return (
    <Form.Control
      as="textarea"
      rows={3}
      value={fieldValueText(value)}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function MultipleTexts({ field, value, onChange, isEditMode }: Readonly<ValueControlProps & Pick<InstanceFieldControlProps, "field">>) {
  return <MultipleTextField label={field.label} value={value} onChange={onChange} isEditMode={isEditMode} />;
}

function NumberInput({ value, onChange, isEditMode }: Readonly<ValueControlProps>) {
  if (!isEditMode) {
    return <div className="view-value">{fieldValueText(value)}</div>;
  }
  return (
    <Form.Control
      type="number"
      value={fieldValueText(value)}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
    />
  );
}

function CheckBox({ value, onChange, isEditMode }: Readonly<ValueControlProps>) {
  return (
    <Form.Check
      type="checkbox"
      checked={value === true}
      disabled={!isEditMode}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

/** Links to instances - a single link (LINK) is handled as a list of at most one. */
function linkedInstances(single: boolean) {
  return function LinkedInstances({
    field,
    value,
    onChange,
    isEditMode,
    onInstanceClick,
    currentInstanceId,
    parentSpace,
  }: Readonly<InstanceFieldControlProps>) {
    return (
      <LinkedInstancesField
        fieldLabel={field.label}
        allowedTypes={field.targetTypes}
        single={single}
        linkedInstances={asLinkedInstances(value)}
        onInstanceClick={onInstanceClick}
        isEditMode={isEditMode}
        onChange={
          isEditMode
            ? (instances) => onChange(single ? (instances.at(-1) ?? null) : instances)
            : undefined
        }
        currentInstanceId={currentInstanceId}
        parentSpace={parentSpace}
        variant={isEditMode ? "edit" : "view"}
      />
    );
  };
}

/** Embedded instances - a single one (SINGLE_NESTED) is handled as a list of at most one. */
function nestedInstances(single: boolean) {
  return function NestedInstances(props: Readonly<InstanceFieldControlProps>) {
    return (
      <NestedInstancesField
        {...props}
        single={single}
        FieldControl={InstanceFieldControl}
      />
    );
  };
}

function toJsonText(value: unknown): string {
  return value === null || value === undefined ? "" : JSON.stringify(value, null, 2);
}

/** Fields of unknown shape - edited as raw JSON (an empty text or "Remove value" clears the value). */
function UnsupportedField({ value, onChange, isEditMode }: Readonly<ValueControlProps>) {
  const [text, setText] = useState(() => toJsonText(value));
  const [emittedValue, setEmittedValue] = useState(value);
  const [isValid, setIsValid] = useState(true);

  // The value was changed from outside (e.g. reset) - show it instead of the local text
  if (value !== emittedValue) {
    setEmittedValue(value);
    setText(toJsonText(value));
    setIsValid(true);
  }

  if (!isEditMode) {
    return (
      <div className="view-value">
        {value === null || value === undefined ? (
          <em className="text-muted">No value</em>
        ) : (
          <CodeMirror
            className="json-field json-field--readonly"
            value={toJsonText(value)}
            extensions={jsonExtensions}
            basicSetup={jsonEditorSetup}
            editable={false}
          />
        )}
      </div>
    );
  }

  const handleChange = (newText: string) => {
    setText(newText);
    let parsed: unknown;
    try {
      parsed = newText.trim() === "" ? null : JSON.parse(newText);
    } catch {
      setIsValid(false);
      return;
    }
    setIsValid(true);
    setEmittedValue(parsed);
    onChange(parsed);
  };

  return (
    <>
      <CodeMirror
        className={`json-field form-control p-0${isValid ? "" : " is-invalid"}`}
        value={text}
        minHeight="6em"
        extensions={jsonExtensions}
        basicSetup={jsonEditorSetup}
        onChange={handleChange}
      />
      <Form.Control.Feedback type="invalid">
        Invalid JSON - the last valid value is kept.
      </Form.Control.Feedback>
      {(text.trim() !== "" || (value !== null && value !== undefined)) && (
        <div className="json-field-actions">
          <Button
            type="button"
            variant="link"
            size="sm"
            className="edit-icon-btn json-field-remove"
            onClick={() => handleChange("")}
            title="Set the value to null"
          >
            <FontAwesomeIcon icon={faTrashCan} className="me-1" />
            Remove value
          </Button>
        </div>
      )}
    </>
  );
}

/** The component showing a field by the kind of the field provided by the backend. */
const fieldControls: Record<FieldKind, React.ComponentType<InstanceFieldControlProps>> = {
  TEXT: textInput("text"),
  TEXTAREA: TextArea,
  TEXTS: MultipleTexts,
  NUMBER: NumberInput,
  DATE: textInput("date"),
  // datetime-local inputs do not accept seconds / time zones
  DATETIME: textInput("datetime-local", (text) => text.substring(0, 16)),
  TIME: textInput("time"),
  COLOR: textInput("color"),
  CHECKBOX: CheckBox,
  LINK: linkedInstances(true),
  LINKS: linkedInstances(false),
  NESTED: nestedInstances(false),
  SINGLE_NESTED: nestedInstances(true),
  UNSUPPORTED: UnsupportedField,
};

export default function InstanceFieldControl(props: Readonly<InstanceFieldControlProps>) {
  const Control = fieldControls[props.field.kind] ?? UnsupportedField;
  // Read only fields are never edited
  const isEditMode = props.isEditMode && !props.field.readOnly;
  return <Control {...props} isEditMode={isEditMode} />;
}
