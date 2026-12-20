"use client";
import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { ativarAvisos, avisosAtivos, desativarAvisos, pushSuportado } from "@/lib/push";

/** Botão da equipa para receber avisos de nova marcação neste telemóvel. */
export default function AvisosApp({ show, className = "btn sm inst" }: { show: (t: string, erro?: boolean) => void; className?: string }) {
  const [suportado, setSuportado] = useState(false);
  const [ativo, setAtivo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    setSuportado(pushSuportado());
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone);
    avisosAtivos().then(setAtivo).catch(() => {});
  }, []);

  async function alternar() {
    if (ios) return show("No iPhone, primeiro instale a app (Partilhar → Adicionar ao ecrã principal) e abra-a a partir do ícone.", true);
    setBusy(true);
    try {
      if (ativo) { await desativarAvisos(); setAtivo(false); show("Avisos desativados neste telemóvel"); }
      else { await ativarAvisos(); setAtivo(true); show("Avisos ativados: vai receber cada nova marcação"); }
    } catch (e) { show((e as Error).message, true); }
    setBusy(false);
  }

  if (!suportado && !ios) return null;
  return (
    <button className={className + (ativo ? " on-aviso" : "")} disabled={busy} onClick={alternar} aria-pressed={ativo}>
      {ativo ? <Bell size={15} strokeWidth={1.9} /> : <BellOff size={15} strokeWidth={1.9} />}
      <span className="lbl-i">{ativo ? "Avisos ativos" : "Ativar avisos"}</span>
    </button>
  );
}
