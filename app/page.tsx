"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { supabase } from "@/lib/supabase";
import { useRealtime, useToast } from "@/lib/hooks";
import type { BarbeiroPublico, Promocao, Servico } from "@/lib/types";
import { addDays, descontoPara, eur, fmtData, fromMin, hhmm, hojeISO, isoDow, parseISO, toMin, waLink } from "@/lib/utils";
import { ArrowLeft, ArrowRight, CalendarCheck, CalendarClock, CalendarDays, Check, Clock, Gift, MapPin, MessageCircle, Scissors, Star, UserRound } from "lucide-react";
import { Empty, Estado, Field, Spinner, Toast, TopBar } from "@/components/ui";
import MenuConta from "@/components/MenuConta";
import InstalarApp from "@/components/InstalarApp";
import AuthCliente, { CompletarPerfil, NovaPalavraPasse } from "@/components/AuthCliente";
import { useCliente } from "@/lib/cliente";
import type { Profile } from "@/lib/types";
import RemarcarModal from "@/components/RemarcarModal";

interface MinhaMarcacao {
  id: string; data: string; hora_inicio: string; duracao_min: number; estado: string;
  preco: number; servico_nome: string; barbeiro_nome: string; barbeiro_id: string;
  checkin?: string | null; codigo?: string | null;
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
  const cli = useCliente();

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
        <InstalarApp />
        {cfg.whatsapp && <a className="btn sm wa-o wa-top" href={waLink(cfg.whatsapp, "Olá! ")} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={15} strokeWidth={1.9} /><span className="lbl-w">WhatsApp</span></a>}
        {cli.estado === "ok" && cli.perfil?.telefone && <MenuConta ddiPadrao={cfg.ddi_padrao || "245"} perfil={cli.perfil} onIr={setTab} onPerfil={cli.recarregar} onSair={cli.sair} show={show} />}
      </TopBar>

      <div className="banner-img">
        <Image src="/capa-barbearia.jpg" alt="Barbeiro a cortar o cabelo de um cliente na barbearia" fill priority sizes="100vw" className="cover-img" />
      </div>

      <div className={"sheet" + (tab === "marcar" || cli.estado !== "ok" ? "" : " sec")} id="reservar">
        {(tab === "marcar" || cli.estado !== "ok") && (
          <div className="shop-card">
            <span className="tag"><i />Marcações online</span>
            <h1 className="shop-name">{cfg.nome_barbearia || "Barbearia"}</h1>
            <div className="shop-meta">
              {cfg.morada && <span><MapPin size={14} strokeWidth={1.9} />{cfg.morada}</span>}
              {barbeiros[0] && <span><Clock size={14} strokeWidth={1.9} />{hhmm(barbeiros[0].hora_abertura)} – {hhmm(barbeiros[0].hora_fecho)}</span>}
            </div>
          </div>
        )}

        {cli.estado === "carregando" ? <Spinner />
        : cli.estado === "recuperar" ? <NovaPalavraPasse onFeito={cli.concluirRecuperacao} />
        : cli.estado === "sem-sessao" ? <AuthCliente ddiPadrao={cfg.ddi_padrao || "245"} />
        : !cli.perfil?.telefone ? (
          <CompletarPerfil nomeInicial={cli.perfil?.nome || (cli.sessao?.user.user_metadata?.full_name as string) || ""} ddiPadrao={cfg.ddi_padrao || "245"}
            onFeito={cli.recarregar} onSair={cli.sair} />
        ) : (
          <>
            {tab === "marcar" && <>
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
              <ProximaMarcacao onVer={() => setTab("minhas")} />
            </>}

            {tab !== "marcar" && (
              <button className="voltar" onClick={() => setTab("marcar")}><ArrowLeft size={16} strokeWidth={1.9} />Voltar a marcar</button>
            )}

            <div className="book-card">
              {loading ? <Spinner /> : tab === "marcar" ? (
                <Marcar perfil={cli.perfil} servicos={servicos} barbeiros={barbeiros} promos={promos} show={show} irMinhas={() => setTab("minhas")} />
              ) : tab === "minhas" ? (
                <Minhas show={show} />
              ) : (
                <Fidelidade />
              )}
            </div>
          </>
        )}
      </div>
      <Toast toast={toast} />
    </>
  );
}

/** Cartão "A sua próxima marcação" (da conta com sessão iniciada). */
function ProximaMarcacao({ onVer }: { onVer: () => void }) {
  const [m, setM] = useState<MinhaMarcacao | null>(null);
  useEffect(() => {
    supabase.rpc("minhas_marcacoes").then(({ data }) => {
      const hoje = hojeISO(); const agora = new Date().toTimeString().slice(0, 5);
      const lista = ((data as MinhaMarcacao[]) || []).filter((x) => x.estado === "marcado" && (x.data > hoje || (x.data === hoje && hhmm(x.hora_inicio) > agora)));
      lista.sort((a, b) => (a.data + a.hora_inicio).localeCompare(b.data + b.hora_inicio));
      setM(lista[0] ?? null);
    });
  }, []);
  if (!m) return null;
  return (
    <>
    <button className="proxima" onClick={onVer}>
      <span className="proxima-ic"><CalendarClock size={18} strokeWidth={1.9} /></span>
      <span className="proxima-t"><small>A sua próxima marcação</small><b>{m.servico_nome} · {fmtData(m.data)} às {hhmm(m.hora_inicio)}</b><em>com {m.barbeiro_nome}</em></span>
      <ArrowRight size={16} strokeWidth={1.9} />
    </button>
    {m.codigo && <div style={{ marginBottom: 16 }}><CodigoPresenca codigo={m.codigo} /></div>}
    </>
  );
}

/** Código de presença: aparece no dia da marcação; o cliente di-lo ao barbeiro no fim do corte. */
function CodigoPresenca({ codigo }: { codigo: string }) {
  return (
    <div className="codigo-box">
      <small>Código de presença (diga-o ao barbeiro no fim do corte)</small>
      <b>{codigo}</b>
    </div>
  );
}

function Marcar({ perfil, servicos, barbeiros, promos, show, irMinhas }: {
  perfil: Profile; servicos: Servico[]; barbeiros: BarbeiroPublico[]; promos: Promocao[];
  show: (t: string, erro?: boolean) => void; irMinhas: () => void;
}) {
  const [step, setStep] = useState(1);
  const [servicoId, setServicoId] = useState<string>("");
  const [barbeiroId, setBarbeiroId] = useState<string>("");
  const [data, setData] = useState<string>("");
  const [hora, setHora] = useState<string>("");
  const [nasc, setNasc] = useState("");
  const [ocupados, setOcupados] = useState<{ hora_inicio: string; duracao_min: number }[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState(false);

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
      p_nome: perfil.nome || "", p_telefone: perfil.telefone || "", p_nascimento: nasc || null,
    });
    setEnviando(false);
    if (error) { show(error.message, true); carregarOcupados(); if (/ocupado|passou/.test(error.message)) setStep(3); return; }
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
          <div className="card" style={{ marginBottom: 14 }}>
            <div className="muted" style={{ marginBottom: 2 }}>Marcação em nome de</div>
            <b>{perfil.nome}</b>
            <div className="muted"><MessageCircle size={13} strokeWidth={1.9} /> +{perfil.telefone}</div>
            <div className="muted" style={{ marginTop: 6 }}>Para alterar, abra o seu perfil no menu (ícone no topo).</div>
          </div>
          <Field label="Data de nascimento (opcional — para prendas de aniversário)"><input className="input" type="date" value={nasc} onChange={(e) => setNasc(e.target.value)} max={hojeISO()} /></Field>
          <div className="row">
            <button className="btn" onClick={() => setStep(3)}><ArrowLeft size={15} strokeWidth={1.9} />Voltar</button>
            <button className="btn primary lg right inline-cta" disabled={enviando} onClick={confirmar}>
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
            : <button className="btn primary" disabled={enviando} onClick={confirmar}>{enviando ? "A confirmar…" : "Confirmar"}</button>}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- */
function Minhas({ show }: { show: (t: string, erro?: boolean) => void }) {
  const [lista, setLista] = useState<MinhaMarcacao[] | null>(null);
  const [remarcar, setRemarcar] = useState<MinhaMarcacao | null>(null);

  const buscar = useCallback(async () => {
    const { data, error } = await supabase.rpc("minhas_marcacoes");
    if (error) { show(error.message, true); return; }
    setLista(data as MinhaMarcacao[]);
  }, [show]);

  useEffect(() => { buscar(); const i = setInterval(buscar, 20000); return () => clearInterval(i); }, [buscar]);

  async function cancelar(id: string) {
    if (!confirm("Cancelar esta marcação?")) return;
    const { error } = await supabase.rpc("cancelar_marcacao", { p_id: id });
    if (error) return show(error.message, true);
    show("Marcação cancelada.");
    buscar();
  }

  const hoje = hojeISO();
  const agora = new Date().toTimeString().slice(0, 5);
  const futura = (m: MinhaMarcacao) => m.estado === "marcado" && (m.data > hoje || (m.data === hoje && hhmm(m.hora_inicio) > agora));

  return (
    <div>
      <h2>As minhas marcações</h2>
      {lista === null ? <Spinner /> : lista.length === 0 ? (
        <Empty icone={CalendarDays} sub="Quando fizer uma marcação, aparece aqui.">Ainda não tem marcações</Empty>
      ) : (
        <div className="col">
          {lista.map((m) => (
            <div className={"card mm " + m.estado} key={m.id}>
              <div className="mm-d"><b>{hhmm(m.hora_inicio)}</b><small>{fmtData(m.data)}</small></div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row between" style={{ gap: 8 }}><b>{m.servico_nome}</b><Estado e={m.estado} /></div>
                <div className="muted"><UserRound size={13} strokeWidth={1.9} /> {m.barbeiro_nome} · {m.duracao_min} min</div>
                {m.codigo && <CodigoPresenca codigo={m.codigo} />}
                {m.checkin === "confirmada" && <div style={{ marginTop: 6 }}><span className="badge concluido"><Check size={12} strokeWidth={2.4} /> Presença confirmada</span></div>}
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
      )}
      {remarcar && <RemarcarModal m={remarcar} show={show} onClose={() => setRemarcar(null)} onDone={() => { setRemarcar(null); buscar(); }} />}
    </div>
  );
}

/* ---------------------------------------------------------------- */
function Fidelidade() {
  const [c, setC] = useState<Cartao | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    supabase.rpc("cartao_fidelidade").then(({ data, error }) => {
      if (error) { setErro(error.message); return; }
      setErro(""); setC(data as Cartao);
    });
  }, []);

  return (
    <div>
      <h2>Cartão de fidelidade</h2>
      {erro && <p className="muted" style={{ color: "var(--bad)" }}>{erro}</p>}
      {!c && !erro && <Spinner />}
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
          <p className="muted" style={{ marginTop: 8 }}>Cada corte conta quando o barbeiro confirma a sua presença com o código da marcação.</p>
        </div>
      )}
    </div>
  );
}
