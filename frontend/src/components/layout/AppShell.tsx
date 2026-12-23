import type { PropsWithChildren } from "react";

import { Header } from "./Header";
import { Sidebar } from "./Sidebar";
import { useI18n } from "../../i18n";

export function AppShell({ children }: PropsWithChildren) {
  const { copy } = useI18n();

  return (
    <div className="app-shell">
      <a className="j-skip" href="#main">
        본문으로 건너뛰기 / Skip to content
      </a>
      <Sidebar />
      <div className="app-shell__content">
        <Header />
        <main className="page-container" id="main" tabIndex={-1}>
          {children}
          <p className="muted section-gap">{copy.layout.footer}</p>
        </main>
      </div>
    </div>
  );
}
