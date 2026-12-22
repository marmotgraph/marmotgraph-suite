import React, { useState } from "react";
import { Button, Dropdown, Spinner } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircle } from "@fortawesome/free-solid-svg-icons";
import { LinkedInstance } from "../modules/editor/editorMockData";
import { IncomingLinkProperty } from "../services/types";
import LinkedInstancesEditModal from "./LinkedInstancesEditModal";
import { useIncomingLinkEditing } from "./useIncomingLinkEditing";

/** The names of the types linking by the property. */
function sourceTypeNames(property: IncomingLinkProperty) {
  return property.sourceTypes.map((type) => type.name).join(", ");
}

function PropertyLabel({ property }: Readonly<{ property: IncomingLinkProperty }>) {
  return (
    <span className="manage-incoming-links-option">
      <span className="manage-incoming-links-option-label">{property.label}</span>
      <span className="manage-incoming-links-option-types">
        {property.sourceTypes.map((type) => (
          <span key={type.identifier} className="manage-incoming-links-option-type">
            <FontAwesomeIcon
              icon={faCircle}
              className="manage-incoming-links-option-dot"
              style={{ color: type.color || "var(--mg-type-fallback)" }}
              aria-hidden="true"
            />
            {type.name}
          </span>
        ))}
      </span>
    </span>
  );
}

/** What the dialog explains - a field linking to a single instance links to the instance instead of the one before. */
function helpText(property: IncomingLinkProperty, target: LinkedInstance) {
  const fieldLabels = [...new Set(property.sourceTypes.map((type) => type.fieldLabel))].join(" / ");
  const replaces = property.sourceTypes.every((type) => !type.multiple)
    ? ` Linking replaces the instance linked by their ${fieldLabels} so far.`
    : "";
  return `The selected instances link to ${target.instanceName} by their ${fieldLabels}. Move instances into the selected list (or create new ones) to link them, and out of it to unlink them. The changes are made to those instances as unsaved changes - instances you can't edit stay as they are.${replaces}`;
}

/** The dialog for the links by a property - with the instances linking by it when it was opened. */
type OpenDialog = { property: IncomingLinkProperty; linking: LinkedInstance[] };

/**
 * Manages the links to the open instance (the target) from other instances - by one of the properties the type of the
 * open instance can be linked by. The linking instances are chosen (or created) in a dialog, and get the link added or
 * removed as an unsaved change. Nothing is shown if the type can't be linked.
 */
export default function ManageIncomingLinks({
  typeIdentifier,
  target,
  parentSpace,
}: Readonly<{
  /** The identifier of the type of the open instance */
  typeIdentifier?: string;
  /** The open instance - as it is linked */
  target: LinkedInstance;
  /** The space new instances are created in by default */
  parentSpace?: string;
}>) {
  const { properties, isLocked, loadLinking, apply, pending, error, setError } = useIncomingLinkEditing(
    target,
    typeIdentifier,
  );
  const [dialog, setDialog] = useState<OpenDialog>();
  const [loading, setLoading] = useState(false);

  if (properties.length === 0) {
    return null;
  }

  const choose = (property: IncomingLinkProperty) => {
    setError(undefined);
    setLoading(true);
    loadLinking(property)
      .then((linking) => setDialog({ property, linking }))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  };

  const handleApply = (selected: LinkedInstance[]) => {
    if (!dialog) {
      return;
    }
    const before = new Set(dialog.linking.map((instance) => instance.instanceId));
    const after = new Set(selected.map((instance) => instance.instanceId));
    apply({
      property: dialog.property,
      added: selected.filter((instance) => !before.has(instance.instanceId)),
      removed: dialog.linking.filter(
        (instance) => !after.has(instance.instanceId) && !isLocked(dialog.property, instance),
      ),
    });
  };

  const busy = pending || loading;
  // Shown while the links are loaded or changed
  const icon = busy && <Spinner animation="border" size="sm" role="status" className="me-2" />;

  return (
    <div className="manage-incoming-links">
      {properties.length === 1 ? (
        <Button
          type="button"
          variant="outline-secondary"
          size="sm"
          className="manage-incoming-links-toggle"
          disabled={busy}
          onClick={() => choose(properties[0])}
          title={`Manage the incoming links by ${properties[0].label} (from ${sourceTypeNames(properties[0])})`}
        >
          {icon}
          Manage incoming links
        </Button>
      ) : (
        <Dropdown>
          <Dropdown.Toggle
            variant="outline-secondary"
            size="sm"
            className="manage-incoming-links-toggle"
            disabled={busy}
          >
            {icon}
            Manage incoming links
          </Dropdown.Toggle>
          <Dropdown.Menu className="manage-incoming-links-menu">
            <Dropdown.Header className="manage-incoming-links-menu-kicker">Links by</Dropdown.Header>
            {properties.map((property) => (
              <Dropdown.Item
                key={property.property}
                as="button"
                type="button"
                className="manage-incoming-links-menu-item"
                onClick={() => choose(property)}
                title={property.property}
              >
                <PropertyLabel property={property} />
              </Dropdown.Item>
            ))}
          </Dropdown.Menu>
        </Dropdown>
      )}
      {error && (
        <p className="manage-incoming-links-error" role="alert">
          {error}
        </p>
      )}
      {dialog && (
        <LinkedInstancesEditModal
          show
          onHide={() => setDialog(undefined)}
          fieldLabel={dialog.property.label}
          allowedTypes={dialog.property.sourceTypes.map((type) => type.identifier)}
          linkedInstances={dialog.linking}
          currentInstanceId={target.instanceId}
          parentSpace={parentSpace}
          onApply={handleApply}
          title={`Manage incoming links · ${dialog.property.label}`}
          help={helpText(dialog.property, target)}
          ordered={false}
          isLocked={(instance) => isLocked(dialog.property, instance)}
          lockedHint="You can't edit this instance"
        />
      )}
    </div>
  );
}
