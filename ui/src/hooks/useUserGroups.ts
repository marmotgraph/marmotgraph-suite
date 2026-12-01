import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { fetchUserGroups, UserGroup } from "../services/userGroups";

/**
 * Loads the user groups (sorted by name) - undefined until they are available. Reading them is allowed with the rights
 * to manage anything they are assigned to (permissions, tools, tenants) as well.
 */
export function useUserGroups() {
  const { getAccessToken } = useAuth();
  const [userGroups, setUserGroups] = useState<UserGroup[]>();
  const [error, setError] = useState<string>();

  const reload = useCallback(() => {
    getAccessToken()
      .then(fetchUserGroups)
      .then(setUserGroups)
      .catch((e: Error) => setError(e.message));
  }, [getAccessToken]);

  useEffect(reload, [reload]);

  return { userGroups, error, setError, reload };
}
