import type { Metadata } from "next";

// A app instalada a partir daqui abre o painel da equipa (/entrar encaminha para o painel certo)
export const metadata: Metadata = {
  title: "Acesso da equipa — Barbearia",
  manifest: "/manifest-equipa.webmanifest",
  appleWebApp: { capable: true, title: "Equipa", statusBarStyle: "default" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
