import { useEffect, useState } from 'react';

const KEY = 'uxray:theme';
const systemQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

/** The saved choice, or null when the system setting should be followed. */
function storedTheme() {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

export function currentTheme() {
  return storedTheme() ?? (systemQuery().matches ? 'dark' : 'light');
}

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
}

export function saveTheme(theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Storage disabled: the choice lasts for this page only.
  }
  applyTheme(theme);
}

/** Follows system changes until the user picks a theme. Returns an unsubscribe function. */
export function followSystemTheme(onChange) {
  const query = systemQuery();
  const listener = () => {
    if (!storedTheme()) {
      applyTheme(currentTheme());
      onChange(currentTheme());
    }
  };
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

/** [theme, toggle]: starts from the saved choice or the system setting; toggling saves the choice. */
export function useTheme() {
  const [theme, setTheme] = useState(currentTheme);
  useEffect(() => followSystemTheme(setTheme), []);
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    saveTheme(next);
    setTheme(next);
  };
  return [theme, toggle];
}
