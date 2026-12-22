import { useEffect, useState } from "react";

import { getDrugs, getModules } from "../api/client";
import type { DrugPK, LocalizedLabel, ModuleInfo } from "../types/api";

type Reference = {
  modules: ModuleInfo[];
  routeLabels: Record<string, LocalizedLabel>;
  error: string | null;
  loading: boolean;
};

/** Module list and route labels; both are static per deployment. */
export function useModules(): Reference {
  const [modules, setModules] = useState<ModuleInfo[]>([]);
  const [routeLabels, setRouteLabels] = useState<Record<string, LocalizedLabel>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getModules()
      .then((payload) => {
        if (cancelled) {
          return;
        }
        setModules(payload.modules);
        setRouteLabels(payload.route_labels);
        setError(null);
      })
      .catch((cause: Error) => {
        if (!cancelled) {
          setError(cause.message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { modules, routeLabels, error, loading };
}

/** Drugs in one clinical module. */
export function useDrugs(module: string | null) {
  const [drugs, setDrugs] = useState<DrugPK[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getDrugs(module)
      .then((payload) => {
        if (!cancelled) {
          setDrugs(payload);
          setError(null);
        }
      })
      .catch((cause: Error) => {
        if (!cancelled) {
          setError(cause.message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [module]);

  return { drugs, error, loading };
}

/** Every drug, for lookups that span modules (safety, report, loaded files). */
export function useAllDrugs() {
  return useDrugs(null);
}
