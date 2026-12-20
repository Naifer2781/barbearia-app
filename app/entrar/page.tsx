"use client";
import { ArrowLeft, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Field, Logo } from "@/components/ui";

export default function Entrar() {
  const router = useRouter();
  const [modo, setModo] = useState<"entrar" | "criar">("entrar");
  const [nome, setNome] = useState("");
  const [tel, setTel] = useState("");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [msg, setMsg] = useState<{ t: string; erro: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ver, setVer] = useState(false);
  const [pendente, setPendente] = useState(false);
  const [convite, setConvite] = useState("");
  const [conviteNome, setConviteNome] = useState<string | null>(null);   // barbeiro a que o código pertence

  async function destino() {
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) return;
    const { data } = await supabase.from("profiles").select("role").eq("id", s.session.user.id).maybeSingle();
    if (data?.role === "owner") router.replace("/dono");
    else if (data?.role === "barbeiro") router.replace("/barbeiro");
    else if (data?.role === "cliente") router.replace("/");   // clientes usam a página principal
    else setPendente(true);
  }
  useEffect(() => { destino(); /* eslint-disable-next-line */ }, []);
  useEffect(() => {   // link de convite: /entrar?convite=CODIGO abre logo o "Criar conta"
    const c = new URLSearchParams(window.location.search).get("convite");
    if (c) { setConvite(c.toUpperCase()); setModo("criar"); }
  }, []);
  useEffect(() => {
    const limpo = convite.replace(/\s/g, "");
    if (limpo.length < 6) { setConviteNome(null); return; }
    let vivo = true;
    supabase.rpc("validar_convite", { p_codigo: limpo }).then(({ data }) => {
      if (!vivo) return;
      setConviteNome((data as string | null) ?? null);
      if (data) setNome((n) => n || (data as string));
    });
    return () => { vivo = false; };
  }, [convite]);

  async function submeter(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    if (modo === "entrar") {
      const { error } = await supabase.auth.signInWithPassword({ email, password: pass });
      if (error) setMsg({ t: error.message === "Invalid login credentials" ? "Email ou palavra-passe incorretos." : error.message, erro: true });
      else await destino();
    } else {
      if (nome.trim().length < 3) { setMsg({ t: "Indique o seu nome completo.", erro: true }); setBusy(false); return; }
      if (tel.replace(/\D/g, "").length < 9) { setMsg({ t: "Indique um número de telemóvel (WhatsApp) válido.", erro: true }); setBusy(false); return; }
      const codigo = convite.replace(/\s/g, "").toUpperCase();
      if (codigo) {
        const { data: ok } = await supabase.rpc("validar_convite", { p_codigo: codigo });
        if (!ok) { setMsg({ t: "Código de convite inválido ou já utilizado. Peça um novo ao dono.", erro: true }); setBusy(false); return; }
      }
      const { data, error } = await supabase.auth.signUp({
        email, password: pass,
        options: { data: { nome: nome.trim(), telefone: tel.trim(), tipo: "equipa", ...(codigo ? { convite: codigo } : {}) } },
      });
      if (error) setMsg({ t: error.message, erro: true });
      else if (!data.session) setMsg({ t: "Conta criada! Confirme o seu email (se pedido) e depois entre.", erro: false });
      else await destino();
    }
    setBusy(false);
  }

  return (
    <div className="container narrow" style={{ paddingTop: 48 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/hero.svg" alt="" className="login-art" />
      <div className="brand" style={{ marginBottom: 20 }}><Logo /><div className="bt"><span>Acesso da equipa</span></div></div>
      {pendente ? (
        <div className="card hl">
          <h2>À espera de aprovação</h2>
          <p className="muted">A sua conta foi criada, mas ainda não está associada a um barbeiro. Peça ao dono para a ativar em <b>Equipa</b>.</p>
          <div className="sp" />
          <div className="row">
            <button className="btn" onClick={destino}>Verificar novamente</button>
            <button className="btn" onClick={async () => { await supabase.auth.signOut(); setPendente(false); }}>Sair</button>
          </div>
        </div>
      ) : (
        <form className="card" onSubmit={submeter}>
          <div className="tabs" style={{ paddingTop: 0 }}>
            <button type="button" className={"tab" + (modo === "entrar" ? " on" : "")} onClick={() => setModo("entrar")}>Entrar</button>
            <button type="button" className={"tab" + (modo === "criar" ? " on" : "")} onClick={() => setModo("criar")}>Criar conta</button>
          </div>
          {modo === "criar" && (
            <>
              <Field label="Código de convite (se o dono lhe enviou um)">
                <input className="input" value={convite} onChange={(e) => setConvite(e.target.value.toUpperCase())} placeholder="Ex.: K7M2QX" maxLength={8} autoCapitalize="characters" style={{ letterSpacing: ".15em", fontWeight: 600 }} />
              </Field>
              {conviteNome && <p className="convite-ok"><Check size={14} strokeWidth={2.2} style={{ flex: "0 0 auto" }} /><span>Convite válido para <b>{conviteNome}</b>. Ao criar a conta ficas logo com acesso.</span></p>}
              {convite.replace(/\s/g, "").length >= 6 && conviteNome === null && <p className="muted" style={{ color: "var(--bad)", marginBottom: 10 }}>Código inválido ou já utilizado.</p>}
              <Field label="Nome completo"><input className="input" required value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" /></Field>
              <Field label="Telemóvel (WhatsApp)"><input className="input" required value={tel} onChange={(e) => setTel(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="Ex.: 77 123 45 67" /></Field>
            </>
          )}
          <Field label="Email"><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
          <Field label="Palavra-passe">
            <div className="pw">
              <input className="input" type={ver ? "text" : "password"} required minLength={6} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete={modo === "entrar" ? "current-password" : "new-password"} />
              <button type="button" onClick={() => setVer((v) => !v)} aria-label={ver ? "Ocultar palavra-passe" : "Mostrar palavra-passe"} aria-pressed={ver} title={ver ? "Ocultar palavra-passe" : "Mostrar palavra-passe"}>
                {ver ? (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /><path d="M1 1l22 22" /></svg>
                ) : (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
                )}
              </button>
            </div>
          </Field>
          {msg && <p style={{ color: msg.erro ? "var(--bad)" : "var(--ok)", marginBottom: 12 }}>{msg.t}</p>}
          <button className="btn primary block" disabled={busy}>{busy ? "Aguarde…" : modo === "entrar" ? "Entrar" : "Criar conta"}</button>
          {modo === "criar" && <p className="muted" style={{ marginTop: 10 }}>A primeira conta criada torna-se o Dono. Quem usa um código de convite fica logo ligado ao seu barbeiro; sem código, a conta fica pendente até o dono a associar.</p>}
        </form>
      )}
      <p style={{ marginTop: 18 }}><a href="/" className="back"><ArrowLeft size={15} strokeWidth={1.9} />Voltar à app de marcações</a></p>
    </div>
  );
}
