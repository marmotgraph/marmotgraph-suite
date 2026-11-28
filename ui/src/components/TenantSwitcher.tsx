import React, { useState } from "react";
import { Dropdown } from "react-bootstrap";
import { Building2, Check, ChevronsUpDown } from "lucide-react";
import { useConfig } from "../contexts/ConfigContext";
import { useAvailableTenants } from "../contexts/TenantContext";
import { imageUrl } from "../services/tenants";
import { DEFAULT_TENANT, switchTenant, TenantOption } from "../services/tenantSelection";

/** The (bright mode) logo of the tenant - the generic icon is shown if the core can't provide it. */
function TenantLogo({ name }: Readonly<{ name: string }>) {
  const { coreUrl } = useConfig();
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="tenant-switcher-logo tenant-switcher-logo--fallback" aria-hidden="true">
        <Building2 size={16} />
      </span>
    );
  }
  return (
    <span className="tenant-switcher-logo" aria-hidden="true">
      <img src={imageUrl(coreUrl, name, "logo", false)} alt="" onError={() => setFailed(true)} />
    </span>
  );
}

const label = (option: TenantOption) => option.title || option.name;

/**
 * Lets the user switch between the tenants listed to them - only shown if there is more than one. The suite is loaded
 * again within the selected tenant. Users know tenants as "portals": a branded view on a part of the graph.
 */
export default function TenantSwitcher({ isCollapsed }: Readonly<{ isCollapsed: boolean }>) {
  const { tenant } = useConfig();
  const tenants = useAvailableTenants();

  if (tenants.length < 2) {
    return null;
  }
  const current = tenants.find((t) => t.name === tenant)!;

  return (
    <Dropdown className={`tenant-switcher${isCollapsed ? " tenant-switcher--collapsed" : ""}`}>
      <Dropdown.Toggle
        as="button"
        type="button"
        className="tenant-switcher-toggle"
        aria-label={`Switch portal (current: ${label(current)})`}
        title={isCollapsed ? `Portal: ${label(current)}` : undefined}
      >
        {/* Collapsed, the icon is all there is room for */}
        {isCollapsed && <Building2 size={18} aria-hidden="true" />}
        {!isCollapsed && (
          <>
            <span className="tenant-switcher-text">
              <span className="tenant-switcher-kicker">Portal</span>
              <span className="tenant-switcher-name">{label(current)}</span>
            </span>
            <ChevronsUpDown size={16} className="tenant-switcher-chevron" aria-hidden="true" />
          </>
        )}
      </Dropdown.Toggle>
      <Dropdown.Menu className="tenant-switcher-menu">
        <Dropdown.Header className="tenant-switcher-kicker">Switch portal</Dropdown.Header>
        {tenants.map((option) => {
          const isCurrent = option.name === tenant;
          return (
            <Dropdown.Item
              key={option.name}
              as="button"
              type="button"
              className="tenant-switcher-item"
              active={isCurrent}
              aria-current={isCurrent ? "true" : undefined}
              onClick={() => !isCurrent && switchTenant(option.name)}
            >
              <TenantLogo name={option.name} />
              <span className="tenant-switcher-item-name">
                {label(option)}
                {/* The name tells tenants with the same title apart - "default" is no name users need to know */}
                {option.title && option.name !== DEFAULT_TENANT && (
                  <>
                    {" "}
                    <span className="tenant-switcher-item-id">{option.name}</span>
                  </>
                )}
              </span>
              {isCurrent && <Check size={14} className="tenant-switcher-check" aria-hidden="true" />}
            </Dropdown.Item>
          );
        })}
      </Dropdown.Menu>
    </Dropdown>
  );
}
