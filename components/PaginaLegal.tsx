import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

/** Moldura simples para as páginas legais (política de privacidade e termos). */
export default function PaginaLegal({ titulo, atualizado, children }: { titulo: string; atualizado: string; children: ReactNode }) {
  return (
    <main className="container narrow legal">
      <Link href="/" className="back"><ArrowLeft size={15} strokeWidth={1.9} />Voltar à barbearia</Link>
      <h1 style={{ marginTop: 18 }}>{titulo}</h1>
      <p className="muted" style={{ marginBottom: 18 }}>Última atualização: {atualizado}</p>
      {children}
    </main>
  );
}
