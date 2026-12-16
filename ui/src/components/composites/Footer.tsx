import React, { useEffect, useState } from "react";
import PoweredBy from "../../views/PoweredBy";
import { fetchTenantCopyright } from "../../services/tenants";
import { DEFAULT_TENANT, selectedTenant } from "../../services/tenantSelection";
import { useOptionalConfig } from "../../contexts/ConfigContext";

export default function Footer() {
  // The commit of the deployed suite - unknown as long as the configuration isn't loaded (e.g. on the outage page)
  const commit = useOptionalConfig()?.commit;
  // The copyright notice of the tenant the user works within - the footer is also shown before the configuration is
  // loaded (e.g. on the outage page), the tenant is therefore taken from the selection as for the stylesheet
  const [copyright, setCopyright] = useState<string>();
  useEffect(() => {
    let active = true;
    void fetchTenantCopyright(selectedTenant() ?? DEFAULT_TENANT).then((notice) => active && setCopyright(notice));
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="footer-mg px-4 py-2">
      {copyright && <span className="powered-by tenant-copyright">©{new Date().getFullYear()} {copyright}</span>}
      <PoweredBy commit={commit} />
    </div>
  );
}
