"use client";
import { useState } from "react";
import { ArrowLeft, Check, Eye, EyeOff, KeyRound, Mail } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { telefoneFinal, telefoneValido, telInicial, TelValue } from "@/lib/ddi";
import { Field } from "./ui";
import TelefoneInput from "./TelefoneInput";

type Modo = "entrar" | "criar" | "esqueci";
type Msg = { t: string; erro: boolean } | null;

const traduzir = (m: string) =>
  /invalid login credentials/i.test(m) ? "Email ou palavra-passe incorretos."
  : /already registered|already been registered/i.test(m) ? "Já existe uma conta com este email. Entre ou recupere a palavra-passe."
  : /email not confirmed/i.test(m) ? "Confirme o seu email (link enviado para a sua caixa de correio) e depois entre."
  : /password should be at least/i.test(m) ? "A palavra-passe tem de ter pelo menos 6 caracteres."
  : /rate limit|too many/i.test(m) ? "Demasiadas tentativas. Aguarde um pouco e tente outra vez."
  : /provider is not enabled|unsupported provider/i.test(m) ? "O login com Google ainda não está ativo."
  : m;

/** Entrada obrigatória do cliente: email e palavra-passe, ou Google. */
export default function AuthCliente({ ddiPadrao }: { ddiPadrao: string }) {
  const [modo, setModo] = useState<Modo>("entrar");
  const [nome, setNome] = useState("");
  const [tel, setTel] = useState<TelValue>(() => telInicial(ddiPadrao));
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [ver, setVer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  async function submeter(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null); setBusy(true);
    try {
      if (modo === "entrar") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pass });
        if (error) setMsg({ t: traduzir(error.message), erro: true });
      } else if (modo === "criar") {
        if (nome.trim().length < 2) return setMsg({ t: "Indique o seu nome.", erro: true });
        if (!telefoneValido(tel)) return setMsg({ t: "Indique o indicativo e o número de WhatsApp.", erro: true });
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(), password: pass,
          options: { data: { nome: nome.trim(), telefone: telefoneFinal(tel), tipo: "cliente" } },
        });
        if (error) setMsg({ t: traduzir(error.message), erro: true });
        else if (!data.session) setMsg({ t: "Conta criada! Enviámos um link de confirmação para o seu email. Confirme e depois entre.", erro: false });
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
        if (error) setMsg({ t: traduzir(error.message), erro: true });
        else setMsg({ t: "Se existir uma conta com este email, enviámos um link para definir uma nova palavra-passe.", erro: false });
      }
    } finally { setBusy(false); }
  }

  async function google() {
    setMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } });
    if (error) setMsg({ t: traduzir(error.message), erro: true });
  }

  return (
    <div className="card auth-card">
      {modo !== "esqueci" ? (
        <>
          <h2 style={{ marginBottom: 4 }}>{modo === "entrar" ? "Entre para marcar" : "Crie a sua conta"}</h2>
          <p className="muted" style={{ marginBottom: 14 }}>
            {modo === "entrar" ? "Marque os seus cortes e acompanhe as suas marcações e o cartão de fidelidade." : "Leva menos de um minuto."}
          </p>
          <button type="button" className="btn block google" onClick={google}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.4 12 2.4 6.9 2.4 2.8 6.5 2.8 11.6S6.9 20.8 12 20.8c5.2 0 8.8-3.7 8.8-8.8 0-.6-.1-1-.2-1.8H12z"/></svg>
            Continuar com o Google
          </button>
          <div className="ou"><span>ou com o email</span></div>
        </>
      ) : (
        <>
          <button type="button" className="voltar" style={{ margin: 0 }} onClick={() => { setModo("entrar"); setMsg(null); }}><ArrowLeft size={16} strokeWidth={1.9} />Voltar</button>
          <h2 style={{ margin: "6px 0 4px" }}>Recuperar palavra-passe</h2>
          <p className="muted" style={{ marginBottom: 14 }}>Indique o seu email e enviamos um link para definir uma nova.</p>
        </>
      )}
      <form onSubmit={submeter}>
        {modo === "criar" && (
          <>
            <Field label="Nome completo"><input className="input" required value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" /></Field>
            <TelefoneInput label="WhatsApp (indicativo + número)" value={tel} onChange={setTel} />
          </>
        )}
        <Field label="Email"><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" /></Field>
        {modo !== "esqueci" && (
          <Field label="Palavra-passe">
            <div className="pw">
              <input className="input" type={ver ? "text" : "password"} required minLength={6} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete={modo === "entrar" ? "current-password" : "new-password"} />
              <button type="button" onClick={() => setVer((v) => !v)} aria-label={ver ? "Ocultar palavra-passe" : "Mostrar palavra-passe"}>
                {ver ? <EyeOff size={20} strokeWidth={1.9} /> : <Eye size={20} strokeWidth={1.9} />}
              </button>
            </div>
          </Field>
        )}
        {msg && <p style={{ color: msg.erro ? "var(--bad)" : "var(--ok)", marginBottom: 12, fontSize: ".88rem" }}>{msg.t}</p>}
        <button className="btn primary block" disabled={busy}>
          {busy ? "Aguarde…" : modo === "entrar" ? "Entrar" : modo === "criar" ? "Criar conta" : <><Mail size={15} strokeWidth={1.9} />Enviar link</>}
        </button>
      </form>
      {modo === "entrar" && <button type="button" className="link" onClick={() => { setModo("esqueci"); setMsg(null); }}>Esqueci-me da palavra-passe</button>}
      {modo !== "esqueci" && (
        <p className="muted" style={{ marginTop: 14, textAlign: "center" }}>
          {modo === "entrar" ? "Ainda não tem conta? " : "Já tem conta? "}
          <button type="button" className="link inline" onClick={() => { setModo(modo === "entrar" ? "criar" : "entrar"); setMsg(null); }}>
            {modo === "entrar" ? "Criar conta" : "Entrar"}
          </button>
        </p>
      )}
    </div>
  );
}

/** Quem entrou com o Google (ou tem o perfil incompleto) tem de indicar o WhatsApp antes de marcar. */
export function CompletarPerfil({ nomeInicial, ddiPadrao, onFeito, onSair }: { nomeInicial: string; ddiPadrao: string; onFeito: () => void; onSair: () => void }) {
  const [nome, setNome] = useState(nomeInicial);
  const [tel, setTel] = useState<TelValue>(() => telInicial(ddiPadrao));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (nome.trim().length < 2) return setMsg("Indique o seu nome.");
    if (!telefoneValido(tel)) return setMsg("Indique o indicativo e o número de WhatsApp.");
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("atualizar_perfil", { p_nome: nome.trim(), p_telefone: telefoneFinal(tel) });
    setBusy(false);
    if (error) return setMsg(error.message);
    onFeito();
  }
  return (
    <form className="card auth-card" onSubmit={guardar}>
      <span className="ei ok" style={{ width: 40, height: 40 }}><Check size={18} strokeWidth={2.2} /></span>
      <h2 style={{ marginBottom: 4 }}>Falta só um passo</h2>
      <p className="muted" style={{ marginBottom: 14 }}>Precisamos do seu WhatsApp para lhe enviar lembretes das marcações.</p>
      <Field label="Nome completo"><input className="input" required value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" /></Field>
      <TelefoneInput label="WhatsApp (indicativo + número)" value={tel} onChange={setTel} />
      {msg && <p style={{ color: "var(--bad)", marginBottom: 12, fontSize: ".88rem" }}>{msg}</p>}
      <button className="btn primary block" disabled={busy}>{busy ? "A guardar…" : "Continuar"}</button>
      <button type="button" className="link" onClick={onSair}>Sair</button>
    </form>
  );
}

/** Depois do link de recuperação: definir nova palavra-passe. */
export function NovaPalavraPasse({ onFeito }: { onFeito: () => void }) {
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const { error } = await supabase.auth.updateUser({ password: pass });
    setBusy(false);
    if (error) return setMsg(traduzir(error.message));
    onFeito();
  }
  return (
    <form className="card auth-card" onSubmit={guardar}>
      <span className="ei" style={{ width: 40, height: 40 }}><KeyRound size={18} strokeWidth={1.9} /></span>
      <h2 style={{ marginBottom: 4 }}>Nova palavra-passe</h2>
      <p className="muted" style={{ marginBottom: 14 }}>Escolha a nova palavra-passe da sua conta.</p>
      <Field label="Nova palavra-passe"><input className="input" type="password" required minLength={6} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" /></Field>
      {msg && <p style={{ color: "var(--bad)", marginBottom: 12, fontSize: ".88rem" }}>{msg}</p>}
      <button className="btn primary block" disabled={busy}>{busy ? "A guardar…" : "Guardar e entrar"}</button>
    </form>
  );
}
