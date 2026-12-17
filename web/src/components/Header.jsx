import ThemeToggle from './ThemeToggle.jsx';
import { useTheme } from '../theme.js';

const NAV_ITEMS = [
  ['criteria', 'Puanlama'],
  ['history', 'Geçmiş'],
];

export default function Header({ view, onHome, onNavigate }) {
  const [theme, toggleTheme] = useTheme();
  return (
    <header className="site-header">
      <div className="container header-content">
        <a
          href="/"
          className="brand"
          onClick={(event) => {
            event.preventDefault();
            onHome();
          }}
        >
          <img
            src={theme === 'dark' ? '/uxray-logo-dark.svg' : '/uxray-logo.svg'}
            alt=""
            className="brand-logo"
            width="64"
            height="40"
          />
          <span className="brand-text">UXray</span>
        </a>
        <nav aria-label="Ana menü" className="site-nav">
          {NAV_ITEMS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={view === id ? 'nav-link is-active' : 'nav-link'}
              aria-current={view === id ? 'page' : undefined}
              onClick={() => onNavigate(id)}
            >
              {label}
            </button>
          ))}
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
        </nav>
      </div>
    </header>
  );
}
