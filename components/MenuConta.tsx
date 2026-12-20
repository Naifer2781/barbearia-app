"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Palette, Star, UserRound } from "lucide-react";
import { guardarTel, lerTelGuardado, telefoneFinal, telefoneValido, telInicial, TelValue } from "@/lib/ddi";
import { Field, Modal } from "./ui";
import TelefoneInput from "./TelefoneInput";
import TemaSelect from "./TemaSelect";
import InstalarApp from "./InstalarApp";

export type Vista = "marcar" | "minhas" | "cartao";

/** Ícone redondo com a inicial do cliente + menu com as áreas secundárias (marcações, fidelidade, perfil, tema, instalar). */
export default function MenuConta({ ddiPadrao, onIr, show }: { ddiPadrao: string; onIr: (v: Vista) => void; show: (t: string, erro?: boolean) => void }) {
  const [aberto, setAberto] = useState(false);
  const [perfil, setPerfil] = useState(false);
  const [nome, setNome] = useState("");
  const [tel, setTel] = useState<TelValue | null>(null);
  const [montado, setMontado] = useState(false);

  const ler = () => {
    try { setNome(localStorage.getItem("b_nome") || ""); } catch {}
    setTel(lerTelGuardado(ddiPadrao));
  };
  useEffect(() => { setMontado(true); ler(); /* eslint-disable-next-line */ }, [ddiPadrao]);
  useEffect(() => { if (aberto) ler(); /* eslint-disable-next-line */ }, [aberto]);

  const inicial = nome.trim() ? nome.trim()[0].toUpperCase() : "";
  const telTxt = tel && tel.numero ? `+${tel.ddi === "outro" ? tel.outro : tel.ddi} ${tel.numero}` : "";
  const ir = (v: Vista) => { setAberto(false); onIr(v); };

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
                <b className="nm">{nome || "Visitante"}</b>
                <span className="muted">{telTxt || "Sem telemóvel guardado"}</span>
              </div>
            </div>
            <button className="menu-item" role="menuitem" onClick={() => ir("minhas")}><CalendarDays size={18} strokeWidth={1.8} />As minhas marcações</button>
            <button className="menu-item" role="menuitem" onClick={() => ir("cartao")}><Star size={18} strokeWidth={1.8} />Cartão de fidelidade</button>
            <button className="menu-item" role="menuitem" onClick={() => { setAberto(false); setPerfil(true); }}><UserRound size={18} strokeWidth={1.8} />O meu perfil</button>
            <div className="menu-tema"><span><Palette size={18} strokeWidth={1.8} />Tema</span><TemaSelect compacto /></div>
            <InstalarApp className="menu-item" />
          </div>
        </>,
        document.body,
      )}
      {perfil && <PerfilModal ddiPadrao={ddiPadrao} onClose={() => setPerfil(false)} onSaved={() => { setPerfil(false); ler(); show("Perfil guardado"); }} show={show} />}
    </>
  );
}

function PerfilModal({ ddiPadrao, onClose, onSaved, show }: { ddiPadrao: string; onClose: () => void; onSaved: () => void; show: (t: string, erro?: boolean) => void }) {
  const [nome, setNome] = useState("");
  const [tel, setTel] = useState<TelValue>(() => telInicial(ddiPadrao));
  useEffect(() => {
    try { setNome(localStorage.getItem("b_nome") || ""); } catch {}
    setTel(lerTelGuardado(ddiPadrao) ?? telInicial(ddiPadrao));
  }, [ddiPadrao]);
  function guardar() {
    if (nome.trim().length < 2) return show("Indique o seu nome.", true);
    if (!telefoneValido(tel)) return show("Indique o indicativo e o número de WhatsApp.", true);
    try { localStorage.setItem("b_nome", nome.trim()); } catch {}
    guardarTel(tel);
    void telefoneFinal;
    onSaved();
  }
  return (
    <Modal titulo="O meu perfil" onClose={onClose}>
      <Field label="Nome"><input className="input" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" /></Field>
      <TelefoneInput label="WhatsApp (indicativo + número)" value={tel} onChange={setTel} />
      <p className="muted" style={{ marginBottom: 12 }}>Estes dados ficam guardados neste telemóvel e são usados para preencher as suas marcações.</p>
      <button className="btn primary block" onClick={guardar}>Guardar</button>
    </Modal>
  );
}
