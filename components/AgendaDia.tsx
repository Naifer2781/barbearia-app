"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRealtime } from "@/lib/hooks";
import type { Barbeiro, Bloqueio, Marcacao, Servico } from "@/lib/types";
import { addDays, eur, fmtData, hhmm, hojeISO, isoDow, toMin } from "@/lib/utils";
import { Ban, CalendarCheck, CalendarDays, Check, ChevronLeft, ChevronRight, LayoutGrid, List, Phone, Plus, RotateCcw, Send, TrendingUp, Wallet } from "lucide-react";
import { Empty, Estado, Field, Modal, Stat } from "./ui";
import TelefoneInput from "./TelefoneInput";
import { METODOS, Pagamento, rotuloPagamento } from "@/lib/pagamento";
import { telefoneFinal, telefoneValido, telInicial, TelValue } from "@/lib/ddi";

interface Props {
  barbeiros: Barbeiro[];           // dono: todos; barbeiro: apenas o próprio
  servicos: Servico[];
  dono: boolean;
  show: (t: string, erro?: boolean) => void;
}

/** Aviso dentro da app (toast + som + vibração) quando entra uma marcação nova com a agenda aberta. */
function avisarNovas(novas: Marcacao[], show: (t: string, erro?: boolean) => void) {
  const m = novas[0];
  show(novas.length === 1 ? `Nova marcação: ${m.cliente_nome} · ${hhmm(m.hora_inicio)} · ${fmtData(m.data)}` : `${novas.length} novas marcações`);
  try { navigator.vibrate?.([120, 60, 120]); } catch {}
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const c = new Ctx(); const o = c.createOscillator(); const g = c.createGain();
    o.type = "sine"; o.frequency.value = 880; g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(0.15, c.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.35); o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.36);
  } catch {}
}

const CHAVE_LEMBRETES = "lembretes_enviados";

function lerEnviados(): string[] {
  try { const v = JSON.parse(localStorage.getItem(CHAVE_LEMBRETES) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}

function linkLembrete(m: Marcacao, barbeiro: string, barbearia: string) {
  const [y, mo, d] = m.data.split("-");
  const msg = `Olá ${m.cliente_nome}! Daqui é da ${barbearia}. Passamos para lembrar da tua marcação de ${m.servico_nome ?? "serviço"} com ${barbeiro} no dia ${d}/${mo}/${y} às ${hhmm(m.hora_inicio)}. Confirmas a tua presença?`;
  return `https://wa.me/${(m.cliente_telefone ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`;
}

type Vista = "proximas" | "hoje" | "amanha" | "data" | "canceladas";

const SEMANA = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
function cabecalho(d: string, hoje: string) {
  const dm = `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  if (d === hoje) return `Hoje · ${dm}`;
  if (d === addDays(hoje, 1)) return `Amanhã · ${dm}`;
  if (d === addDays(hoje, -1)) return `Ontem · ${dm}`;
  return `${SEMANA[isoDow(d) - 1]} · ${dm}`;
}
function agrupar<T extends { data: string }>(rows: T[], desc = false) {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(r.data, [...(m.get(r.data) ?? []), r]);
  return [...m.entries()].sort(([x], [y]) => (desc ? y.localeCompare(x) : x.localeCompare(y)));
}

export default function AgendaDia({ barbeiros, servicos, dono, show }: Props) {
  const hoje = hojeISO();
  const [vista, setVista] = useState<Vista>("proximas");
  const [data, setData] = useState(hoje);               // data escolhida em "Escolher data"
  const [futuras, setFuturas] = useState<Marcacao[]>([]);  // todas as marcações de hoje em diante
  const [dia, setDia] = useState<Marcacao[]>([]);          // vista "Escolher data"
  const [canc, setCanc] = useState<Marcacao[]>([]);        // vista "Canceladas"
  const [nData, setNData] = useState(0);
  const [nCanc, setNCanc] = useState(0);
  const [bloqs, setBloqs] = useState<Bloqueio[]>([]);
  const [modal, setModal] = useState<"encaixe" | "bloqueio" | null>(null);
  const [cfg, setCfg] = useState<Record<string, string>>({});
  const [enviados, setEnviados] = useState<string[]>([]);
  const [modo, setModo] = useState<"cal" | "lista">("cal");   // só muda a apresentação de Hoje / Escolher data
  const [aberta, setAberta] = useState<Marcacao | null>(null);
  const conhecidas = useRef<Set<string> | null>(null);   // para avisar quando entra uma marcação nova
  const [pagando, setPagando] = useState<Marcacao | null>(null);   // "Como pagou?" ao concluir

  useEffect(() => { setEnviados(lerEnviados()); }, []);
  useEffect(() => { if (window.innerWidth < 720) setModo("lista"); }, []);   // no telemóvel a lista é mais legível
  useEffect(() => {   // botões "+ Encaixe" e "Bloquear" da barra superior do painel do dono
    const a = () => setModal("encaixe"), b = () => dono && setModal("bloqueio");
    window.addEventListener("agenda:encaixe", a); window.addEventListener("agenda:bloqueio", b);
    return () => { window.removeEventListener("agenda:encaixe", a); window.removeEventListener("agenda:bloqueio", b); };
  }, [dono]);
  const carregarCfg = useCallback(async () => {
    const { data } = await supabase.from("configuracoes").select("*");
    if (data) setCfg(Object.fromEntries(data.map((r: { chave: string; valor: string }) => [r.chave, r.valor])));
  }, []);
  useEffect(() => { carregarCfg(); }, [carregarCfg]);
  useRealtime(["configuracoes"], carregarCfg, 60000);

  function lembrar(id: string) {
    setEnviados((cur) => {
      if (cur.includes(id)) return cur;
      const novo = [...cur, id];
      try { localStorage.setItem(CHAVE_LEMBRETES, JSON.stringify(novo)); } catch {}
      return novo;
    });
  }

  const carregar = useCallback(async () => {
    const [f, bf, cc, cd] = await Promise.all([
      supabase.from("marcacoes").select("*").gte("data", hoje).order("data").order("hora_inicio").limit(1000),
      supabase.from("bloqueios").select("*").gte("data", hoje).order("data").order("hora_inicio"),
      supabase.from("marcacoes").select("id", { count: "exact", head: true }).eq("estado", "cancelado"),
      supabase.from("marcacoes").select("id", { count: "exact", head: true }).eq("data", data).neq("estado", "cancelado"),
    ]);
    if (f.data) {
      const rows = f.data as Marcacao[];
      if (conhecidas.current) {
        const novas = rows.filter((r) => !conhecidas.current!.has(r.id) && r.estado === "marcado" && !r.encaixe);
        if (novas.length) avisarNovas(novas, show);
      }
      conhecidas.current = new Set(rows.map((r) => r.id));
      setFuturas(rows);
    }
    setNCanc(cc.count ?? 0);
    setNData(cd.count ?? 0);
    if (vista === "data") {
      const [m, b] = await Promise.all([
        supabase.from("marcacoes").select("*").eq("data", data).order("hora_inicio"),
        supabase.from("bloqueios").select("*").eq("data", data).order("hora_inicio"),
      ]);
      if (m.data) setDia(m.data as Marcacao[]);
      if (b.data) setBloqs(b.data as Bloqueio[]);
    } else {
      if (bf.data) setBloqs(bf.data as Bloqueio[]);
      if (vista === "canceladas") {
        const c = await supabase.from("marcacoes").select("*").eq("estado", "cancelado")
          .order("data", { ascending: false }).order("hora_inicio").limit(300);
        if (c.data) setCanc(c.data as Marcacao[]);
      }
    }
  }, [hoje, data, vista]);
  useEffect(() => { carregar(); }, [carregar]);
  useRealtime(["marcacoes", "bloqueios"], carregar, 20000);

  async function estado(m: Marcacao, e: Marcacao["estado"], pagamento?: Pagamento | null) {
    const upd: Record<string, unknown> = { estado: e };
    if (e === "concluido") upd.pagamento = pagamento ?? null;
    if (e === "cancelado") upd.cancelado_por = dono ? "dono" : "barbeiro"; // o servidor confirma pelo papel do utilizador
    const { error } = await supabase.from("marcacoes").update(upd).eq("id", m.id);
    if (error) return show(error.message, true);
    show(e === "concluido" ? "Marcado como concluído" : e === "faltou" ? "Marcado como faltou"
      : e === "cancelado" ? `Cancelado pelo ${dono ? "dono" : "barbeiro"}` : "Atualizado");
    carregar();
  }
  async function apagarBloqueio(id: string) {
    if (!confirm("Remover este bloqueio?")) return;
    const { error } = await supabase.from("bloqueios").delete().eq("id", id);
    if (error) return show(error.message, true);
    carregar();
  }

  const ativasFuturas = futuras.filter((m) => m.estado !== "cancelado");
  const nProx = ativasFuturas.length;
  const nHoje = ativasFuturas.filter((m) => m.data === hoje).length;
  const amanha = addDays(hoje, 1);
  const doAmanha = ativasFuturas.filter((m) => m.data === amanha);

  const linhas: Marcacao[] =
    vista === "proximas" ? ativasFuturas
    : vista === "hoje" ? ativasFuturas.filter((m) => m.data === hoje)
    : vista === "amanha" ? doAmanha
    : vista === "data" ? dia.filter((m) => m.estado !== "cancelado")
    : canc;

  const grupos = (() => {
    const g = agrupar(linhas, vista === "canceladas");
    const datas = new Set(g.map(([d]) => d));
    const out = g.map(([d, rows]) => ({ d, rows }));
    if (vista !== "canceladas") {
      for (const b of bloqs) if (!datas.has(b.data)) { datas.add(b.data); out.push({ d: b.data, rows: [] }); }
      if ((vista === "proximas" || vista === "hoje") && !datas.has(hoje)) out.push({ d: hoje, rows: [] });
      if (vista === "data" && !datas.has(data)) out.push({ d: data, rows: [] });
      out.sort((x, y) => x.d.localeCompare(y.d));
    }
    return out;
  })();

  const totalDia = linhas.filter((m) => m.estado === "concluido").reduce((t, m) => t + Number(m.preco), 0);
  const comissaoDia = linhas.reduce((t, m) => t + Number(m.comissao_valor), 0);
  const colunas = dono && (vista === "hoje" || vista === "data");
  const calendario = modo === "cal" && (vista === "hoje" || vista === "data");
  const pedir = (m: Marcacao, e: Marcacao["estado"]) => (e === "concluido" ? setPagando(m) : estado(m, e));
  const cp = { dono, barbeiros, onEstado: pedir, nomeBarbearia: cfg.nome_barbearia || "Barbearia", enviados, onLembrar: lembrar };

  const filtros: [Vista, string, number | null][] = [
    ["proximas", "Próximas", nProx], ["hoje", "Hoje", nHoje], ["amanha", "Amanhã", doAmanha.length], ["data", "Escolher data", nData], ["canceladas", "Canceladas", nCanc],
  ];

  return (
    <div>
      <div className="toolbar">
        <div className="tabs">
          {filtros.map(([k, l, n]) => (
            <button key={k} className={"tab" + (vista === k ? " on" : "")} onClick={() => setVista(k)}>
              {l}{n !== null && <span className="n" title={k === "canceladas" ? "Marcações canceladas" : "Marcações ativas"}>{n}</span>}
            </button>
          ))}
        </div>
        <div className="row">
          {(vista === "hoje" || vista === "data") && (
            <div className="seg" role="group" aria-label="Apresentação">
              <button className={modo === "cal" ? "on" : ""} onClick={() => setModo("cal")}><LayoutGrid size={14} strokeWidth={1.9} />Calendário</button>
              <button className={modo === "lista" ? "on" : ""} onClick={() => setModo("lista")}><List size={14} strokeWidth={1.9} />Lista</button>
            </div>
          )}
          {!dono && <button className="btn sm primary" onClick={() => setModal("encaixe")}><Plus size={15} strokeWidth={2.2} />Encaixe</button>}
        </div>
      </div>

      {vista === "data" && (
        <div className="row" style={{ margin: "10px 0" }}>
          <button className="icon-btn bordered" aria-label="Dia anterior" onClick={() => setData(addDays(data, -1))}><ChevronLeft size={16} strokeWidth={2} /></button>
          <input className="input" type="date" value={data} onChange={(e) => e.target.value && setData(e.target.value)} style={{ width: 160 }} />
          <button className="icon-btn bordered" aria-label="Dia seguinte" onClick={() => setData(addDays(data, 1))}><ChevronRight size={16} strokeWidth={2} /></button>
        </div>
      )}

      {vista !== "canceladas" && vista !== "amanha" && (
        <div className="kpis">
          <Stat l="Marcações" v={linhas.length} icone={CalendarDays} />
          <Stat l="Faturado" v={eur(totalDia)} icone={Wallet} tom="verde" />
          <Stat l={dono ? "Comissões" : "A minha comissão"} v={eur(comissaoDia)} icone={TrendingUp} tom="ambar" />
        </div>
      )}
      {vista === "canceladas" && (
        <p className="muted" style={{ margin: "10px 0" }}>Todas as marcações canceladas, da mais recente para a mais antiga.</p>
      )}

      {vista === "amanha" ? (
        <LembretesLote rows={doAmanha} barbeiros={barbeiros} dono={dono} nomeBarbearia={cfg.nome_barbearia || "Barbearia"} enviados={enviados} onLembrar={lembrar}
          onEncaixe={() => setModal("encaixe")} />
      ) : (<>
      {grupos.length === 0 && <Empty icone={vista === "canceladas" ? Ban : CalendarCheck} sub={vista === "canceladas" ? "As marcações canceladas aparecem aqui." : "Quando entrares com um encaixe ou um cliente marcar, aparecerá aqui."}>{vista === "canceladas" ? "Sem marcações canceladas" : "Sem marcações"}</Empty>}

      {grupos.map(({ d, rows }) => {
        const bl = vista === "canceladas" ? [] : bloqs.filter((b) => b.data === d);
        return (
          <section key={d}>
            <div className={"dayhead" + (d === hoje ? " hoje" : "")}>
              <h3>{cabecalho(d, hoje)}</h3>
              <span className="count">{rows.length} {vista === "canceladas" ? "cancelada(s)" : "marcação(ões)"}</span>
            </div>
            {bl.length > 0 && !calendario && (
              <div className="col" style={{ marginBottom: 10 }}>
                {bl.map((b) => (
                  <div key={b.id} className="appt" style={{ borderColor: "var(--bad)" }}>
                    <div className="t" style={{ color: "var(--bad)" }}><Ban size={18} strokeWidth={1.9} /></div>
                    <div style={{ flex: 1 }}>
                      <b>Bloqueado {hhmm(b.hora_inicio)}–{hhmm(b.hora_fim)}</b>
                      <div className="muted">{b.barbeiro_id ? barbeiros.find((x) => x.id === b.barbeiro_id)?.nome : "Todas as cadeiras"}{b.motivo ? ` · ${b.motivo}` : ""}</div>
                    </div>
                    {dono && <button className="btn sm bad" onClick={() => apagarBloqueio(b.id)}>Remover</button>}
                  </div>
                ))}
              </div>
            )}
            {calendario ? (
              <CalendarioDia data={d} hoje={hoje} rows={rows} bloqs={bl} barbeiros={barbeiros.filter((b) => b.ativo)} onAbrir={setAberta} />
            ) : colunas ? (
              <div className="grid g2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", alignItems: "start" }}>
                {barbeiros.filter((b) => b.ativo).map((b) => {
                  const lista = rows.filter((m) => m.barbeiro_id === b.id);
                  return (
                    <div key={b.id} className="col">
                      <h3 className="colhead"><span className="avatar sm">{b.nome.slice(0, 1).toUpperCase()}</span>{b.nome}</h3>
                      {lista.length === 0 ? <Empty icone={CalendarCheck}>Sem marcações</Empty> : lista.map((m) => <Cartao key={m.id} m={m} {...cp} />)}
                    </div>
                  );
                })}
              </div>
            ) : rows.length === 0 ? (
              <Empty sub="Quando entrares com um encaixe ou um cliente marcar, aparecerá aqui."
                acao={<>
                  <button className="btn sm primary" onClick={() => setModal("encaixe")}><Plus size={15} strokeWidth={2.2} />Encaixe</button>
                  {dono && <button className="btn sm danger-o" onClick={() => setModal("bloqueio")}><Ban size={15} strokeWidth={1.9} />Bloquear horário</button>}
                </>}>Sem marcações {d === hoje ? "para hoje" : "neste dia"}</Empty>
            ) : (
              <div className="col">{rows.map((m) => <Cartao key={m.id} m={m} {...cp} />)}</div>
            )}
          </section>
        );
      })}

      </>)}

      {pagando && (
        <ConcluirModal m={pagando} onClose={() => setPagando(null)} show={show}
          onConcluir={(pag) => { const m = pagando; setPagando(null); estado(m, "concluido", pag); }} />
      )}
      {aberta && (
        <Modal titulo={`${hhmm(aberta.hora_inicio)} · ${fmtData(aberta.data)}`} onClose={() => setAberta(null)}>
          <Cartao m={aberta} {...cp} onEstado={(m, e) => { setAberta(null); pedir(m, e); }} />
        </Modal>
      )}
      {calendario && bloqs.some((b) => b.data === (vista === "data" ? data : hoje)) && dono && (
        <div className="col" style={{ marginTop: 12 }}>
          {bloqs.filter((b) => b.data === (vista === "data" ? data : hoje)).map((b) => (
            <div key={b.id} className="row between muted">
              <span><Ban size={13} strokeWidth={1.9} style={{ verticalAlign: "-2px" }} /> {hhmm(b.hora_inicio)}–{hhmm(b.hora_fim)} · {b.barbeiro_id ? barbeiros.find((x) => x.id === b.barbeiro_id)?.nome : "Todas as cadeiras"}{b.motivo ? ` · ${b.motivo}` : ""}</span>
              <button className="btn sm bad" onClick={() => apagarBloqueio(b.id)}>Remover bloqueio</button>
            </div>
          ))}
        </div>
      )}
      {modal === "encaixe" && (
        <EncaixeModal ddiPadrao={cfg.ddi_padrao || "245"} barbeiros={barbeiros} servicos={servicos} dono={dono} data={vista === "data" ? data : hoje}
          onClose={() => setModal(null)} onSaved={() => { setModal(null); show("Encaixe adicionado"); carregar(); }} show={show} />
      )}
      {modal === "bloqueio" && (
        <BloqueioModal barbeiros={barbeiros} data={vista === "data" ? data : hoje}
          onClose={() => setModal(null)} onSaved={() => { setModal(null); show("Horário bloqueado"); carregar(); }} show={show} />
      )}
    </div>
  );
}

/** Concluir: código de presença do cliente (opcional) + forma de pagamento. */
function ConcluirModal({ m, onClose, onConcluir, show }: {
  m: Marcacao; onClose: () => void; onConcluir: (p: Pagamento | null) => void; show: (t: string, erro?: boolean) => void;
}) {
  const [codigo, setCodigo] = useState("");
  const [busy, setBusy] = useState(false);
  const temCodigo = m.checkin === "pendente";

  async function escolher(pag: Pagamento | null) {
    if (temCodigo && codigo.length > 0) {
      if (codigo.length !== 4) return show("O código tem 4 dígitos.", true);
      setBusy(true);
      const { data, error } = await supabase.rpc("confirmar_presenca", { p_id: m.id, p_codigo: codigo });
      setBusy(false);
      if (error) return show(error.message, true);
      const r = data as { ok: boolean; restantes?: number };
      if (!r.ok) {
        setCodigo("");
        return show(r.restantes ? `Código incorreto. Restam ${r.restantes} tentativa(s).` : "Demasiadas tentativas. Conclua sem código.", true);
      }
      show("Presença confirmada");
    }
    onConcluir(pag);
  }

  return (
    <Modal titulo="Concluir atendimento" onClose={onClose}>
      <p className="muted" style={{ marginBottom: 12 }}>{m.cliente_nome} · {m.servico_nome} · <b>{eur(m.preco)}</b></p>
      {temCodigo && (
        <div className="card resumo" style={{ marginBottom: 14 }}>
          <label htmlFor="cod-presenca" style={{ color: "var(--pri)" }}>Código de presença do cliente (opcional)</label>
          <input id="cod-presenca" className="input codigo-in" inputMode="numeric" autoComplete="one-time-code" maxLength={4} placeholder="0000"
            value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 4))} />
          <div className="muted" style={{ marginTop: 6 }}>Peça ao cliente o código que aparece na app dele. Sem código, o corte conclui-se na mesma, mas não conta para o cartão de fidelidade.</div>
        </div>
      )}
      <label>Como pagou?</label>
      <div className="metodos">
        {METODOS.map(({ k, label, icone: Ic }) => (
          <button key={k} className="metodo" disabled={busy} onClick={() => escolher(k)}>
            <Ic size={20} strokeWidth={1.8} /><span>{label}</span>
          </button>
        ))}
      </div>
      <button className="btn block" disabled={busy} style={{ marginTop: 12 }} onClick={() => escolher(null)}>Concluir sem indicar o pagamento</button>
    </Modal>
  );
}

/** Lembretes do dia seguinte, todos de uma vez: um botão de WhatsApp por cliente e "Enviar próximo". */
function LembretesLote({ rows, barbeiros, dono, nomeBarbearia, enviados, onLembrar, onEncaixe }: {
  rows: Marcacao[]; barbeiros: Barbeiro[]; dono: boolean; nomeBarbearia: string; enviados: string[]; onLembrar: (id: string) => void; onEncaixe: () => void;
}) {
  const lista = [...rows].sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio));
  const comTel = lista.filter((m) => m.cliente_telefone);
  const feitos = comTel.filter((m) => enviados.includes(m.id)).length;
  const proximo = comTel.find((m) => !enviados.includes(m.id));
  const nomeB = (m: Marcacao) => barbeiros.find((b) => b.id === m.barbeiro_id)?.nome ?? "";
  const abrir = (m: Marcacao) => { onLembrar(m.id); window.open(linkLembrete(m, nomeB(m), nomeBarbearia), "_blank", "noopener,noreferrer"); };

  if (lista.length === 0) {
    return (
      <Empty icone={CalendarCheck} sub="Quando houver marcações para amanhã, podes lembrá-las todas aqui."
        acao={<button className="btn sm primary" onClick={onEncaixe}><Plus size={15} strokeWidth={2.2} />Encaixe</button>}>
        Sem marcações para amanhã
      </Empty>
    );
  }
  return (
    <div className="lote">
      <div className="card lote-head">
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>Lembretes para amanhã</b>
          <div className="muted">{feitos} de {comTel.length} enviados</div>
          <div className="prog"><i style={{ width: `${comTel.length ? (feitos / comTel.length) * 100 : 0}%` }} /></div>
        </div>
        {proximo
          ? <button className="btn wa" onClick={() => abrir(proximo)}><Send size={15} strokeWidth={1.9} />Enviar próximo</button>
          : comTel.length > 0 && <span className="badge concluido"><Check size={12} strokeWidth={2.4} /> Todos enviados</span>}
      </div>
      <div className="col" style={{ marginTop: 10 }}>
        {lista.map((m) => {
          const ok = enviados.includes(m.id);
          return (
            <div key={m.id} className={"appt lote-row marcado" + (ok ? " enviado" : "")}>
              <div className="t">{hhmm(m.hora_inicio)}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b className="nm">{m.cliente_nome}</b>
                <div className="muted">{m.servico_nome}{dono && nomeB(m) ? ` · ${nomeB(m)}` : ""}</div>
              </div>
              {m.cliente_telefone ? (
                <a className={"btn sm " + (ok ? "" : "wa")} href={linkLembrete(m, nomeB(m), nomeBarbearia)} target="_blank" rel="noopener noreferrer" onClick={() => onLembrar(m.id)}>
                  {ok ? <><Check size={14} strokeWidth={2.4} />Enviado</> : <>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.04 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.94L0 24l6.35-1.66a11.9 11.9 0 0 0 5.69 1.45h.01c6.54 0 11.88-5.34 11.88-11.89 0-3.18-1.24-6.17-3.41-8.42z" /></svg>Lembrar</>}
                </a>
              ) : <span className="muted">Sem telemóvel</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const CORES = ["#CDEFE6", "#FDE3C3", "#D5E6FA", "#EAD9F6", "#FBF0B8", "#FAD1D8"];
const PX_H = 64; // altura de cada hora

function CalendarioDia({ data, hoje, rows, bloqs, barbeiros, onAbrir }: {
  data: string; hoje: string; rows: Marcacao[]; bloqs: Bloqueio[]; barbeiros: Barbeiro[]; onAbrir: (m: Marcacao) => void;
}) {
  const ativos = rows.filter((m) => m.estado !== "cancelado");
  let ini = 8, fim = 20;
  for (const m of ativos) { ini = Math.min(ini, Math.floor(toMin(m.hora_inicio) / 60)); fim = Math.max(fim, Math.ceil((toMin(m.hora_inicio) + m.duracao_min) / 60)); }
  const horas = Array.from({ length: fim - ini }, (_, i) => ini + i);
  const [agora, setAgora] = useState<number | null>(null);
  useEffect(() => {
    const f = () => { const n = new Date(); setAgora(n.getHours() * 60 + n.getMinutes()); };
    f(); const t = setInterval(f, 60000); return () => clearInterval(t);
  }, []);
  const topo = (min: number) => ((min - ini * 60) / 60) * PX_H;
  const cols = barbeiros.length || 1;
  return (
    <div className="cal scroll-x">
      <div className="cal-in" style={{ minWidth: 56 + cols * 150 }}>
        <div className="cal-head" style={{ gridTemplateColumns: `56px repeat(${cols}, 1fr)` }}>
          <div />
          {barbeiros.map((b, i) => (
            <div key={b.id} className="cal-who">
              <span className="avatar sm" style={{ background: CORES[i % CORES.length] }}>{b.nome.slice(0, 1).toUpperCase()}</span>
              <b>{b.nome.split(" ")[0]}</b>
            </div>
          ))}
        </div>
        <div className="cal-body" style={{ height: horas.length * PX_H, gridTemplateColumns: `56px repeat(${cols}, 1fr)` }}>
          <div className="cal-hours">
            {horas.map((h) => <div key={h} style={{ height: PX_H }}><span>{String(h).padStart(2, "0")}:00</span></div>)}
          </div>
          {barbeiros.map((b, i) => (
            <div key={b.id} className="cal-col" style={{ backgroundSize: `100% ${PX_H}px` }}>
              {bloqs.filter((x) => !x.barbeiro_id || x.barbeiro_id === b.id).map((x) => (
                <div key={x.id} className="cal-block lock" style={{ top: topo(toMin(x.hora_inicio)), height: Math.max(24, topo(toMin(x.hora_fim)) - topo(toMin(x.hora_inicio))) }}>
                  <Ban size={12} strokeWidth={2} /> {x.motivo || "Bloqueado"}
                </div>
              ))}
              {ativos.filter((m) => m.barbeiro_id === b.id).map((m) => (
                <button key={m.id} className={"cal-block" + (m.estado !== "marcado" ? " done" : "") + (m.duracao_min <= 45 ? " short" : "")}
                  style={{ top: topo(toMin(m.hora_inicio)), height: Math.max(30, (m.duracao_min / 60) * PX_H - 3), background: CORES[i % CORES.length] }}
                  onClick={() => onAbrir(m)} title="Abrir marcação">
                  <small>{hhmm(m.hora_inicio)} – {fromMinHHMM(toMin(m.hora_inicio) + m.duracao_min)}{m.estado === "concluido" ? " · concluído" : m.estado === "faltou" ? " · faltou" : ""}</small>
                  <b>{m.cliente_nome}</b>
                  <span>{m.servico_nome}</span>
                </button>
              ))}
            </div>
          ))}
          {data === hoje && agora !== null && agora >= ini * 60 && agora <= fim * 60 && (
            <div className="cal-now" style={{ top: topo(agora) }}><i /></div>
          )}
        </div>
      </div>
    </div>
  );
}
function fromMinHHMM(n: number) { return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`; }

function Cartao({ m, dono, barbeiros, onEstado, nomeBarbearia, enviados, onLembrar }: {
  m: Marcacao; dono: boolean; barbeiros: Barbeiro[]; onEstado: (m: Marcacao, e: Marcacao["estado"]) => void;
  nomeBarbearia: string; enviados: string[]; onLembrar: (id: string) => void;
}) {
  const cancelado = m.estado === "cancelado";
  const lembrado = enviados.includes(m.id);
  const nomeBarbeiro = barbeiros.find((b) => b.id === m.barbeiro_id)?.nome ?? "";
  const ini = m.cliente_nome.trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div className={"appt " + m.estado}>
      <div className="t">{hhmm(m.hora_inicio)}</div>
      <span className="avatar sm ini">{ini}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row between" style={{ alignItems: "flex-start", gap: 8 }}>
          <b className="nm">{m.cliente_nome}{m.encaixe && " · encaixe"}</b>
          <Estado e={m.estado} por={m.cancelado_por} />
        </div>
        <div className="muted">{m.servico_nome} · {m.duracao_min} min{nomeBarbeiro && ` · ${nomeBarbeiro}`}</div>
        <div className="appt-meta">
          <b className="preco">{eur(m.preco)}</b>
          {m.estado === "concluido" && <span className="badge">{rotuloPagamento(m.pagamento)}</span>}
          {m.checkin === "confirmada" && <span className="badge concluido"><Check size={12} strokeWidth={2.4} /> Presença confirmada</span>}
          {m.estado === "concluido" && m.checkin !== "confirmada" && <span className="badge">Sem código</span>}
          {cancelado && <span className="muted"><CalendarDays size={13} strokeWidth={1.9} /> {fmtData(m.data)}</span>}
          {m.cliente_telefone && <span className="muted"><Phone size={13} strokeWidth={1.9} /> +{m.cliente_telefone}</span>}
          {lembrado && m.estado === "marcado" && <span className="badge sent"><Check size={12} strokeWidth={2.4} /> Lembrete enviado</span>}
        </div>
        <div className="row wrap" style={{ marginTop: 10, gap: 6 }}>
          {m.estado === "marcado" ? (
            <>
              <button className="btn ok sm" onClick={() => onEstado(m, "concluido")}><Check size={15} strokeWidth={2.2} />Concluído</button>
              <button className="btn bad sm" onClick={() => onEstado(m, "faltou")}>Faltou</button>
              <button className="btn sm" onClick={() => confirm("Cancelar marcação?") && onEstado(m, "cancelado")}>Cancelar</button>
              {m.cliente_telefone && (
                <a className="btn wa sm" href={linkLembrete(m, nomeBarbeiro, nomeBarbearia)} target="_blank" rel="noopener noreferrer"
                  onClick={() => onLembrar(m.id)} title="Enviar lembrete por WhatsApp">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.04 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.94L0 24l6.35-1.66a11.9 11.9 0 0 0 5.69 1.45h.01c6.54 0 11.88-5.34 11.88-11.89 0-3.18-1.24-6.17-3.41-8.42zM12.05 21.8h-.01a9.9 9.9 0 0 1-5.05-1.38l-.36-.21-3.77.99 1.01-3.67-.24-.38a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.89 7c0 5.46-4.44 9.9-9.85 9.9zm5.43-7.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.14-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35z" /></svg>
                  Lembrar
                </a>
              )}
            </>
          ) : !cancelado || dono ? (
            <button className="btn sm" onClick={() => onEstado(m, "marcado")}><RotateCcw size={14} strokeWidth={1.9} />Reabrir</button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function EncaixeModal({ ddiPadrao, barbeiros, servicos, dono, data, onClose, onSaved, show }: {
  ddiPadrao: string; barbeiros: Barbeiro[]; servicos: Servico[]; dono: boolean; data: string;
  onClose: () => void; onSaved: () => void; show: (t: string, e?: boolean) => void;
}) {
  const agora = new Date().toTimeString().slice(0, 5);
  const [barbeiroId, setBarbeiroId] = useState(barbeiros[0]?.id ?? "");
  const [servicoId, setServicoId] = useState(servicos.find((s) => s.ativo)?.id ?? "");
  const [hora, setHora] = useState(agora);
  const [nome, setNome] = useState("");
  const [tel, setTel] = useState<TelValue>(() => telInicial(ddiPadrao));
  const [feito, setFeito] = useState(true);
  const [pag, setPag] = useState<Pagamento>("dinheiro");
  const [busy, setBusy] = useState(false);

  async function guardar() {
    const s = servicos.find((x) => x.id === servicoId);
    if (!s || !barbeiroId) return show("Escolha o serviço.", true);
    if (!telefoneValido(tel)) return show("Indique o indicativo e o número de WhatsApp do cliente.", true);
    setBusy(true);
    const { error } = await supabase.from("marcacoes").insert({
      barbeiro_id: barbeiroId, servico_id: servicoId, data, hora_inicio: hora,
      cliente_nome: nome.trim() || "Cliente sem marcação", cliente_telefone: telefoneFinal(tel),
      encaixe: true, estado: feito ? "concluido" : "marcado", ...(feito ? { pagamento: pag } : {}),
    });
    setBusy(false);
    if (error) return show(error.message, true);
    onSaved();
  }

  return (
    <Modal titulo="Adicionar encaixe" onClose={onClose}>
      {dono && (
        <Field label="Barbeiro">
          <select value={barbeiroId} onChange={(e) => setBarbeiroId(e.target.value)}>
            {barbeiros.filter((b) => b.ativo).map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
          </select>
        </Field>
      )}
      <Field label="Serviço">
        <select value={servicoId} onChange={(e) => setServicoId(e.target.value)}>
          {servicos.filter((s) => s.ativo).map((s) => <option key={s.id} value={s.id}>{s.nome} — {eur(s.preco)}</option>)}
        </select>
      </Field>
      <div className="row">
        <Field label="Hora"><input className="input" type="time" value={hora} onChange={(e) => setHora(e.target.value)} /></Field>
        <Field label="Nome (opcional)"><input className="input" value={nome} onChange={(e) => setNome(e.target.value)} /></Field>
      </div>
      <TelefoneInput label="WhatsApp do cliente (indicativo + número)" value={tel} onChange={setTel} />
      <label className="chk" style={{ marginBottom: 14 }}><input type="checkbox" checked={feito} onChange={(e) => setFeito(e.target.checked)} /> Já atendido (registar como concluído)</label>
      {feito && (
        <Field label="Forma de pagamento">
          <select value={pag} onChange={(e) => setPag(e.target.value as Pagamento)}>
            {METODOS.map((m) => <option key={m.k} value={m.k}>{m.label}</option>)}
          </select>
        </Field>
      )}
      <button className="btn primary block" disabled={busy} onClick={guardar}>Guardar encaixe</button>
    </Modal>
  );
}

function BloqueioModal({ barbeiros, data, onClose, onSaved, show }: {
  barbeiros: Barbeiro[]; data: string; onClose: () => void; onSaved: () => void; show: (t: string, e?: boolean) => void;
}) {
  const [barbeiroId, setBarbeiroId] = useState("");
  const [dia, setDia] = useState(data);
  const [diaTodo, setDiaTodo] = useState(false);
  const [ini, setIni] = useState("12:00");
  const [fim, setFim] = useState("13:00");
  const [motivo, setMotivo] = useState("");

  async function guardar() {
    if (!diaTodo && fim <= ini) return show("A hora de fim tem de ser depois do início.", true);
    const { error } = await supabase.from("bloqueios").insert({
      barbeiro_id: barbeiroId || null, data: dia,
      hora_inicio: diaTodo ? "00:00" : ini, hora_fim: diaTodo ? "23:59" : fim, motivo: motivo.trim() || null,
    });
    if (error) return show(error.message, true);
    onSaved();
  }
  return (
    <Modal titulo="Bloquear horário" onClose={onClose}>
      <Field label="Cadeira / barbeiro">
        <select value={barbeiroId} onChange={(e) => setBarbeiroId(e.target.value)}>
          <option value="">Todas as cadeiras</option>
          {barbeiros.filter((b) => b.ativo).map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
        </select>
      </Field>
      <Field label="Data"><input className="input" type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></Field>
      <label className="chk" style={{ marginBottom: 12 }}><input type="checkbox" checked={diaTodo} onChange={(e) => setDiaTodo(e.target.checked)} /> Dia inteiro</label>
      {!diaTodo && (
        <div className="row">
          <Field label="Das"><input className="input" type="time" value={ini} onChange={(e) => setIni(e.target.value)} /></Field>
          <Field label="Às"><input className="input" type="time" value={fim} onChange={(e) => setFim(e.target.value)} /></Field>
        </div>
      )}
      <Field label="Motivo (opcional)"><input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Almoço, férias, formação…" /></Field>
      <button className="btn primary block" onClick={guardar}>Bloquear</button>
    </Modal>
  );
}
