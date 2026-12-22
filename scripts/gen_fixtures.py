"""Parity fixtures: legacy Streamlit engine -> worker/tests/fixtures.json

The TypeScript port is checked against the Python engine it replaces, not
against itself. Regenerate whenever legacy/streamlit/core or utils changes:

    python3 scripts/gen_fixtures.py
"""

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "legacy", "streamlit"))
os.chdir(ROOT)  # PKEngine globs drugs/*.yaml relative to the working directory.

from core.models import DoseEvent, PatientProfile  # noqa: E402
from core.pk_engine import PKEngine  # noqa: E402
from utils.utils import calculate_rmse, calculate_stats  # noqa: E402

PROFILES = [
    {},  # defaults
    {"age": 50, "weight_kg": 70.0, "height_cm": 165.0},
    {"age": 72, "weight_kg": 48.0, "height_cm": 152.0, "egfr": 35.0, "ast_u_l": 90.0, "alt_u_l": 110.0},
    {"age": 35, "weight_kg": 95.0, "height_cm": 180.0, "body_fat_pct": 38.0, "egfr": 110.0},
    {"age": 16, "weight_kg": 52.0, "height_cm": 160.0, "body_fat_pct": 28.0, "ast_u_l": 45.0, "alt_u_l": 20.0},
]

SCHEDULES = [
    [{"id": "a1", "drug_id": "levothyroxine", "type": "PO", "dose": 100.0, "interval": 1.0}],
    [{"id": "a2", "drug_id": "liothyronine", "type": "PO", "dose": 25.0, "interval": 0.5}],
    [{"id": "a3", "drug_id": "estradiol_valerate_mhrt", "type": "PO", "dose": 2.0, "interval": 1.0}],
    [{"id": "a4", "drug_id": "estradiol_patch_mhrt", "type": "Patch", "dose": 0.05, "interval": 3.5}],
    [{"id": "a5", "drug_id": "leuprorelin_gnrh", "type": "SC", "dose": 3.75, "interval": 28.0}],
    [{"id": "a6", "drug_id": "morphine_po", "type": "PO", "dose": 10.0, "interval": 0.25}],
    [{"id": "a7", "drug_id": "aspirin", "type": "PO", "dose": 100.0, "interval": 1.0}],
    [
        {"id": "b1", "drug_id": "ibuprofen", "type": "PO", "dose": 400.0, "interval": 0.33},
        {"id": "b2", "drug_id": "naproxen", "type": "PO", "dose": 500.0, "interval": 0.5},
    ],
    [
        {"id": "c1", "drug_id": "estradiol_valerate_mhrt", "type": "PO", "dose": 2.0, "interval": 1.0},
        {"id": "c2", "drug_id": "progesterone_micronized", "type": "PO", "dose": 100.0, "interval": 1.0},
    ],
    [{"id": "d1", "drug_id": "atorvastatin", "type": "PO", "dose": 20.0, "interval": 1.0}],
    [{"id": "e1", "drug_id": "e2_valerate_induction", "type": "PO", "dose": 0.5, "interval": 1.0}],
    [{"id": "f1", "drug_id": "oxycodone_po", "type": "PO", "dose": 5.0, "interval": 0.33}],
]

# (days, resolution, overrides, cessation)
RUNS = [
    (30, 24, {}, None),
    (60, 24, {"__first__": {"type": "missed", "delay_h": 0.0}}, None),
    (90, 12, {"__third__": {"type": "delayed", "delay_h": 18.0}}, None),
    (45, 24, {}, {"stop_day": 10, "resume_day": 17}),
    (14, 48, {}, None),
]


def expand_schedule(schedule, days, overrides, cessation):
    """Mirror of ui/simulation_tab.run_simulation_cached + ui/procedure_tab."""
    events = []
    max_time_h = days * 24.0
    for item in schedule:
        current_time_h = 0.0
        dose_number = 1
        while current_time_h <= max_time_h:
            e_type = "scheduled"
            e_delay = 0.0
            if cessation:
                stop_h = cessation["stop_day"] * 24.0
                resume_h = cessation["resume_day"] * 24.0
                if stop_h <= current_time_h < resume_h:
                    e_type = "missed"
            key = f"{item['id']}_{dose_number}"
            if key in overrides:
                e_type = overrides[key]["type"]
                e_delay = overrides[key].get("delay_h", 0.0)
            events.append(
                DoseEvent(
                    drug_id=item["drug_id"],
                    dose=item["dose"],
                    time_h=current_time_h,
                    route=item["type"],
                    event_type=e_type,
                    delay_h=e_delay,
                )
            )
            current_time_h += item["interval"] * 24.0
            dose_number += 1
    return events


def resolve_overrides(schedule, template):
    """Turn the run's placeholder keys into real `<item id>_<dose number>` keys."""
    resolved = {}
    for placeholder, value in template.items():
        dose_number = {"__first__": 1, "__third__": 3}[placeholder]
        for item in schedule:
            resolved[f"{item['id']}_{dose_number}"] = value
    return resolved


def main():
    pk_cases = []
    for profile in PROFILES:
        engine = PKEngine(PatientProfile(**profile))
        for schedule in SCHEDULES:
            for days, resolution, override_template, cessation in RUNS:
                overrides = resolve_overrides(schedule, override_template)
                events = expand_schedule(schedule, days, overrides, cessation)
                t, c = engine.simulate(events, days=days, resolution=resolution)
                conc = c.tolist()
                t_days = t.tolist()
                step = max(1, len(conc) // 40)
                pk_cases.append(
                    {
                        "profile": profile,
                        "schedule": schedule,
                        "days": days,
                        "resolution": resolution,
                        "overrides": overrides,
                        "cessation": cessation,
                        "n_points": len(conc),
                        "n_events": len(events),
                        "event_times": [e.time_h for e in events][:12],
                        "event_types": [e.event_type for e in events][:12],
                        # Sampled so the fixture stays small while still pinning the curve.
                        "samples": [conc[i] for i in range(0, len(conc), step)],
                        "stats": calculate_stats(c, t),
                        "rmse": calculate_rmse(
                            t, c, [(days * 0.25, 1.0), (days * 0.75, 2.0)]
                        ),
                    }
                )

    ka_cases = []
    engine = PKEngine(PatientProfile())
    for t_peak in [0.0, 0.25, 1.0, 2.5, 6.0, 12.0, 36.0, 96.0]:
        for ke in [0.0001, 0.004, 0.0289, 0.0495, 0.3466, 2.31]:
            ka_cases.append({"t_peak": t_peak, "ke": ke, "ka": engine._solve_ka_newton(t_peak, ke)})

    param_cases = []
    for profile in PROFILES:
        engine = PKEngine(PatientProfile(**profile))
        for drug_id, drug in sorted(engine.drug_db.items()):
            for route in drug.routes:
                ka, ke, vd = engine._get_adjusted_ka_ke_vd(drug, route)
                param_cases.append(
                    {"profile": profile, "drug_id": drug_id, "route": route, "ka": ka, "ke": ke, "vd_const": vd}
                )

    out_path = os.path.join(ROOT, "worker", "tests", "fixtures.json")
    with open(out_path, "w", encoding="utf-8") as handle:
        json.dump(
            {"pk": pk_cases, "ka": ka_cases, "params": param_cases},
            handle,
            ensure_ascii=False,
        )
    print(f"pk={len(pk_cases)} ka={len(ka_cases)} params={len(param_cases)} -> {out_path}")


if __name__ == "__main__":
    main()
