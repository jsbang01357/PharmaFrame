import type { PropsWithChildren } from "react";

import { Header } from "./Header";
import { Sidebar } from "./Sidebar";
import { useI18n } from "../../i18n";

export function AppShell({ children }: PropsWithChildren) {
  const { copy } = useI18n();

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="app-shell__content">
        <Header />
        <main className="page-container">
          {children}
          <p className="muted section-gap">{copy.layout.footer}</p>
        </main>
      </div>
    </div>
  );
}
