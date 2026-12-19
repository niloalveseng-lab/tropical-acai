"use client";
import { useEffect, useState } from "react";
import { VAPID_PUBLICA } from "@/lib/push/chave";
import { supabaseNavegador } from "@/lib/supabase/client";

type Estado = "carregando" | "sem_suporte" | "iphone_instalar" | "bloqueado" | "desligado" | "ligado" | "erro";

const base64ParaBytes = (b: string) => {
  const p = "=".repeat((4 - (b.length % 4)) % 4);
  const raw = atob((b + p).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const ehIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const instalado = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const nomeAparelho = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Android" : /Windows/.test(u) ? "Windows" : /Mac/.test(u) ? "Mac" : "Navegador"; };

/** Liga as notificações de pedido novo neste aparelho (funcionam com o app fechado). */
export default function Notificacoes({ compacto }: { compacto?: boolean }) {
  const [estado, setEstado] = useState<Estado>("carregando");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setEstado(ehIphone() && !instalado() ? "iphone_instalar" : "sem_suporte");
      if (Notification.permission === "denied") return setEstado("bloqueado");
      const reg = await navigator.serviceWorker.register("/sw-balcao.js", { scope: "/balcao" });
      const sub = await reg.pushManager.getSubscription();
      setEstado(sub && Notification.permission === "granted" ? "ligado" : "desligado");
      if (sub) gravar(sub).catch(() => {}); // renova o registro no servidor
    })().catch(() => setEstado("erro"));
  }, []);

  async function gravar(sub: PushSubscription) {
    const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
    const { error } = await supabaseNavegador().from("push_inscricoes").upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, aparelho: nomeAparelho(), usado_em: new Date().toISOString() }, { onConflict: "endpoint" });
    if (error) throw new Error(error.message.includes("push_inscricoes") ? "Falta rodar o SQL das notificações no Supabase." : error.message);
  }

  async function ligar() {
    setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setEstado(perm === "denied" ? "bloqueado" : "desligado");
      const reg = await navigator.serviceWorker.register("/sw-balcao.js", { scope: "/balcao" });
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ParaBytes(VAPID_PUBLICA) }));
      await gravar(sub);
      setEstado("ligado");
      await testar();
    } catch (e) { setEstado("erro"); setMsg((e as Error).message); }
  }
  async function desligar() {
    const reg = await navigator.serviceWorker.getRegistration("/balcao");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) { await supabaseNavegador().from("push_inscricoes").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe(); }
    setEstado("desligado"); setMsg("");
  }
  async function testar() {
    const r = await fetch("/api/push/teste", { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? (j.enviados ? "Teste enviado — a notificação deve aparecer em segundos." : "Nenhum aparelho registrado ainda.") : (j.erro ?? "Falha no teste."));
  }

  const caixa = "rounded-2xl border border-roxo/10 bg-white p-4 text-sm text-roxo shadow-sm";
  if (estado === "carregando") return null;
  if (estado === "ligado") return compacto ? null : (
    <div className={caixa}>
      <p className="font-bold text-emerald-700">✓ Notificações ligadas neste aparelho</p>
      <p className="mt-1 text-roxo/60">Pedidos novos avisam mesmo com o app fechado ou a tela bloqueada.</p>
      <div className="mt-3 flex gap-2"><button onClick={testar} className="rounded-xl bg-roxo/10 px-3 py-2 font-bold">Enviar teste</button><button onClick={desligar} className="rounded-xl px-3 py-2 font-bold text-red-700">Desligar</button></div>
      {msg && <p className="mt-2 text-xs font-semibold text-roxo/70">{msg}</p>}
    </div>
  );
  return (
    <div className={`${caixa} ${compacto ? "mt-4 border-amber-200 bg-amber-50" : ""}`}>
      {estado === "iphone_instalar" ? <>
        <p className="font-bold">📲 Para receber pedidos com o app fechado no iPhone</p>
        <p className="mt-1 text-roxo/70">Toque em <b>Compartilhar</b> (quadrado com seta) → <b>Adicionar à Tela de Início</b>. Depois abra o Balcão pelo ícone e ative aqui. Precisa do iOS 16.4 ou mais novo.</p>
      </> : estado === "bloqueado" ? <>
        <p className="font-bold">🔕 Notificações bloqueadas neste aparelho</p>
        <p className="mt-1 text-roxo/70">Libere nas configurações do navegador (ícone de cadeado ao lado do endereço → Notificações → Permitir) e recarregue a página.</p>
      </> : estado === "sem_suporte" ? <>
        <p className="font-bold">Este navegador não recebe notificações</p>
        <p className="mt-1 text-roxo/70">Use o Chrome no Android ou no computador.</p>
      </> : <>
        <p className="font-bold">🔔 Receba pedidos mesmo com o app fechado</p>
        <p className="mt-1 text-roxo/70">Ative uma vez neste aparelho. Cada pedido novo chega como notificação, com som, mesmo com a tela bloqueada.</p>
        <button onClick={ligar} className="mt-3 rounded-xl bg-roxo px-4 py-2.5 font-bold text-white">Ativar notificações</button>
      </>}
      {msg && <p className="mt-2 text-xs font-semibold text-red-700">{msg}</p>}
    </div>
  );
}
