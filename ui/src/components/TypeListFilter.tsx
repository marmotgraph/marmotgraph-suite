import React, { useMemo, useState } from "react";
import { useTypes } from "../hooks/useTypes";
import { typeLabel } from "../services/types";
import { typeColors } from "../modules/editor/typeColors";
import { FilterTypeLabel } from "./InstanceFilterPanel";
import "../modules/editor/EditorHome.css";
import "./TypeListFilter.css";

type EntityType = {
  name: string;
  identifier: string;
  description?: string;
  color?: string;
};

/** From this many types on, the number of matches is shown */
const MATCH_COUNT_THRESHOLD = 8;

/**
 * Lists the types known to the core (loaded when the dialog is opened) to pick the one of the new instance from - each
 * as in the type filter of the instance list: its color, its name, and its identifier.
 */
export default function TypeListFilter({
  onTypeSelect,
}: {
  /** Called with the identifier of the selected type */
  onTypeSelect: (typeIdentifier: string) => void;
}) {
  const knownTypes = useTypes();
  const types = useMemo<EntityType[]>(
    () =>
      knownTypes
        .map((type) => ({
          name: typeLabel(type),
          identifier: type.identifier,
          description: type.description,
          color: type.color || typeColors[typeLabel(type)],
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [knownTypes],
  );
  const [filter, setFilter] = useState("");
  const [selectedType, setSelectedType] = useState<EntityType | null>(null);

  // Types of different vocabularies often share a name - so they are found by their identifier as well
  const query = filter.trim().toLowerCase();
  const filteredTypes = types.filter(
    (t) =>
      t.name.toLowerCase().includes(query) ||
      t.identifier.toLowerCase().includes(query),
  );

  const handleSelectType = (type: EntityType) => {
    setSelectedType(type);
    onTypeSelect(type.identifier);
  };

  return (
    <div className="type-select">
      <input
        type="text"
        className="form-control form-control-sm type-select-search"
        placeholder="Filter types..."
        aria-label="Filter types"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {query && types.length > MATCH_COUNT_THRESHOLD && (
        <div className="instance-filter-match-count text-muted">
          {filteredTypes.length} of {types.length}
        </div>
      )}
      {/* Scrolls on its own so a long list of types doesn't push the dialog beyond the screen */}
      <div className="type-select-options">
        {filteredTypes.length > 0 ? (
          filteredTypes.map((type) => {
            const selected = selectedType?.identifier === type.identifier;
            return (
              <button
                type="button"
                key={type.identifier}
                className={`type-select-option${selected ? " type-select-option--selected" : ""}`}
                title={type.description}
                aria-pressed={selected}
                onClick={() => handleSelectType(type)}
              >
                <FilterTypeLabel url={type.identifier} name={type.name} color={type.color} />
              </button>
            );
          })
        ) : (
          <div className="type-select-empty text-muted">
            {types.length === 0
              ? "No types available"
              : `No types found matching "${filter}"`}
          </div>
        )}
      </div>
      {selectedType && (
        <div className="type-select-selected">
          <span className="type-select-selected-kicker">Selected</span>
          <FilterTypeLabel
            url={selectedType.identifier}
            name={selectedType.name}
            color={selectedType.color}
          />
        </div>
      )}
    </div>
  );
}
