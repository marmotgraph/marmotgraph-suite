import { canManagePermissions } from "./RoleUserGroups";
import { MANAGE_SPACE } from "../../hooks/useManagedSpaces";
import { DEFINE_USER_GROUPS } from "../../services/userGroups";
import { canRunMaintenance } from "../../services/maintenance";
import { modelerAvailable } from "../../services/modeler";

export type AdminSection = "user-groups" | "permissions" | "tenants" | "tools" | "maintenance" | "import-export";

/** If the section of the admin module is available with the given global functionalities (in the order of the navigation). */
const AVAILABLE: Record<AdminSection, (functionalities: string[]) => boolean> = {
  // First - the roles, tools and tenants are assigned to user groups
  "user-groups": (f) => f.includes(DEFINE_USER_GROUPS),
  permissions: canManagePermissions,
  tenants: (f) => f.includes("TENANT_MANAGEMENT"),
  tools: (f) => f.includes("DEFINE_TOOLS"),
  maintenance: canRunMaintenance,
  // The settings of any of the sections (or of the spaces or the model) can be exported
  "import-export": (f) =>
    canManagePermissions(f) ||
    modelerAvailable(f) ||
    [DEFINE_USER_GROUPS, "TENANT_MANAGEMENT", "DEFINE_TOOLS", MANAGE_SPACE].some((x) => f.includes(x)),
};

/** The labels of the sections - in the navigation and as their title. */
export const ADMIN_SECTION_LABELS: Record<AdminSection, string> = {
  "user-groups": "User groups",
  permissions: "Permissions",
  tenants: "Tenants",
  tools: "Tools",
  maintenance: "Maintenance",
  "import-export": "Import/export",
};

/** The sections of the admin module available with the given global functionalities - the module is hidden if empty. */
export function adminSections(functionalities: string[] | undefined): AdminSection[] {
  return (Object.keys(AVAILABLE) as AdminSection[]).filter((section) => !!functionalities && AVAILABLE[section](functionalities));
}
