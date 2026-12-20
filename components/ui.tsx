"use client";
import { ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Ban, CalendarCheck, Menu, Scissors, X, LogOut } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import InstalarApp from "./InstalarApp";
import AvisosApp from "./AvisosApp";
import TemaSelect from "./TemaSelect";

export const ICON = { size: 16, strokeWidth: 1.9 } as const;

export function Modal({ titulo, onClose, children }: { titulo: string; onClose: () => void; children: ReactNode }) {
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  if (!montado) return null;
  // Portal para o <body>: dentro de um cabeçalho com backdrop-filter o "fixed" ficava preso ao cabeçalho
  return createPortal(
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={titulo}>
        <div className="row between" style={{ marginBottom: 16 }}>
          <h2 style={{ margin: 0 }}>{titulo}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar"><X {...ICON} size={18} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

export function Toast({ toast }: { toast: { t: string; erro?: boolean } | null }) {
  return toast ? <div className={"toast" + (toast.erro ? " erro" : "")}>{toast.t}</div> : null;
}

export const Spinner = () => <div className="spin" />;

/** Estado vazio elegante: ícone pequeno em círculo suave, título, subtítulo e ação opcional. */
export function Empty({ children, sub, icone: Icone = CalendarCheck, acao }: {
  children: ReactNode; sub?: ReactNode; icone?: LucideIcon; acao?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="ei"><Icone size={18} strokeWidth={1.8} /></span>
      <div className="et">{children}</div>
      {sub && <div className="es">{sub}</div>}
      {acao && <div className="ea">{acao}</div>}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="field"><label>{label}</label>{children}</div>;
}

export function rotuloCancelado(por?: string | null) {
  return por === "cliente" ? "Cancelado pelo cliente" : por === "barbeiro" ? "Cancelado pelo barbeiro"
    : por === "dono" ? "Cancelado pelo dono" : "Cancelado";
}

export function Estado({ e, por }: { e: string; por?: string | null }) {
  if (e === "cancelado") return <span className="cancel-tag"><Ban size={12} strokeWidth={2} /> {rotuloCancelado(por)}</span>;
  const t: Record<string, string> = { marcado: "Marcado", concluido: "Concluído", faltou: "Faltou" };
  return <span className={"badge " + e}>{t[e] ?? e}</span>;
}

export function Logo({ size = 32 }: { size?: number }) {
  return <span className="logo" style={{ width: size, height: size }}><Scissors size={Math.round(size * 0.5)} strokeWidth={2} /></span>;
}

/** Cabeçalho fixo, limpo e opaco (nunca tapa conteúdo: faz parte do fluxo e fica sticky). */
export function TopBar({ titulo, sub, children }: { titulo: string; sub?: string; children?: ReactNode }) {
  return (
    <header className="topbar"><div className="in">
      <div className="brand"><Logo /><div className="bt"><span>{titulo}</span>{sub && <small>{sub}</small>}</div></div>
      <div className="row">{children}</div>
    </div></header>
  );
}

/** KPI: número grande + ícone pequeno num quadrado suave, no canto superior direito. */
export function Stat({ l, v, icone: Icone, tom = "neutro", cor }: {
  l: string; v: ReactNode; icone: LucideIcon; tom?: "neutro" | "verde" | "ambar" | "vermelho"; cor?: string;
}) {
  return (
    <div className="stat">
      <span className={"si " + tom}><Icone size={17} strokeWidth={1.9} /></span>
      <div className="l">{l}</div>
      <div className="v" style={cor ? { color: cor } : undefined}>{v}</div>
    </div>
  );
}

export interface NavItem<K extends string> { k: K; label: string; icone: LucideIcon; grupo: string; badge?: number }

/** Layout SaaS: sidebar fixa (desktop) / drawer (telemóvel) + topbar contextual. */
export function PanelShell<K extends string>({ itens, atual, onChange, titulo, onSair, acoes, show, children }: {
  itens: readonly NavItem<K>[]; atual: K; onChange: (k: K) => void; titulo: string; onSair: () => void;
  acoes?: ReactNode; show?: (t: string, erro?: boolean) => void; children: ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  useEffect(() => { document.body.style.overflow = aberto ? "hidden" : ""; return () => { document.body.style.overflow = ""; }; }, [aberto]);
  const grupos = [...new Set(itens.map((i) => i.grupo))];
  const hoje = new Date().toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long" });
  const sec = itens.find((i) => i.k === atual);
  return (
    <div className="shell">
      {aberto && <div className="drawer-bg" onClick={() => setAberto(false)} />}
      <aside className={"sidebar" + (aberto ? " open" : "")} aria-label="Navegação">
        <div className="sb-top">
          <div className="brand"><Logo /><div className="bt"><span>{titulo}</span></div></div>
          <button className="icon-btn sb-close" onClick={() => setAberto(false)} aria-label="Fechar menu"><X size={18} strokeWidth={1.9} /></button>
        </div>
        <nav>
          {grupos.map((g) => (
            <div key={g} className="sb-group">
              <div className="sb-label">{g}</div>
              {itens.filter((i) => i.grupo === g).map(({ k, label, icone: Icone, badge }) => (
                <button key={k} className={"sb-item" + (atual === k ? " on" : "")} aria-current={atual === k ? "page" : undefined}
                  onClick={() => { onChange(k); setAberto(false); }}>
                  <Icone size={18} strokeWidth={1.8} /><span>{label}</span>{!!badge && <em className="sb-badge" title="Contas por associar">{badge}</em>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="sb-inst"><TemaSelect compacto />{show && <AvisosApp show={show} className="btn sm block inst" />}<InstalarApp className="btn sm block" /></div>
        <button className="sb-item sb-out" onClick={onSair}><LogOut size={18} strokeWidth={1.8} /><span>Sair</span></button>
      </aside>
      <div className="shell-main">
        <header className="topbar ctx"><div className="in">
          <button className="icon-btn burger" onClick={() => setAberto(true)} aria-label="Abrir menu"><Menu size={20} strokeWidth={1.9} /></button>
          <div className="ctx-t"><h1>{sec?.label}</h1><small>{hoje}</small></div>
          <div className="row ctx-a">{acoes}</div>
        </div></header>
        <div className="container">{children}</div>
      </div>
    </div>
  );
}
