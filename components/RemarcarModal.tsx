"use client";
import { useEffect, useMemo, useState } from "react";
import { CalendarClock, Clock } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { BarbeiroPublico } from "@/lib/types";
import { addDays, fmtData, fromMin, hhmm, hojeISO, isoDow, parseISO, toMin } from "@/lib/utils";
import { Empty, Modal } from "./ui";

export interface MarcacaoRemarcavel {
  id: string; data: string; hora_inicio: string; duracao_min: number; servico_nome: string; barbeiro_nome: string; barbeiro_id: string;
}

/** O cliente escolhe um novo dia/hora com o mesmo barbeiro e serviço; o servidor valida tudo. */
export default function RemarcarModal({ m, telefone, onClose, onDone, show }: {
  m: MarcacaoRemarcavel; telefone: string; onClose: () => void; onDone: () => void; show: (t: string, erro?: boolean) => void;
}) {
  const [barbeiro, setBarbeiro] = useState<BarbeiroPublico | null>(null);
  const [data, setData] = useState("");
  const [hora, setHora] = useState("");
  const [ocupados, setOcupados] = useState<{ hora_inicio: string; duracao_min: number }[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.from("barbeiros_publico").select("*").eq("id", m.barbeiro_id).maybeSingle().then(({ data: b }) => b && setBarbeiro(b as BarbeiroPublico));
  }, [m.barbeiro_id]);

  useEffect(() => {
    if (!data) return;
    let vivo = true;
    supabase.rpc("horarios_ocupados", { p_barbeiro: m.barbeiro_id, p_data: data }).then(({ data: r }) => {
      if (vivo) setOcupados((r as { hora_inicio: string; duracao_min: number }[]) || []);
    });
    return () => { vivo = false; };
  }, [data, m.barbeiro_id]);

  const dias = useMemo(() => {
    if (!barbeiro) return [];
    const hoje = hojeISO();
    return Array.from({ length: 28 }, (_, i) => addDays(hoje, i)).filter((d) => barbeiro.dias_trabalho.includes(isoDow(d)));
  }, [barbeiro]);

  const slots = useMemo(() => {
    if (!barbeiro || !data) return [];
    const ini = toMin(barbeiro.hora_abertura), fim = toMin(barbeiro.hora_fecho);
    const now = new Date();
    const agora = data === hojeISO() ? now.getHours() * 60 + now.getMinutes() : -1;
    // a própria marcação não conta como ocupada (permite mover para um horário que se sobrepõe ao atual)
    const outros = ocupados.filter((o) => !(data === m.data && hhmm(o.hora_inicio) === hhmm(m.hora_inicio) && o.duracao_min === m.duracao_min));
    const out: { h: string; livre: boolean }[] = [];
    for (let t = ini; t + m.duracao_min <= fim; t += 30) {
      const atual = data === m.data && t === toMin(m.hora_inicio);
      const livre = !atual && t > agora && !outros.some((o) => toMin(o.hora_inicio) < t + m.duracao_min && t < toMin(o.hora_inicio) + o.duracao_min);
      out.push({ h: fromMin(t), livre });
    }
    return out;
  }, [barbeiro, data, ocupados, m]);

  async function confirmar() {
    setBusy(true);
    const { error } = await supabase.rpc("remarcar_marcacao", { p_id: m.id, p_telefone: telefone, p_data: data, p_hora: hora });
    setBusy(false);
    if (error) { show(error.message, true); setHora(""); supabase.rpc("horarios_ocupados", { p_barbeiro: m.barbeiro_id, p_data: data }).then(({ data: r }) => setOcupados((r as { hora_inicio: string; duracao_min: number }[]) || [])); return; }
    show("Marcação remarcada");
    onDone();
  }

  return (
    <Modal titulo="Remarcar" onClose={onClose}>
      <div className="card resumo" style={{ marginBottom: 14 }}>
        <b>{m.servico_nome}</b>
        <div className="muted">{m.barbeiro_nome} · atual: {fmtData(m.data, true)} às {hhmm(m.hora_inicio)}</div>
      </div>
      <label>Novo dia</label>
      {!barbeiro ? <p className="muted">A carregar…</p> : (
        <div className="days">
          {dias.map((d) => {
            const dt = parseISO(d);
            return (
              <button key={d} className={"day" + (data === d ? " on" : "")} onClick={() => { setData(d); setHora(""); }}
                aria-label={dt.toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long" })}>
                <small>{dt.toLocaleDateString("pt-PT", { weekday: "long" }).slice(0, 3)}</small>
                <b>{dt.getDate()}</b>
              </button>
            );
          })}
        </div>
      )}
      <div className="sp" />
      {data && (!slots.some((s) => s.livre)
        ? <Empty icone={Clock} sub="Escolha outro dia.">Sem horários livres neste dia</Empty>
        : data && (
          <>
            <label>Nova hora</label>
            <div className="slots">
              {slots.map(({ h, livre }) => <button key={h} disabled={!livre} className={"slot" + (hora === h ? " on" : "")} onClick={() => setHora(h)}>{h}</button>)}
            </div>
          </>
        ))}
      <div className="sp" />
      <button className="btn primary block" disabled={!data || !hora || busy} onClick={confirmar}>
        <CalendarClock size={16} strokeWidth={1.9} />{busy ? "A remarcar…" : hora ? `Remarcar para ${fmtData(data)} às ${hora}` : "Escolha dia e hora"}
      </button>
    </Modal>
  );
}
