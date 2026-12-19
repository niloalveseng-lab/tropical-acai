import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { VAPID_PUBLICA } from "./chave";

export type Aviso = { titulo: string; corpo: string; url?: string; tag?: string };

/** Envia uma notificação para os aparelhos da equipe (todos, ou só os de um usuário). Nunca lança erro. */
export async function notificarEquipe(aviso: Aviso, soUsuario?: string): Promise<{ enviados: number; falhas: number; configurado: boolean }> {
  const privada = process.env.VAPID_PRIVATE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!privada || !url || !chave) return { enviados: 0, falhas: 0, configurado: false };
  try {
    webpush.setVapidDetails("mailto:contato@otropicalacai.com.br", VAPID_PUBLICA, privada);
    const sb = createClient(url, chave, { auth: { persistSession: false } });
    let q = sb.from("push_inscricoes").select("id,endpoint,p256dh,auth");
    if (soUsuario) q = q.eq("user_id", soUsuario);
    const { data } = await q;
    if (!data?.length) return { enviados: 0, falhas: 0, configurado: true };
    const carga = JSON.stringify(aviso);
    let enviados = 0, falhas = 0;
    const mortos: string[] = [];
    await Promise.all(data.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, { TTL: 600, urgency: "high", topic: aviso.tag?.slice(0, 32) });
        enviados++;
      } catch (e) {
        falhas++;
        const st = (e as { statusCode?: number }).statusCode;
        if (st === 404 || st === 410) mortos.push(s.id); // aparelho desinstalou ou trocou de inscrição
      }
    }));
    if (mortos.length) await sb.from("push_inscricoes").delete().in("id", mortos);
    return { enviados, falhas, configurado: true };
  } catch (e) {
    console.error("[push]", e);
    return { enviados: 0, falhas: 1, configurado: true };
  }
}

/** Aviso de pedido novo, com limite de tempo para não atrasar a resposta ao cliente. */
export async function avisarPedidoNovo(p: { numero: number; nome?: string | null; total: number; tipo?: string }) {
  const tipo = p.tipo === "entrega" ? "Entrega" : p.tipo === "retirada" ? "Retirada" : "Pedido";
  const corpo = `${tipo} · ${p.nome || "Cliente"} · R$ ${Number(p.total).toFixed(2).replace(".", ",")}`;
  await Promise.race([
    notificarEquipe({ titulo: `🍧 Pedido novo #${p.numero}`, corpo, url: "/balcao", tag: `pedido-${p.numero}` }),
    new Promise((r) => setTimeout(r, 4000)),
  ]);
}
