"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRealtime } from "@/lib/hooks";
import type { Barbeiro, Despesa, Marcacao } from "@/lib/types";
import { eur, hojeISO } from "@/lib/utils";
import { Percent, Plus, Receipt, Trash2, TrendingUp, Wallet } from "lucide-react";
import { Empty, Field, Stat } from "../ui";
import { METODOS, rotuloPagamento } from "@/lib/pagamento";
import { SeletorPeriodo, usePeriodo } from "./periodo";

const CATEGORIAS = ["Renda", "Produtos", "Salários", "Água/Luz/Internet", "Marketing", "Manutenção", "Outros"];

export default function Financas({ barbeiros, show }: { barbeiros: Barbeiro[]; show: (t: string, e?: boolean) => void }) {
  const p = usePeriodo("mes");
  const [marcs, setMarcs] = useState<Marcacao[]>([]);
  const [desps, setDesps] = useState<Despesa[]>([]);
  const [desc, setDesc] = useState(""); const [valor, setValor] = useState(""); const [cat, setCat] = useState(CATEGORIAS[0]); const [dia, setDia] = useState(hojeISO());

  const carregar = useCallback(async () => {
    const [m, d] = await Promise.all([
      supabase.from("marcacoes").select("*").eq("estado", "concluido").gte("data", p.de).lte("data", p.ate),
      supabase.from("despesas").select("*").gte("data", p.de).lte("data", p.ate).order("data", { ascending: false }),
    ]);
    if (m.data) setMarcs(m.data as Marcacao[]);
    if (d.data) setDesps(d.data as Despesa[]);
  }, [p.de, p.ate]);
  useEffect(() => { carregar(); }, [carregar]);
  useRealtime(["marcacoes", "despesas"], carregar);

  const fat = marcs.reduce((s, m) => s + Number(m.preco), 0);
  const com = marcs.reduce((s, m) => s + Number(m.comissao_valor), 0);
  const dsp = desps.reduce((s, d) => s + Number(d.valor), 0);
  const lucro = fat - com - dsp;

  async function addDespesa() {
    const v = Math.round(parseFloat(valor.replace(/\s/g, "").replace(",", ".")));
    if (!desc.trim() || isNaN(v) || v < 0) return show("Preencha descrição e valor.", true);
    const { error } = await supabase.from("despesas").insert({ descricao: desc.trim(), valor: v, categoria: cat, data: dia });
    if (error) return show(error.message, true);
    setDesc(""); setValor(""); show("Despesa registada"); carregar();
  }
  async function delDespesa(id: string) {
    if (!confirm("Apagar despesa?")) return;
    const { error } = await supabase.from("despesas").delete().eq("id", id);
    if (error) return show(error.message, true);
    carregar();
  }

  return (
    <div>
      <SeletorPeriodo p={p} />
      <div className="kpis k4">
        <Stat l="Faturação" v={eur(fat)} icone={Wallet} tom="verde" />
        <Stat l="Comissões" v={eur(com)} icone={Percent} tom="ambar" />
        <Stat l="Despesas" v={eur(dsp)} icone={Receipt} />
        <Stat l="Lucro" v={eur(lucro)} icone={TrendingUp} tom={lucro >= 0 ? "verde" : "vermelho"} cor={lucro >= 0 ? "var(--ok)" : "var(--bad)"} />
      </div>

      <h3 style={{ marginBottom: 8 }}>Por forma de pagamento</h3>
      <div className="metodos-res">
        {[...METODOS.map((m) => ({ k: m.k as string | null, label: m.label, Ic: m.icone })), { k: null, label: "Não indicado", Ic: Receipt }].map(({ k, label, Ic }) => {
          const l = marcs.filter((m) => (m.pagamento ?? null) === k);
          const v = l.reduce((t, m) => t + Number(m.preco), 0);
          if (k === null && l.length === 0) return null;
          return (
            <div className="card mres" key={label}>
              <span className="si neutro"><Ic size={17} strokeWidth={1.9} /></span>
              <div className="l">{label}</div>
              <div className="v">{eur(v)}</div>
              <div className="muted">{l.length} atendimento(s){fat > 0 ? ` · ${Math.round((v / fat) * 100)}%` : ""}</div>
            </div>
          );
        })}
      </div>

      <h3 style={{ marginBottom: 8, marginTop: 20 }}>Por barbeiro</h3>
      <div className="card scroll-x" style={{ marginBottom: 20 }}>
        <table className="tbl">
          <thead><tr><th>Barbeiro</th><th>Cortes</th><th>Faturação</th><th>Comissão</th><th>Fica na casa</th></tr></thead>
          <tbody>{barbeiros.map((b) => {
            const l = marcs.filter((m) => m.barbeiro_id === b.id);
            const f = l.reduce((s, m) => s + Number(m.preco), 0), c = l.reduce((s, m) => s + Number(m.comissao_valor), 0);
            return <tr key={b.id}><td>{b.nome}</td><td>{l.length}</td><td>{eur(f)}</td><td>{eur(c)}</td><td className="amb">{eur(f - c)}</td></tr>;
          })}</tbody>
        </table>
      </div>

      <h3 style={{ marginBottom: 8 }}>Despesas</h3>
      <div className="card" style={{ marginBottom: 12 }}>
        <div className="row wrap" style={{ alignItems: "flex-end" }}>
          <Field label="Descrição"><input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
          <Field label="Valor (FCFA)"><input className="input" value={valor} onChange={(e) => setValor(e.target.value)} inputMode="numeric" /></Field>
          <Field label="Categoria"><select value={cat} onChange={(e) => setCat(e.target.value)}>{CATEGORIAS.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Data"><input className="input" type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></Field>
          <button className="btn primary" style={{ marginBottom: 12 }} onClick={addDespesa}><Plus size={15} strokeWidth={2.2} />Adicionar</button>
        </div>
      </div>
      {desps.length === 0 ? <Empty icone={Receipt} sub="Adicione uma despesa no formulário acima.">Sem despesas neste período</Empty> : (
        <div className="card scroll-x">
          <table className="tbl">
            <thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Valor</th><th /></tr></thead>
            <tbody>{desps.map((d) => (
              <tr key={d.id}><td>{d.data.split("-").reverse().join("/")}</td><td>{d.descricao}</td><td>{d.categoria}</td><td>{eur(d.valor)}</td>
                <td><button className="btn bad sm" onClick={() => delDespesa(d.id)} aria-label="Apagar despesa"><Trash2 size={14} strokeWidth={1.9} /></button></td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
