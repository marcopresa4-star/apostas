// Look-and-feel preferences kept on <html data-*> (read by CSS) and mirrored in
// localStorage. An inline script in the root layout applies them before paint.
export type Theme = "dark" | "light";
export type NavMode = "full" | "rail";

export function setTheme(t: Theme): void {
  document.documentElement.dataset.theme = t;
  try {
    window.localStorage.setItem("apostas:theme", t);
  } catch {
    // Private mode: just not remembered.
  }
}

export function setNavMode(m: NavMode): void {
  document.documentElement.dataset.nav = m;
  try {
    window.localStorage.setItem("apostas:nav", m);
  } catch {
    // Private mode: just not remembered.
  }
}

// 7 · "English club" look: the light theme re-coloured in bottle green, cream and gold.
export function toggleClub(): void {
  const on = document.documentElement.dataset.club !== "1";
  if (on) {
    setTheme("light");
    document.documentElement.dataset.club = "1";
  } else delete document.documentElement.dataset.club;
  try {
    window.localStorage.setItem("apostas:club", on ? "1" : "0");
  } catch {
    // Private mode: just not remembered.
  }
}

export function toggleTheme(): void {
  if (document.documentElement.dataset.club === "1") toggleClub();
  setTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
}

export function toggleNavMode(): void {
  setNavMode(document.documentElement.dataset.nav === "rail" ? "full" : "rail");
}

export const PREFS_SCRIPT = `try{var d=document.documentElement,s=localStorage;var t=s.getItem('apostas:theme');d.dataset.theme=t==='dark'?'dark':'light';if(s.getItem('apostas:club')==='1'&&d.dataset.theme==='light')d.dataset.club='1';if(s.getItem('apostas:nav')==='rail')d.dataset.nav='rail';if(new URLSearchParams(location.search).get('embed')==='1')d.dataset.embed='1'}catch(e){}`;
