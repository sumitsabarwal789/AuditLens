// Light or dark: the computer's own setting, until the visitor chooses one.
import { useEffect, useState } from "react";

export type Theme = "light" | "dark";

const STORAGE_KEY = "auditlens-theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

export function useTheme(): [Theme, () => void] {
  const [chosen, setChosen] = useState(readChoice);
  const [isSystemDark, setIsSystemDark] = useState(() => window.matchMedia(DARK_QUERY).matches);
  const theme = chosen ?? (isSystemDark ? "dark" : "light");

  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY);
    const update = () => setIsSystemDark(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  // style.css picks its colours by this attribute.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    setChosen(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The browser does not allow storage. The choice then lasts until the page is closed.
    }
  }
  return [theme, toggle];
}

function readChoice(): Theme | undefined {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : undefined;
  } catch {
    return undefined;
  }
}
