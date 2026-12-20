"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, LayoutDashboard, LogOut, Palette, Star, UserRound } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { parseTel, telefoneFinal, telefoneValido, TelValue } from "@/lib/ddi";
import type { Profile } from "@/lib/types";
import { Field, Modal } from "./ui";
import TelefoneInput from "./TelefoneInput";
import TemaSelect from "./TemaSelect";
import InstalarApp from "./InstalarApp";

export type Vista = "marcar" | "minhas" | "cartao";

/** Ícone redondo com a inicial do cliente + menu da conta (marcações, fidelidade, perfil, tema, instalar, sair). */
export default function MenuConta({ ddiPadrao, perfil, onIr, onPerfil, onSair, show }: {
  ddiPadrao: string; perfil: Profile; onIr: (v: Vista) => void; onPerfil: () => void; onSair: () => void; show: (t: string, erro?: boolean) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [editar, setEditar] = useState(false);
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);

  const nome = perfil.nome || "";
  const inicial = nome.trim() ? nome.trim()[0].toUpperCase() : "";
  const ir = (v: Vista) => { setAberto(false); onIr(v); };
  const painel = perfil.role === "owner" ? "/dono" : perfil.role === "barbeiro" ? "/barbeiro" : null;

  return (
    <>
      <button className="avatar-btn" onClick={() => setAberto((a) => !a)} aria-label="Abrir menu da conta" aria-expanded={aberto}>
        {inicial || <UserRound size={18} strokeWidth={1.9} />}
      </button>
      {montado && aberto && createPortal(
        <>
          <div className="menu-bg" onClick={() => setAberto(false)} />
          <div className="menu" role="menu">
            <div className="menu-head">
              <span className="avatar">{inicial || <UserRound size={20} strokeWidth={1.9} />}</span>
              <div style={{ minWidth: 0 }}>
                <b className="nm">{nome || "A minha conta"}</b>
                <span className="muted">{perfil.telefone ? `+${perfil.telefone}` : perfil.email}</span>
              </div>
            </div>
            <button className="menu-item" role="menuitem" onClick={() => ir("minhas")}><CalendarDays size={18} strokeWidth={1.8} />As minhas marcações</button>
            <button className="menu-item" role="menuitem" onClick={() => ir("cartao")}><Star size={18} strokeWidth={1.8} />Cartão de fidelidade</button>
            <button className="menu-item" role="menuitem" onClick={() => { setAberto(false); setEditar(true); }}><UserRound size={18} strokeWidth={1.8} />O meu perfil</button>
            {painel && <a className="menu-item" role="menuitem" href={painel}><LayoutDashboard size={18} strokeWidth={1.8} />Painel da equipa</a>}
            <div className="menu-tema"><span><Palette size={18} strokeWidth={1.8} />Tema</span><TemaSelect compacto /></div>
            <InstalarApp className="menu-item" />
            <button className="menu-item sair" role="menuitem" onClick={() => { setAberto(false); onSair(); }}><LogOut size={18} strokeWidth={1.8} />Sair</button>
          </div>
        </>,
        document.body,
      )}
      {editar && <PerfilModal perfil={perfil} ddiPadrao={ddiPadrao} onClose={() => setEditar(false)} onSaved={() => { setEditar(false); onPerfil(); show("Perfil guardado"); }} show={show} />}
    </>
  );
}

function PerfilModal({ perfil, ddiPadrao, onClose, onSaved, show }: {
  perfil: Profile; ddiPadrao: string; onClose: () => void; onSaved: () => void; show: (t: string, erro?: boolean) => void;
}) {
  const [nome, setNome] = useState(perfil.nome || "");
  const [tel, setTel] = useState<TelValue>(() => parseTel(perfil.telefone, ddiPadrao));
  const [busy, setBusy] = useState(false);
  async function guardar() {
    if (nome.trim().length < 2) return show("Indique o seu nome.", true);
    if (!telefoneValido(tel)) return show("Indique o indicativo e o número de WhatsApp.", true);
    setBusy(true);
    const { error } = await supabase.rpc("atualizar_perfil", { p_nome: nome.trim(), p_telefone: telefoneFinal(tel) });
    setBusy(false);
    if (error) return show(error.message, true);
    onSaved();
  }
  return (
    <Modal titulo="O meu perfil" onClose={onClose}>
      <Field label="Email"><input className="input" value={perfil.email || ""} disabled /></Field>
      <Field label="Nome"><input className="input" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" /></Field>
      <TelefoneInput label="WhatsApp (indicativo + número)" value={tel} onChange={setTel} />
      <p className="muted" style={{ marginBottom: 12 }}>O WhatsApp é usado para os lembretes das suas marcações.</p>
      <button className="btn primary block" disabled={busy} onClick={guardar}>Guardar</button>
    </Modal>
  );
}
