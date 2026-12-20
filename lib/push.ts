import { supabase } from "@/lib/supabase";

// Chave pública (pode ser pública); a chave privada fica só no servidor (VAPID_PRIVATE_KEY).
export const VAPID_PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "BHU8qtRuB3aKumnjgmJpLhOJgVxfXYBTdgIvywu1oPkAD4xSfmKJ8XqDBx_ZASfs21W1KMWVi0dbReuW5Iu0S9I";

const base64ParaBytes = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export const pushSuportado = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function registo() {
  return (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
}

export async function avisosAtivos(): Promise<boolean> {
  if (!pushSuportado() || Notification.permission !== "granted") return false;
  const sub = await (await registo()).pushManager.getSubscription();
  return !!sub;
}

export async function ativarAvisos(): Promise<void> {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Permissão negada. Ative as notificações nas definições do telemóvel.");
  const reg = await registo();
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ParaBytes(VAPID_PUBLIC) }));
  const j = sub.toJSON();
  const { data: s } = await supabase.auth.getSession();
  if (!s.session || !j.endpoint || !j.keys) throw new Error("Sessão inválida.");
  const { error } = await supabase.from("push_subs").upsert(
    { user_id: s.session.user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: "endpoint" });
  if (error) throw new Error(error.message);
}

export async function desativarAvisos(): Promise<void> {
  const sub = await (await registo()).pushManager.getSubscription();
  if (!sub) return;
  await supabase.from("push_subs").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe();
}
