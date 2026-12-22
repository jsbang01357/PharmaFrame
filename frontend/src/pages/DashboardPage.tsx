import { Link } from "react-router-dom";

import { useI18n } from "../i18n";
import { useProjectStore } from "../store/projectStore";

export function DashboardPage() {
  const { copy } = useI18n();
  const agreed = useProjectStore((state) => state.disclaimerAgreed);
  const agree = useProjectStore((state) => state.agreeDisclaimer);
  const schedule = useProjectStore((state) => state.scheduleA);

  if (!agreed) {
    return (
      <section className="panel panel--wide stack">
        <h2>⚠️ {copy.landing.disclaimerTitle}</h2>
        <p className="lead-text">{copy.layout.headerHint}</p>
        <ol className="notice-list">
          {copy.landing.disclaimerItems.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
        <button type="button" className="button" onClick={agree}>
          {copy.landing.agree}
        </button>
      </section>
    );
  }

  return (
    <section className="stack">
      <div className="panel panel--wide">
        <h2>👋 {copy.landing.welcome}</h2>
        <ol className="notice-list">
          {copy.landing.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        {schedule.length > 0 ? (
          <div className="callout">
            <p>{copy.landing.ready}</p>
            <Link className="button button--inline" to="/simulator">
              {copy.landing.goSimulator}
            </Link>
          </div>
        ) : null}
      </div>

      <p className="callout">🔒 {copy.landing.privacy}</p>
    </section>
  );
}
