import type {
  DrugPK,
  MissedDoseResponse,
  ModulesResponse,
  SimulationRequest,
  SimulationResponse,
} from "../types/api";

const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
const BASE_URL = configuredBaseUrl ? configuredBaseUrl.replace(/\/$/, "") : "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });

  if (!response.ok) {
    let detail = `Request failed with ${response.status}`;
    try {
      const body = (await response.json()) as { detail?: string };
      if (body?.detail) {
        detail = body.detail;
      }
    } catch {
      // Keep the status-based message.
    }
    throw new Error(detail);
  }

  return (await response.json()) as T;
}

export function getHealth() {
  return request<{ status: string; app: string; version: string }>("/api/health");
}

export function getModules() {
  return request<ModulesResponse>("/api/modules");
}

export async function getDrugs(module?: string | null): Promise<DrugPK[]> {
  const query = module ? `?module=${encodeURIComponent(module)}` : "";
  const payload = await request<{ drugs: DrugPK[] }>(`/api/drugs${query}`);
  return payload.drugs;
}

export function simulate(payload: SimulationRequest) {
  return request<SimulationResponse>("/api/simulate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function missedDoseAdvice(lastDoseIso: string, intervalDays: number) {
  return request<MissedDoseResponse>("/api/missed-dose", {
    method: "POST",
    body: JSON.stringify({ last_dose: lastDoseIso, interval_days: intervalDays }),
  });
}
