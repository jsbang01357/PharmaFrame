import { NavLink, useLocation } from "react-router-dom";

import { useI18n } from "../../i18n";

export function Header() {
  const location = useLocation();
  const { copy } = useI18n();
  const title = copy.layout.titles[location.pathname] ?? copy.layout.brand;

  return (
    <header className="header">
      <div className="header__main">
        <div>
          <p className="eyebrow">{copy.layout.brandNote}</p>
          <h1>{title}</h1>
        </div>
        <p className="header__hint">{copy.layout.headerHint}</p>
      </div>
      <nav className="top-nav" aria-label="Primary">
        {copy.layout.nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            className={({ isActive }) => `top-nav__link${isActive ? " top-nav__link--active" : ""}`}
          >
            <span className="top-nav__icon" aria-hidden="true">
              {item.icon}
            </span>
            {item.label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
