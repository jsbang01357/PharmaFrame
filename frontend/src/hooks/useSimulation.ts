import { useEffect, useState } from "react";

import { simulate } from "../api/client";
import type { SimulationRequest, SimulationResponse } from "../types/api";

type State = {
  data: SimulationResponse | null;
  error: string | null;
  loading: boolean;
};

/**
 * Runs a simulation whenever the request changes. The request is serialized for
 * the dependency check so callers can build it inline without memoizing.
 */
export function useSimulation(request: SimulationRequest | null): State {
  const [state, setState] = useState<State>({ data: null, error: null, loading: Boolean(request) });
  const key = request ? JSON.stringify(request) : null;

  useEffect(() => {
    if (!key) {
      setState({ data: null, error: null, loading: false });
      return;
    }

    let cancelled = false;
    setState((previous) => ({ ...previous, loading: true }));

    simulate(JSON.parse(key) as SimulationRequest)
      .then((data) => {
        if (!cancelled) {
          setState({ data, error: null, loading: false });
        }
      })
      .catch((cause: Error) => {
        if (!cancelled) {
          setState({ data: null, error: cause.message, loading: false });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [key]);

  return state;
}
