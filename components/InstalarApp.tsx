"use client";
import { useEffect, useState } from "react";
import { Download, Share, SquarePlus } from "lucide-react";
import { Modal } from "./ui";

interface PromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

/** Regista o service worker e mostra "Instalar" (Android/PC) ou as instruções (iPhone). Some quando já está instalada. */
export default function InstalarApp({ className = "btn sm" }: { className?: string }) {
  const [evt, setEvt] = useState<PromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [instalada, setInstalada] = useState(true);
  const [ajuda, setAjuda] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    setInstalada(standalone);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone);
    const antes = (e: Event) => { e.preventDefault(); setEvt(e as PromptEvent); };
    const feito = () => { setInstalada(true); setEvt(null); };
    window.addEventListener("beforeinstallprompt", antes);
    window.addEventListener("appinstalled", feito);
    return () => { window.removeEventListener("beforeinstallprompt", antes); window.removeEventListener("appinstalled", feito); };
  }, []);

  if (instalada || (!evt && !ios)) return null;
  return (
    <>
      <button className={className + " inst"} aria-label="Instalar app" onClick={async () => { if (evt) { await evt.prompt(); await evt.userChoice; setEvt(null); } else setAjuda(true); }}>
        <Download size={15} strokeWidth={1.9} /><span className="lbl-i">Instalar</span>
      </button>
      {ajuda && (
        <Modal titulo="Instalar no iPhone" onClose={() => setAjuda(false)}>
          <ol className="passos">
            <li><span>1</span><div>Abra esta página no <b>Safari</b> (no Chrome do iPhone não é possível). Toque em <b>Partilhar</b> <Share size={15} strokeWidth={1.9} style={{ verticalAlign: "-2px" }} /> na barra do Safari.</div></li>
            <li><span>2</span><div>Escolha <b>Adicionar ao ecrã principal</b> <SquarePlus size={15} strokeWidth={1.9} style={{ verticalAlign: "-2px" }} />.</div></li>
            <li><span>3</span><div>Toque em <b>Adicionar</b>. A app fica no seu ecrã, como qualquer outra.</div></li>
          </ol>
        </Modal>
      )}
    </>
  );
}
