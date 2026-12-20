"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth, useRealtime, useToast } from "@/lib/hooks";
import type { Barbeiro, Promocao, Servico } from "@/lib/types";
import { Ban, BarChart3, CalendarDays, Plus, Scissors, Settings, Tag, Users, UserRound, Wallet } from "lucide-react";
import { NavItem, PanelShell, Spinner, Toast } from "@/components/ui";
import AgendaDia from "@/components/AgendaDia";
import Financas from "@/components/dono/Financas";
import Servicos from "@/components/dono/Servicos";
import Equipa from "@/components/dono/Equipa";
import Clientes from "@/components/dono/Clientes";
import Promocoes from "@/components/dono/Promocoes";
import Relatorios from "@/components/dono/Relatorios";
import Definicoes from "@/components/dono/Definicoes";

const TABS = [
  { k: "agenda", label: "Agenda", icone: CalendarDays, grupo: "Operação" },
  { k: "fin", label: "Finanças", icone: Wallet, grupo: "Operação" },
  { k: "rel", label: "Relatórios", icone: BarChart3, grupo: "Operação" },
  { k: "serv", label: "Serviços", icone: Scissors, grupo: "Gestão" },
  { k: "equipa", label: "Equipa", icone: Users, grupo: "Gestão" },
  { k: "cli", label: "Clientes", icone: UserRound, grupo: "Gestão" },
  { k: "promo", label: "Promoções", icone: Tag, grupo: "Gestão" },
  { k: "cfg", label: "Definições", icone: Settings, grupo: "Sistema" },
] as const satisfies readonly NavItem<string>[];
type Tab = (typeof TABS)[number]["k"];

export default function PainelDono() {
  const { loading, sair } = useAuth("owner");
  const [tab, setTab] = useState<Tab>("agenda");
  const [barbeiros, setBarbeiros] = useState<Barbeiro[]>([]);
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [promos, setPromos] = useState<Promocao[]>([]);
  const [pendentes, setPendentes] = useState(0);
  const { toast, show } = useToast();

  const carregar = useCallback(async () => {
    const [b, s, p] = await Promise.all([
      supabase.from("barbeiros").select("*").order("nome"),
      supabase.from("servicos").select("*").order("ordem").order("nome"),
      supabase.from("promocoes").select("*").order("criado_em", { ascending: false }),
    ]);
    if (b.data) setBarbeiros(b.data as Barbeiro[]);
    const pc = await supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "pendente");
    setPendentes(pc.count ?? 0);
    if (s.data) setServicos(s.data as Servico[]);
    if (p.data) setPromos(p.data as Promocao[]);
  }, []);
  useEffect(() => { if (!loading) carregar(); }, [loading, carregar]);
  useRealtime(["barbeiros", "servicos", "promocoes", "profiles"], carregar, 60000);

  if (loading) return <Spinner />;

  return (
    <>
      <PanelShell itens={TABS.map((t) => (t.k === "equipa" ? { ...t, badge: pendentes } : t))} atual={tab} onChange={setTab} titulo="Painel do Dono" onSair={sair} show={show}
        acoes={tab === "agenda" ? (
          <>
            <button className="btn sm danger-o" onClick={() => window.dispatchEvent(new Event("agenda:bloqueio"))}><Ban size={15} strokeWidth={1.9} /><span className="hide-xs">Bloquear</span></button>
            <button className="btn sm primary" onClick={() => window.dispatchEvent(new Event("agenda:encaixe"))}><Plus size={15} strokeWidth={2.2} /><span>Encaixe</span></button>
          </>
        ) : null}>
        {tab === "agenda" && <AgendaDia barbeiros={barbeiros} servicos={servicos} dono show={show} />}
        {tab === "fin" && <Financas barbeiros={barbeiros} show={show} />}
        {tab === "serv" && <Servicos servicos={servicos} recarregar={carregar} show={show} />}
        {tab === "equipa" && <Equipa barbeiros={barbeiros} recarregar={carregar} show={show} />}
        {tab === "cli" && <Clientes show={show} />}
        {tab === "promo" && <Promocoes promos={promos} servicos={servicos} recarregar={carregar} show={show} />}
        {tab === "rel" && <Relatorios barbeiros={barbeiros} />}
        {tab === "cfg" && <Definicoes show={show} />}
      </PanelShell>
      <Toast toast={toast} />
    </>
  );
}
