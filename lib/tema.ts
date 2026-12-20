export type Tema = "claro" | "escuro" | "auto";

export function lerTema(): Tema {
  try { const t = localStorage.getItem("tema"); return t === "dark" ? "escuro" : t === "light" ? "claro" : "auto"; } catch { return "auto"; }
}

/** "auto" segue o tema do telemóvel; as outras duas forçam claro/escuro. */
export function aplicarTema(t: Tema) {
  const el = document.documentElement;
  try {
    if (t === "auto") { localStorage.removeItem("tema"); delete el.dataset.theme; }
    else { localStorage.setItem("tema", t === "escuro" ? "dark" : "light"); el.dataset.theme = t === "escuro" ? "dark" : "light"; }
  } catch {}
}
