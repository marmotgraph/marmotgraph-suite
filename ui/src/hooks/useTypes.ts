import { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { fetchTypes, TypeDefinition } from "../services/types";

/**
 * Loads the types known to the core - empty until they are available (or if loading failed). Only those with at least
 * one instance if `withInstances` is set (e.g. to filter by).
 */
export function useTypes(withInstances = false): TypeDefinition[] {
  const { getAccessToken } = useAuth();
  const [types, setTypes] = useState<TypeDefinition[]>([]);

  useEffect(() => {
    let cancelled = false;
    getAccessToken()
      .then((token) => fetchTypes(token, withInstances))
      .then((t) => !cancelled && setTypes(t))
      .catch((e: unknown) => console.error("Failed to load the types", e));
    return () => {
      cancelled = true;
    };
  }, [getAccessToken, withInstances]);

  return types;
}
