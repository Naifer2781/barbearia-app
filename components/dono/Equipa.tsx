"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRealtime } from "@/lib/hooks";
import type { Barbeiro, Profile } from "@/lib/types";
import { DIAS, hhmm, normTel, waLink } from "@/lib/utils";
import { Check, Copy, KeyRound, MessageCircle, Phone, Plus, UserCheck, Users } from "lucide-react";
import { Empty, Field, Modal } from "../ui";

export default function Equipa({ barbeiros, recarregar, show }: { barbeiros: Barbeiro[]; recarregar: () => void; show: (t: string, e?: boolean) => void }) {
  const [ed, setEd] = useState<Partial<Barbeiro> | null>(null);
  const [perfis, setPerfis] = useState<Profile[]>([]);
  const [convites, setConvites] = useState<Record<string, string>>({});   // barbeiro_id -> código
  const [loja, setLoja] = useState("a barbearia");

  const carregarPerfis = useCallback(async () => {
    const { data } = await supabase.from("profiles").select("*").order("criado_em");
    if (data) setPerfis(data as Profile[]);
  }, []);
  const carregarConvites = useCallback(async () => {
    const { data } = await supabase.from("convites").select("codigo, barbeiro_id");
    if (data) setConvites(Object.fromEntries(data.map((c: { codigo: string; barbeiro_id: string }) => [c.barbeiro_id, c.codigo])));
  }, []);
  useEffect(() => {
    carregarPerfis(); carregarConvites();
    supabase.from("configuracoes").select("valor").eq("chave", "nome_barbearia").maybeSingle().then(({ data }) => data?.valor && setLoja(data.valor));
  }, [carregarPerfis, carregarConvites]);
  useRealtime(["profiles"], () => { carregarPerfis(); carregarConvites(); });

  const linkConvite = (codigo: string) => `${window.location.origin}/entrar?convite=${codigo}`;
  async function convidar(b: Barbeiro) {
    const { data, error } = await supabase.rpc("gerar_convite", { p_barbeiro: b.id });
    if (error) return show(error.message, true);
    setConvites((c) => ({ ...c, [b.id]: data as string }));
    show("Convite gerado");
  }
  async function copiar(codigo: string) {
    try { await navigator.clipboard.writeText(linkConvite(codigo)); show("Link copiado"); } catch { show(linkConvite(codigo)); }
  }
  const msgConvite = (b: Barbeiro, codigo: string) =>
    `Olá ${b.nome.split(" ")[0]}! Foste convidado(a) para a equipa de ${loja}. Cria a tua conta aqui: ${linkConvite(codigo)} (código de convite: ${codigo})`;

  async function guardar() {
    if (!ed) return;
    const com = Number(ed.comissao_pct);
    if (!ed.nome?.trim() || isNaN(com) || com < 0 || com > 100) return show("Nome e comissão (0–100) são obrigatórios.", true);
    const row = {
      nome: ed.nome.trim(), foto_url: ed.foto_url || null, comissao_pct: com,
      hora_abertura: ed.hora_abertura ?? "09:00", hora_fecho: ed.hora_fecho ?? "19:00",
      dias_trabalho: ed.dias_trabalho ?? [1, 2, 3, 4, 5, 6], ativo: ed.ativo ?? true,
    };
    const { error } = ed.id ? await supabase.from("barbeiros").update(row).eq("id", ed.id) : await supabase.from("barbeiros").insert(row);
    if (error) return show(error.message, true);
    setEd(null); show("Barbeiro guardado"); recarregar();
  }

  async function associar(profileId: string, barbeiroId: string) {
    const upd = barbeiroId ? { role: "barbeiro", barbeiro_id: barbeiroId } : { role: "pendente", barbeiro_id: null };
    const { error } = await supabase.from("profiles").update(upd).eq("id", profileId);
    if (error) return show(error.message, true);
    show(barbeiroId ? "Conta associada" : "Acesso removido"); carregarPerfis();
  }

  const contas = perfis.filter((p) => p.role !== "owner");

  return (
    <div>
      <div className="row between" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Equipa e comissões</h2>
        <button className="btn primary" onClick={() => setEd({ nome: "", comissao_pct: 40, hora_abertura: "09:00", hora_fecho: "19:00", dias_trabalho: [1, 2, 3, 4, 5, 6], ativo: true })}><Plus size={15} strokeWidth={2.2} />Novo barbeiro</button>
      </div>
      <div className="grid g2">
        {barbeiros.map((b) => {
          const conta = perfis.find((p) => p.barbeiro_id === b.id);
          return (
            <div className="card" key={b.id} style={{ opacity: b.ativo ? 1 : 0.55 }}>
              <div className="row between"><b>{b.nome}</b><span className="badge marcado">{Number(b.comissao_pct)}% comissão</span></div>
              <div className="muted">{hhmm(b.hora_abertura)}–{hhmm(b.hora_fecho)} · {b.dias_trabalho.map((d) => DIAS[d - 1]).join(", ")}</div>
              <div className="acesso">
                {conta ? (
                  <>
                    <span className="badge concluido"><UserCheck size={12} strokeWidth={2} /> Acesso ativo</span>
                    <span className="muted">{`${conta.nome ?? ""} ${conta.email ?? ""}`.trim()}</span>
                  </>
                ) : convites[b.id] ? (
                  <>
                    <span className="badge faltou"><KeyRound size={12} strokeWidth={2} /> Convite por aceitar</span>
                    <div className="codigo">{convites[b.id]}</div>
                  </>
                ) : <span className="badge"><KeyRound size={12} strokeWidth={2} /> Sem acesso</span>}
              </div>
              <div className="row wrap" style={{ marginTop: 10, gap: 6 }}>
                <button className="btn sm" onClick={() => setEd(b)}>Editar</button>
                {!conta && !convites[b.id] && <button className="btn sm primary" onClick={() => convidar(b)}><KeyRound size={14} strokeWidth={1.9} />Convidar</button>}
                {!conta && convites[b.id] && (
                  <>
                    <a className="btn sm wa" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(msgConvite(b, convites[b.id]))}`}><MessageCircle size={14} strokeWidth={1.9} />WhatsApp</a>
                    <button className="btn sm" onClick={() => copiar(convites[b.id])}><Copy size={14} strokeWidth={1.9} />Copiar link</button>
                    <button className="btn sm" onClick={() => convidar(b)} title="Gera um novo código e invalida o anterior">Novo código</button>
                  </>
                )}
                {conta && <button className="btn sm danger-o" onClick={() => confirm(`Retirar o acesso de ${b.nome}?`) && associar(conta.id, "")}>Retirar acesso</button>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="sp" />
      <h2>Contas por associar</h2>
      <p className="muted" style={{ marginBottom: 10 }}>Para dar acesso a um barbeiro, usa <b>Convidar</b> no cartão dele: ao criar a conta com o código, fica logo ligado. Aqui só aparecem contas criadas <b>sem código</b>, que podes associar à mão.</p>
      {contas.filter((c) => c.role === "pendente").length === 0 ? <Empty icone={Check} sub="Quando alguém criar conta sem código de convite, aparece aqui.">Nenhuma conta por associar</Empty> : (
        <div className="col">{contas.filter((c) => c.role === "pendente").map((c) => (
          <div className="card row wrap" key={c.id}>
            <div style={{ flex: 1, minWidth: 180 }}>
              <b>{c.nome || "(sem nome)"}</b>
              <div className="muted">{c.email}</div>
              <div className="muted">
                {c.telefone ? <><Phone size={13} strokeWidth={1.9} /> <a href={waLink(normTel(c.telefone))} target="_blank" rel="noreferrer">{c.telefone}</a></> : "Sem telemóvel"}
                {" · "}{c.role === "pendente" ? "Pendente" : "Barbeiro"}
              </div>
            </div>
            <select style={{ width: 220, maxWidth: "100%" }} value={c.barbeiro_id ?? ""} onChange={(e) => associar(c.id, e.target.value)}>
              <option value="">— sem acesso —</option>
              {barbeiros.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
            </select>
          </div>
        ))}</div>
      )}

      {ed && (
        <Modal titulo={ed.id ? "Editar barbeiro" : "Novo barbeiro"} onClose={() => setEd(null)}>
          <Field label="Nome"><input className="input" value={ed.nome ?? ""} onChange={(e) => setEd({ ...ed, nome: e.target.value })} /></Field>
          <Field label="Foto (URL, opcional)"><input className="input" value={ed.foto_url ?? ""} onChange={(e) => setEd({ ...ed, foto_url: e.target.value })} /></Field>
          <Field label="Comissão (%)"><input className="input" type="number" min={0} max={100} value={ed.comissao_pct ?? 40} onChange={(e) => setEd({ ...ed, comissao_pct: e.target.value as unknown as number })} /></Field>
          <div className="row">
            <Field label="Abre"><input className="input" type="time" value={hhmm(ed.hora_abertura ?? "09:00")} onChange={(e) => setEd({ ...ed, hora_abertura: e.target.value })} /></Field>
            <Field label="Fecha"><input className="input" type="time" value={hhmm(ed.hora_fecho ?? "19:00")} onChange={(e) => setEd({ ...ed, hora_fecho: e.target.value })} /></Field>
          </div>
          <label>Dias de trabalho</label>
          <div className="row wrap" style={{ marginBottom: 12 }}>
            {DIAS.map((d, i) => {
              const on = (ed.dias_trabalho ?? []).includes(i + 1);
              return <button key={d} type="button" className={"tab" + (on ? " on" : "")} onClick={() => {
                const cur = ed.dias_trabalho ?? [];
                setEd({ ...ed, dias_trabalho: on ? cur.filter((x) => x !== i + 1) : [...cur, i + 1].sort() });
              }}>{d}</button>;
            })}
          </div>
          <label className="chk" style={{ marginBottom: 14 }}><input type="checkbox" checked={ed.ativo ?? true} onChange={(e) => setEd({ ...ed, ativo: e.target.checked })} /> Ativo (aparece para marcações)</label>
          <button className="btn primary block" onClick={guardar}>Guardar</button>
        </Modal>
      )}
    </div>
  );
}
