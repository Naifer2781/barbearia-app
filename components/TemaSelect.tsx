"use client";
import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { aplicarTema, lerTema, Tema } from "@/lib/tema";

/** Claro / Escuro / Automático (segue o telemóvel). */
export default function TemaSelect({ compacto = false }: { compacto?: boolean }) {
  const [t, setT] = useState<Tema>("auto");
  useEffect(() => setT(lerTema()), []);
  const op: [Tema, string, typeof Sun][] = [["claro", "Claro", Sun], ["escuro", "Escuro", Moon], ["auto", "Auto", Monitor]];
  return (
    <div className={"seg tema" + (compacto ? " compacto" : "")} role="group" aria-label="Tema">
      {op.map(([k, l, Ic]) => (
        <button key={k} className={t === k ? "on" : ""} aria-pressed={t === k} onClick={() => { aplicarTema(k); setT(k); }}>
          <Ic size={14} strokeWidth={1.9} /><span>{l}</span>
        </button>
      ))}
    </div>
  );
}
