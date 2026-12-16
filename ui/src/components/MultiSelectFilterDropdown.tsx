import React, { useMemo, useState } from "react";
import { Button, Dropdown, Form } from "react-bootstrap";
import "./MultiSelectFilterDropdown.css";

type SearchableDropdownProps = {
  label: string;
  options: string[];
  /** The text shown for an option - also what the search matches */
  formatOption?: (option: string) => string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  menuClassName?: string;
};

type MultiSelectFilterDropdownProps = SearchableDropdownProps & {
  selected: string[];
  onChange: (selected: string[]) => void;
};

type SingleSelectDropdownProps = SearchableDropdownProps & {
  selected: string;
  onChange: (selected: string) => void;
  /** Shown on the toggle if nothing is selected */
  placeholder?: string;
  disabled?: boolean;
  toggleClassName?: string;
};

const identity = (option: string) => option;

function useOptionSearch(options: string[], formatOption: (option: string) => string) {
  const [show, setShow] = useState(false);
  const [search, setSearch] = useState("");

  const filteredOptions = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    if (normalizedSearch === "") {
      return options;
    }

    return options.filter((option) =>
      formatOption(option).toLowerCase().includes(normalizedSearch),
    );
  }, [options, search, formatOption]);

  const handleToggle = (nextShow: boolean) => {
    setShow(nextShow);

    if (!nextShow) {
      setSearch("");
    }
  };

  return { show, search, setSearch, filteredOptions, handleToggle };
}

function DropdownSearch({
  label,
  search,
  setSearch,
  searchPlaceholder,
}: Readonly<{ label: string; search: string; setSearch: (search: string) => void; searchPlaceholder: string }>) {
  return (
    <div className="multi-select-filter-dropdown-search">
      <Form.Control
        type="search"
        size="sm"
        placeholder={searchPlaceholder}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        onClick={(event) => event.stopPropagation()}
        aria-label={`Search ${label.toLowerCase()}`}
      />
    </div>
  );
}

function DropdownEmpty({ emptyMessage, search }: Readonly<{ emptyMessage: string; search: string }>) {
  return (
    <div className="multi-select-filter-dropdown-empty text-muted">
      {emptyMessage}
      {search.trim() !== "" ? ` matching "${search.trim()}"` : ""}
    </div>
  );
}

const menuClasses = (menuClassName?: string) =>
  ["multi-select-filter-dropdown-menu", menuClassName].filter(Boolean).join(" ");

const toggleId = (label: string) => label.replace(/\s+/g, "-").toLowerCase();

export function MultiSelectFilterDropdown({
  label,
  options,
  selected,
  onChange,
  formatOption = identity,
  searchPlaceholder = "Search...",
  emptyMessage = "No options found",
  menuClassName,
}: Readonly<MultiSelectFilterDropdownProps>) {
  const { show, search, setSearch, filteredOptions, handleToggle } = useOptionSearch(options, formatOption);

  const toggleOption = (option: string) => {
    onChange(
      selected.includes(option)
        ? selected.filter((item) => item !== option)
        : [...selected, option],
    );
  };

  const buttonLabel =
    selected.length === 0 ? label : `${label} (${selected.length})`;

  return (
    <Dropdown
      show={show}
      onToggle={handleToggle}
      autoClose="outside"
      className="multi-select-filter-dropdown"
    >
      <Dropdown.Toggle
        variant="outline-secondary"
        size="sm"
        id={`multi-select-filter-${toggleId(label)}`}
      >
        {buttonLabel}
      </Dropdown.Toggle>

      <Dropdown.Menu
        className={menuClasses(menuClassName)}
        aria-label={`${label} filter options`}
      >
        <DropdownSearch label={label} search={search} setSearch={setSearch} searchPlaceholder={searchPlaceholder} />

        <div className="multi-select-filter-dropdown-options">
          {filteredOptions.length === 0 ? (
            <DropdownEmpty emptyMessage={emptyMessage} search={search} />
          ) : (
            filteredOptions.map((option) => (
              <Dropdown.Item
                as="div"
                key={option}
                className="multi-select-filter-dropdown-option"
                onClick={(event) => event.preventDefault()}
              >
                <Form.Check
                  type="checkbox"
                  id={`multi-select-${label}-${option}`}
                  label={formatOption(option)}
                  checked={selected.includes(option)}
                  onChange={() => toggleOption(option)}
                />
              </Dropdown.Item>
            ))
          )}
        </div>

        {selected.length > 0 && (
          <div className="multi-select-filter-dropdown-footer">
            <Button
              variant="link"
              size="sm"
              className="multi-select-filter-dropdown-clear p-0"
              onClick={() => onChange([])}
            >
              Clear selection
            </Button>
          </div>
        )}
      </Dropdown.Menu>
    </Dropdown>
  );
}

/** The same searchable menu as {@link MultiSelectFilterDropdown}, for picking exactly one option */
export function SingleSelectDropdown({
  label,
  options,
  selected,
  onChange,
  formatOption = identity,
  searchPlaceholder = "Search...",
  emptyMessage = "No options found",
  menuClassName,
  placeholder = label,
  disabled = false,
  toggleClassName,
}: Readonly<SingleSelectDropdownProps>) {
  const { show, search, setSearch, filteredOptions, handleToggle } = useOptionSearch(options, formatOption);

  return (
    <Dropdown
      show={show}
      onToggle={handleToggle}
      className="multi-select-filter-dropdown single-select-dropdown"
    >
      <Dropdown.Toggle
        variant="outline-secondary"
        id={`single-select-${toggleId(label)}`}
        className={["single-select-dropdown-toggle", toggleClassName].filter(Boolean).join(" ")}
        disabled={disabled}
        aria-label={label}
        title={selected ? formatOption(selected) : undefined}
      >
        <span className="single-select-dropdown-value">
          {selected ? formatOption(selected) : placeholder}
        </span>
      </Dropdown.Toggle>

      <Dropdown.Menu
        className={menuClasses(menuClassName)}
        aria-label={`${label} options`}
      >
        <DropdownSearch label={label} search={search} setSearch={setSearch} searchPlaceholder={searchPlaceholder} />

        <div className="multi-select-filter-dropdown-options">
          {filteredOptions.length === 0 ? (
            <DropdownEmpty emptyMessage={emptyMessage} search={search} />
          ) : (
            filteredOptions.map((option) => (
              <Dropdown.Item
                as="button"
                type="button"
                key={option}
                className="multi-select-filter-dropdown-option"
                active={option === selected}
                onClick={() => onChange(option)}
              >
                {formatOption(option)}
              </Dropdown.Item>
            ))
          )}
        </div>
      </Dropdown.Menu>
    </Dropdown>
  );
}
