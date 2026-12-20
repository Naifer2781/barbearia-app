"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { supabase } from "@/lib/supabase";
import { useRealtime, useToast } from "@/lib/hooks";
import type { BarbeiroPublico, Promocao, Servico } from "@/lib/types";
import { addDays, descontoPara, eur, fmtData, fromMin, hhmm, hojeISO, isoDow, parseISO, toMin, waLink } from "@/lib/utils";
import { ArrowLeft, ArrowRight, CalendarCheck, CalendarClock, CalendarDays, Check, Clock, Gift, MapPin, MessageCircle, Scissors, Star, UserRound } from "lucide-react";
import { Empty, Estado, Field, Logo, Spinner, Toast, TopBar } from "@/components/ui";
import TelefoneInput from "@/components/TelefoneInput";
import MenuConta from "@/components/MenuConta";
import RemarcarModal from "@/components/RemarcarModal";
import { guardarTel, lerTelGuardado, telefoneFinal, telefoneValido, telInicial, TelValue } from "@/lib/ddi";

interface MinhaMarcacao {
  id: string; data: string; hora_inicio: string; duracao_min: number; estado: string;
  preco: number; servico_nome: string; barbeiro_nome: string; barbeiro_id: string;
}
interface Cartao { nome: string | null; cortes: number; meta: number; progresso: number; gratis: number }
type Cfg = Record<string, string>;

export default function ClienteApp() {
  const [tab, setTab] = useState<"marcar" | "minhas" | "cartao">("marcar");
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [barbeiros, setBarbeiros] = useState<BarbeiroPublico[]>([]);
  const [promos, setPromos] = useState<Promocao[]>([]);
  const [cfg, setCfg] = useState<Cfg>({});
  const [loading, setLoading] = useState(true);
  const { toast, show } = useToast();

  const carregar = useCallback(async () => {
    const hoje = hojeISO();
    const [s, b, p, c] = await Promise.all([
      supabase.from("servicos").select("*").eq("ativo", true).order("ordem").order("nome"),
      supabase.from("barbeiros_publico").select("*").order("nome"),
      supabase.from("promocoes").select("*").eq("ativa", true),
      supabase.from("configuracoes").select("*"),
    ]);
    if (s.data) setServicos(s.data as Servico[]);
    if (b.data) setBarbeiros(b.data as BarbeiroPublico[]);
    if (p.data) setPromos((p.data as Promocao[]).filter((x) => (!x.data_fim || x.data_fim >= hoje) && (!x.data_inicio || x.data_inicio <= hoje)));
    if (c.data) setCfg(Object.fromEntries(c.data.map((r: { chave: string; valor: string }) => [r.chave, r.valor])));
    setLoading(false);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  useRealtime(["servicos", "promocoes", "configuracoes"], carregar, 30000);

  return (
    <>
      <TopBar titulo={cfg.nome_barbearia || "Barbearia"}>
        {cfg.whatsapp && <a className="btn sm wa-o wa-top" href={waLink(cfg.whatsapp, "Olá! ")} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={15} strokeWidth={1.9} /><span className="lbl-w">WhatsApp</span></a>}
        <MenuConta ddiPadrao={cfg.ddi_padrao || "245"} onIr={setTab} show={show} />
      </TopBar>

      <div className="banner-img">
        <Image src="/capa-barbearia.jpg" alt="Barbeiro a cortar o cabelo de um cliente na barbearia" fill priority sizes="100vw" className="cover-img" />
      </div>

      <div className={"sheet" + (tab === "marcar" ? "" : " sec")} id="reservar">
        {tab === "marcar" && <>
        <div className="shop-card">
        <span className="tag"><i />Marcações online</span>
        <h1 className="shop-name">{cfg.nome_barbearia || "Barbearia"}</h1>
        <div className="shop-meta">
          {cfg.morada && <span><MapPin size={14} strokeWidth={1.9} />{cfg.morada}</span>}
          {barbeiros[0] && <span><Clock size={14} strokeWidth={1.9} />{hhmm(barbeiros[0].hora_abertura)} – {hhmm(barbeiros[0].hora_fecho)}</span>}
        </div>
        </div>

        {promos.length > 0 && (
          <div className="col" style={{ marginBottom: 18 }}>
            {promos.map((p) => (
              <div className="banner" key={p.id}>
                <div className="pct">-{Number(p.desconto_pct)}%</div>
                <div>
                  <h3>{p.titulo}</h3>
                  {p.descricao && <div className="muted">{p.descricao}</div>}
                  <div className="muted">
                    {p.servico_id ? `Em ${servicos.find((s) => s.id === p.servico_id)?.nome ?? "serviço selecionado"}` : "Em todos os serviços"}
                    {p.data_fim ? ` · até ${fmtData(p.data_fim)}` : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        <ProximaMarcacao ddiPadrao={cfg.ddi_padrao || "245"} onVer={() => setTab("minhas")} />
        </>}

        {tab !== "marcar" && (
          <button className="voltar" onClick={() => setTab("marcar")}><ArrowLeft size={16} strokeWidth={1.9} />Voltar a marcar</button>
        )}

        <div className="book-card">
        {loading ? <Spinner /> : tab === "marcar" ? (
          <Marcar ddiPadrao={cfg.ddi_padrao || "245"} servicos={servicos} barbeiros={barbeiros} promos={promos} show={show} irMinhas={() => setTab("minhas")} />
        ) : tab === "minhas" ? (
          <Minhas ddiPadrao={cfg.ddi_padrao || "245"} show={show} />
        ) : (
          <Fidelidade ddiPadrao={cfg.ddi_padrao || "245"} />
        )}
        </div>
      </div>
      <Toast toast={toast} />
    </>
  );
}

/** Cartão "A sua próxima marcação" (usa o WhatsApp guardado neste telemóvel). */
function ProximaMarcacao({ ddiPadrao, onVer }: { ddiPadrao: string; onVer: () => void }) {
  const [m, setM] = useState<MinhaMarcacao | null>(null);
  useEffect(() => {
    const t = lerTelGuardado(ddiPadrao);
    if (!t || !telefoneValido(t)) return;
    supabase.rpc("minhas_marcacoes", { p_telefone: telefoneFinal(t) }).then(({ data }) => {
      const hoje = hojeISO(); const agora = new Date().toTimeString().slice(0, 5);
      const lista = ((data as MinhaMarcacao[]) || []).filter((x) => x.estado === "marcado" && (x.data > hoje || (x.data === hoje && hhmm(x.hora_inicio) > agora)));
      lista.sort((a, b) => (a.data + a.hora_inicio).localeCompare(b.data + b.hora_inicio));
      setM(lista[0] ?? null);
    });
  }, [ddiPadrao]);
  if (!m) return null;
  return (
    <button className="proxima" onClick={onVer}>
      <span className="proxima-ic"><CalendarClock size={18} strokeWidth={1.9} /></span>
      <span className="proxima-t"><small>A sua próxima marcação</small><b>{m.servico_nome} · {fmtData(m.data)} às {hhmm(m.hora_inicio)}</b><em>com {m.barbeiro_nome}</em></span>
      <ArrowRight size={16} strokeWidth={1.9} />
    </button>
  );
}

/* ---------------------------------------------------------------- */
function usePerfilLocal(ddiPadrao: string) {
  const [nome, setNome] = useState("");
  const [tel, setTel] = useState<TelValue | null>(null);
  const [pronto, setPronto] = useState(false);
  useEffect(() => {
    try { setNome(localStorage.getItem("b_nome") || ""); } catch {}
    setTel(lerTelGuardado(ddiPadrao));
    setPronto(true);
  }, [ddiPadrao]);
  const guardar = (n: string, t: TelValue) => {
    setNome(n); setTel(t);
    try { localStorage.setItem("b_nome", n); } catch {}
    guardarTel(t);
  };
  return { nome, tel, pronto, guardar };
}

function Marcar({ ddiPadrao, servicos, barbeiros, promos, show, irMinhas }: {
  ddiPadrao: string; servicos: Servico[]; barbeiros: BarbeiroPublico[]; promos: Promocao[];
  show: (t: string, erro?: boolean) => void; irMinhas: () => void;
}) {
  const [step, setStep] = useState(1);
  const [servicoId, setServicoId] = useState<string>("");
  const [barbeiroId, setBarbeiroId] = useState<string>("");
  const [data, setData] = useState<string>("");
  const [hora, setHora] = useState<string>("");
  const perfil = usePerfilLocal(ddiPadrao);
  const [nome, setNome] = useState("");
  const [tel, setTel] = useState<TelValue>(() => telInicial(ddiPadrao));
  const [nasc, setNasc] = useState("");
  const [ocupados, setOcupados] = useState<{ hora_inicio: string; duracao_min: number }[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState(false);

  useEffect(() => {
    if (!perfil.pronto) return;
    setNome(perfil.nome);
    setTel(perfil.tel ?? telInicial(ddiPadrao));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfil.pronto]);

  const servico = servicos.find((s) => s.id === servicoId);
  const barbeiro = barbeiros.find((b) => b.id === barbeiroId);

  const carregarOcupados = useCallback(async () => {
    if (!barbeiroId || !data) return;
    const { data: r } = await supabase.rpc("horarios_ocupados", { p_barbeiro: barbeiroId, p_data: data });
    setOcupados((r as { hora_inicio: string; duracao_min: number }[]) || []);
  }, [barbeiroId, data]);
  useEffect(() => { carregarOcupados(); const i = setInterval(carregarOcupados, 15000); return () => clearInterval(i); }, [carregarOcupados]);

  const dias = useMemo(() => {
    if (!barbeiro) return [];
    const hoje = hojeISO();
    return Array.from({ length: 28 }, (_, i) => addDays(hoje, i)).filter((d) => barbeiro.dias_trabalho.includes(isoDow(d)));
  }, [barbeiro]);

  const slots = useMemo(() => {
    if (!barbeiro || !servico || !data) return [];
    const ini = toMin(barbeiro.hora_abertura), fim = toMin(barbeiro.hora_fecho);
    const now = new Date();
    const agora = data === hojeISO() ? now.getHours() * 60 + now.getMinutes() : -1;
    const out: { h: string; livre: boolean }[] = [];
    for (let m = ini; m + servico.duracao_min <= fim; m += 30) {
      const livre = m > agora && !ocupados.some((o) => toMin(o.hora_inicio) < m + servico.duracao_min && m < toMin(o.hora_inicio) + o.duracao_min);
      out.push({ h: fromMin(m), livre });
    }
    return out;
  }, [barbeiro, servico, data, ocupados]);

  const desc = servico && data ? descontoPara(promos, servico.id, data) : 0;
  const preco = servico ? Math.round(Number(servico.preco) * (100 - desc) / 100) : 0;

  function reset() {
    setStep(1); setServicoId(""); setBarbeiroId(""); setData(""); setHora(""); setFeito(false);
  }

  async function confirmar() {
    setEnviando(true);
    const { data: novoId, error } = await supabase.rpc("criar_marcacao", {
      p_servico: servicoId, p_barbeiro: barbeiroId, p_data: data, p_hora: hora,
      p_nome: nome, p_telefone: telefoneFinal(tel), p_nascimento: nasc || null,
    });
    setEnviando(false);
    if (error) { show(error.message, true); carregarOcupados(); if (/ocupado|passou/.test(error.message)) setStep(3); return; }
    perfil.guardar(nome, tel);
    // avisa o dono e o barbeiro (push); falhar aqui nunca atrapalha a marcação
    if (novoId) fetch("/api/notificar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: novoId }), keepalive: true }).catch(() => {});
    setFeito(true);
  }

  if (feito && servico && barbeiro) {
    return (
      <div className="card hl" style={{ textAlign: "center" }}>
        <span className="ei ok"><Check size={22} strokeWidth={2.2} /></span>
        <h2>Marcação confirmada!</h2>
        <p className="muted" style={{ marginBottom: 14 }}>
          {servico.nome} com {barbeiro.nome}<br />
          <b className="pri">{fmtData(data, true)} às {hora}</b><br />Total: {eur(preco)}
        </p>
        <div className="row wrap" style={{ justifyContent: "center" }}>
          <button className="btn primary" onClick={irMinhas}>Ver as minhas marcações</button>
          <button className="btn" onClick={reset}>Nova marcação</button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <ol className="stepper">
        {["Serviço", "Barbeiro", "Data e hora", "Confirmar"].map((l, i) => (
          <li key={l} className={i + 1 === step ? "on" : i + 1 < step ? "done" : ""} aria-current={i + 1 === step ? "step" : undefined}>
            <span>{i + 1 < step ? <Check size={13} strokeWidth={2.6} /> : i + 1}</span><em>{l}</em>
          </li>
        ))}
      </ol>

      {step === 1 && (
        <>
          <h2 className="sec-title">Serviços e preços</h2>
          {servicos.length === 0 ? <Empty>Sem serviços disponíveis de momento.</Empty> : (
            <div className="col">
              {servicos.map((s) => {
                const d = descontoPara(promos, s.id, hojeISO());
                const escolher = () => { setServicoId(s.id); setHora(""); setStep(2); };
                return (
                  <div key={s.id} className={"hcard" + (servicoId === s.id ? " on" : "")} onClick={escolher}>
                    <div className="info">
                      <b>{s.nome}</b>
                      {s.descricao && <span className="muted">{s.descricao}</span>}
                      <span className="meta"><Clock size={13} strokeWidth={1.9} />{s.duracao_min} min</span>
                      <div className="pr">
                        {d > 0 && <s>{eur(s.preco)}</s>}
                        {eur(Math.round(Number(s.preco) * (100 - d) / 100))}
                      </div>
                    </div>
                    <button className={"pick" + (servicoId === s.id ? " sel" : "")} onClick={(e) => { e.stopPropagation(); escolher(); }} aria-label={`Escolher ${s.nome}`}>
                      {servicoId === s.id ? <><Check size={14} strokeWidth={2.4} />Selecionado</> : "Escolher"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {step === 2 && (
        <>
          <h2 className="sec-title">Escolha o barbeiro</h2>
          {barbeiros.length === 0 ? <Empty>Sem barbeiros disponíveis.</Empty> : (
            <div className="col">
              {barbeiros.map((b) => {
                const escolher = () => { setBarbeiroId(b.id); setData(""); setHora(""); setStep(3); };
                return (
                  <div key={b.id} className={"hcard" + (barbeiroId === b.id ? " on" : "")} onClick={escolher}>
                    <span className="avatar">{b.foto_url ? <img src={b.foto_url} alt="" width={46} height={46} /> : b.nome[0]}</span>
                    <div className="info"><b>{b.nome}</b><span className="muted">{hhmm(b.hora_abertura)} – {hhmm(b.hora_fecho)}</span></div>
                    <button className={"pick" + (barbeiroId === b.id ? " sel" : "")} onClick={(e) => { e.stopPropagation(); escolher(); }} aria-label={`Escolher ${b.nome}`}>
                      {barbeiroId === b.id ? <><Check size={14} strokeWidth={2.4} />Selecionado</> : "Escolher"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          <div className="sp" /><button className="btn" onClick={() => setStep(1)}><ArrowLeft size={15} strokeWidth={1.9} />Voltar</button>
        </>
      )}

      {step === 3 && barbeiro && servico && (
        <>
          <h2 className="sec-title">Data e hora</h2>
          <div className="mes">{parseISO(data || dias[0] || hojeISO()).toLocaleDateString("pt-PT", { month: "long", year: "numeric" })}</div>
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
          <div className="sp" />
          {data ? (!slots.some((x) => x.livre) ? <Empty icone={Clock} sub="Escolha outra data.">Sem horários livres neste dia</Empty> : (
            <div className="slots">
              {slots.map(({ h, livre }) => (
                <button key={h} disabled={!livre} className={"slot" + (hora === h ? " on" : "")} onClick={() => setHora(h)}>{h}</button>
              ))}
            </div>
          )) : <p className="muted">Escolha um dia para ver os horários livres.</p>}
          <div className="sp" />
          <div className="row">
            <button className="btn" onClick={() => setStep(2)}><ArrowLeft size={15} strokeWidth={1.9} />Voltar</button>
            <button className="btn primary right inline-cta" disabled={!hora} onClick={() => setStep(4)}>Continuar<ArrowRight size={15} strokeWidth={1.9} /></button>
          </div>
        </>
      )}

      {step === 4 && servico && barbeiro && (
        <>
          <h2 className="sec-title">Confirme a sua marcação</h2>
          <div className="card resumo" style={{ marginBottom: 14 }}>
            <div className="row between"><b>{servico.nome}</b><b className="pri">{eur(preco)}</b></div>
            <div className="muted">{barbeiro.nome} · {fmtData(data, true)} às {hora}</div>
            {desc > 0 && <div className="muted" style={{ color: "var(--ok)" }}>Promoção aplicada: -{desc}%</div>}
          </div>
          <Field label="Nome"><input className="input" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="O seu nome" autoComplete="name" /></Field>
          <TelefoneInput label="WhatsApp (indicativo + número)" value={tel} onChange={setTel} />
          <Field label="Data de nascimento (opcional — para prendas de aniversário)"><input className="input" type="date" value={nasc} onChange={(e) => setNasc(e.target.value)} max={hojeISO()} /></Field>
          <div className="row">
            <button className="btn" onClick={() => setStep(3)}><ArrowLeft size={15} strokeWidth={1.9} />Voltar</button>
            <button className="btn primary lg right inline-cta" disabled={enviando || nome.trim().length < 2 || !telefoneValido(tel)} onClick={confirmar}>
              {enviando ? "A confirmar…" : "Confirmar Marcação"}
            </button>
          </div>
        </>
      )}

      {servico && step >= 3 && (
        <div className="sumbar">
          <div><small>{servico.nome}</small><b>{eur(preco)}</b></div>
          {step === 3
            ? <button className="btn primary" disabled={!hora} onClick={() => setStep(4)}>Continuar<ArrowRight size={15} strokeWidth={1.9} /></button>
            : <button className="btn primary" disabled={enviando || nome.trim().length < 2 || !telefoneValido(tel)} onClick={confirmar}>{enviando ? "A confirmar…" : "Confirmar"}</button>}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- */
function Minhas({ ddiPadrao, show }: { ddiPadrao: string; show: (t: string, erro?: boolean) => void }) {
  const perfil = usePerfilLocal(ddiPadrao);
  const [tel, setTel] = useState<TelValue>(() => telInicial(ddiPadrao));
  const [lista, setLista] = useState<MinhaMarcacao[] | null>(null);
  const [telAtivo, setTelAtivo] = useState("");
  const [remarcar, setRemarcar] = useState<MinhaMarcacao | null>(null);

  const buscar = useCallback(async (t: string) => {
    const { data, error } = await supabase.rpc("minhas_marcacoes", { p_telefone: t });
    if (error) { show(error.message, true); return; }
    setLista(data as MinhaMarcacao[]);
    setTelAtivo(t);
  }, [show]);

  useEffect(() => {
    if (!perfil.pronto || !perfil.tel) return;
    setTel(perfil.tel);
    if (telefoneValido(perfil.tel)) buscar(telefoneFinal(perfil.tel));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfil.pronto]);
  useEffect(() => {
    if (!telAtivo) return;
    const i = setInterval(() => buscar(telAtivo), 20000);
    return () => clearInterval(i);
  }, [telAtivo, buscar]);

  async function cancelar(id: string) {
    if (!confirm("Cancelar esta marcação?")) return;
    const { error } = await supabase.rpc("cancelar_marcacao", { p_id: id, p_telefone: telAtivo });
    if (error) return show(error.message, true);
    show("Marcação cancelada.");
    buscar(telAtivo);
  }

  const hoje = hojeISO();
  const agora = new Date().toTimeString().slice(0, 5);
  const futura = (m: MinhaMarcacao) => m.estado === "marcado" && (m.data > hoje || (m.data === hoje && hhmm(m.hora_inicio) > agora));

  return (
    <div>
      <h2>Consulte as suas marcações</h2>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <TelefoneInput label="O seu WhatsApp" value={tel} onChange={setTel} />
        <button className="btn primary" style={{ marginBottom: 12 }} disabled={!telefoneValido(tel)} onClick={() => { perfil.guardar(perfil.nome, tel); buscar(telefoneFinal(tel)); }}>Ver</button>
      </div>
      {lista && (lista.length === 0 ? <Empty icone={CalendarDays} sub="Confirme o indicativo e o número usados na marcação.">Não encontrámos marcações para este número</Empty> : (
        <div className="col">
          {lista.map((m) => (
            <div className={"card mm " + m.estado} key={m.id}>
              <div className="mm-d"><b>{hhmm(m.hora_inicio)}</b><small>{fmtData(m.data)}</small></div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row between" style={{ gap: 8 }}><b>{m.servico_nome}</b><Estado e={m.estado} /></div>
                <div className="muted"><UserRound size={13} strokeWidth={1.9} /> {m.barbeiro_nome} · {m.duracao_min} min</div>
                <div className="mm-foot">
                  <span className="preco">{eur(m.preco)}</span>
                  {futura(m) && (
                    <div className="mm-acoes">
                      <button className="btn sm" onClick={() => setRemarcar(m)}><CalendarClock size={14} strokeWidth={1.9} />Remarcar</button>
                      <button className="btn bad sm" onClick={() => cancelar(m.id)}>Cancelar</button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ))}
      {remarcar && <RemarcarModal m={remarcar} telefone={telAtivo} show={show} onClose={() => setRemarcar(null)} onDone={() => { setRemarcar(null); buscar(telAtivo); }} />}
    </div>
  );
}

/* ---------------------------------------------------------------- */
function Fidelidade({ ddiPadrao }: { ddiPadrao: string }) {
  const perfil = usePerfilLocal(ddiPadrao);
  const [tel, setTel] = useState<TelValue>(() => telInicial(ddiPadrao));
  const [c, setC] = useState<Cartao | null>(null);
  const [erro, setErro] = useState("");

  const buscar = useCallback(async (t: string) => {
    const { data, error } = await supabase.rpc("cartao_fidelidade", { p_telefone: t });
    if (error) { setErro(error.message); return; }
    setErro(""); setC(data as Cartao);
  }, []);
  useEffect(() => {
    if (!perfil.pronto || !perfil.tel) return;
    setTel(perfil.tel);
    if (telefoneValido(perfil.tel)) buscar(telefoneFinal(perfil.tel));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfil.pronto]);

  return (
    <div>
      <h2>Cartão de fidelidade</h2>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <TelefoneInput label="O seu WhatsApp" value={tel} onChange={setTel} />
        <button className="btn primary" style={{ marginBottom: 12 }} disabled={!telefoneValido(tel)} onClick={() => { perfil.guardar(perfil.nome, tel); buscar(telefoneFinal(tel)); }}>Ver</button>
      </div>
      {erro && <p className="muted" style={{ color: "var(--bad)" }}>{erro}</p>}
      {c && (
        <div className="loyal">
          <div className="row between">
            <div><div className="lbl">CARTÃO DE FIDELIDADE</div><h2 style={{ margin: 0 }}>{c.nome || "Cliente"}</h2></div>
            <span className="loyal-ic"><Scissors size={20} strokeWidth={1.9} /></span>
          </div>
          <div className="stamps" style={{ gridTemplateColumns: `repeat(${Math.min(5, c.meta)}, 1fr)` }}>
            {Array.from({ length: c.meta }, (_, i) => (
              <div key={i} className={"stamp" + (i < c.progresso ? " on" : "")}>{i === c.meta - 1 ? <Gift size={20} strokeWidth={1.9} /> : i < c.progresso ? <Check size={20} strokeWidth={2.4} /> : null}</div>
            ))}
          </div>
          <div className="row between">
            <span><b className="amb-l">{c.progresso}</b> / {c.meta} cortes</span>
            <span className="muted">Total: {c.cortes} cortes concluídos</span>
          </div>
          <p className="muted" style={{ marginTop: 8 }}>
            {c.meta - c.progresso === 1 ? "O seu próximo corte é GRÁTIS!" : `Faltam ${c.meta - c.progresso} cortes para o próximo corte grátis.`}
            {c.gratis > 0 && ` Já ganhou ${c.gratis} brinde(s) — fale com o barbeiro.`}
          </p>
        </div>
      )}
    </div>
  );
}
