import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { VAPID_PUBLIC } from "@/lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface Aviso { titulo: string; corpo: string; subs: { endpoint: string; p256dh: string; auth: string }[] }

/** Chamada pela página do cliente depois de criar uma marcação: envia o aviso push ao dono e ao barbeiro. */
export async function POST(req: Request) {
  const privada = process.env.VAPID_PRIVATE_KEY;
  if (!privada) return new NextResponse(null, { status: 204 });   // avisos ainda não configurados

  let id = "";
  try { id = String((await req.json()).id || ""); } catch { /* corpo inválido */ }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ erro: "id inválido" }, { status: 400 });

  const sb = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://murstjlutzkfdnropdlg.supabase.co",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_UpcKe1H4Vq5UonW_iPSkkw__wI7WlHn",
    { auth: { persistSession: false } },
  );
  const { data, error } = await sb.rpc("avisos_da_marcacao", { p_id: id });
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  const aviso = data as Aviso | null;
  if (!aviso || aviso.subs.length === 0) return NextResponse.json({ enviados: 0 });

  const mod = await import("web-push");   // pacote CommonJS: o "default" é o módulo
  const webpush = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:avisos@barbearia.app", VAPID_PUBLIC, privada);
  const payload = JSON.stringify({ titulo: aviso.titulo, corpo: aviso.corpo, url: "/entrar" });
  const r = await Promise.allSettled(
    aviso.subs.map((s) => webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: "high" })),
  );
  return NextResponse.json({ enviados: r.filter((x) => x.status === "fulfilled").length, falhas: r.filter((x) => x.status === "rejected").length });
}
