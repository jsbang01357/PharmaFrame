import { useI18n } from "../i18n";

export function FaqPage() {
  const { copy } = useI18n();

  return (
    <section className="stack">
      {copy.faq.items.map((item) => (
        <details className="faq-item" key={item.q}>
          <summary>{item.q}</summary>
          <p>{item.a}</p>
        </details>
      ))}

      <article className="panel panel--wide">
        <h2 className="panel__title">🛡️ {copy.faq.disclaimerTitle}</h2>
        <ol className="notice-list">
          {copy.faq.disclaimer.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      </article>
    </section>
  );
}
