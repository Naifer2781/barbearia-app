"use client";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import type { Profile } from "./types";

export type EstadoCliente = "carregando" | "sem-sessao" | "recuperar" | "ok";

/** Sessão e perfil do cliente (conta obrigatória para marcar). */
export function useCliente() {
  const [estado, setEstado] = useState<EstadoCliente>("carregando");
  const [sessao, setSessao] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Profile | null>(null);

  const carregarPerfil = useCallback(async (s: Session | null) => {
    if (!s) { setPerfil(null); return; }
    const { data } = await supabase.from("profiles").select("*").eq("id", s.user.id).maybeSingle();
    setPerfil((data as Profile) ?? null);
  }, []);

  useEffect(() => {
    let vivo = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!vivo) return;
      setSessao(data.session);
      await carregarPerfil(data.session);
      if (vivo) setEstado(data.session ? "ok" : "sem-sessao");
    });
    const { data: sub } = supabase.auth.onAuthStateChange(async (ev, s) => {
      if (!vivo) return;
      setSessao(s);
      if (ev === "PASSWORD_RECOVERY") { setEstado("recuperar"); return; }
      if (ev === "SIGNED_OUT") { setPerfil(null); setEstado("sem-sessao"); return; }
      if (ev === "SIGNED_IN" || ev === "TOKEN_REFRESHED" || ev === "USER_UPDATED") {
        // adiar a chamada à base de dados para fora do callback do Auth
        setTimeout(async () => { await carregarPerfil(s); if (vivo) setEstado((e) => (e === "recuperar" ? e : s ? "ok" : "sem-sessao")); }, 0);
      }
    });
    return () => { vivo = false; sub.subscription.unsubscribe(); };
  }, [carregarPerfil]);

  const recarregar = useCallback(() => carregarPerfil(sessao), [carregarPerfil, sessao]);
  const sair = useCallback(async () => { await supabase.auth.signOut(); }, []);
  return { estado, sessao, perfil, recarregar, sair, concluirRecuperacao: () => setEstado("ok") };
}
