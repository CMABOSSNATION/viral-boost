import { useEffect, useState } from 'react';
import { Moon, Sun } from './Icons';

/** Light / dark switch. Starts from the OS preference, remembers the choice, announces its state to screen readers. */
export function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  }, [dark]);
  const flip = () => { const next = !dark; setDark(next); try { localStorage.setItem('sb-theme', next ? 'dark' : 'light'); } catch { /* storage unavailable */ } };
  return (
    <button type="button" onClick={flip} aria-pressed={dark} aria-label="Dark mode" className="grid h-10 w-10 place-items-center rounded-xl border border-ink/15 hover:bg-ink/5 dark:border-white/20 dark:hover:bg-white/10">
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
