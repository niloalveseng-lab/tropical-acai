import { NextResponse } from "next/server";
import { AcessoNegado, exigirEquipe } from "@/lib/equipe/admin";
import { notificarEquipe } from "@/lib/push/enviar";

export const dynamic = "force-dynamic";

/** Manda uma notificação de teste para os aparelhos de quem pediu. */
export async function POST() {
  try {
    const eu = await exigirEquipe();
    const r = await notificarEquipe({ titulo: "🔔 Teste do Balcão", corpo: "As notificações de pedido novo estão funcionando neste aparelho.", url: "/balcao", tag: "teste" }, eu);
    if (!r.configurado) return NextResponse.json({ erro: "Falta a chave VAPID_PRIVATE_KEY na Vercel." }, { status: 503 });
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof AcessoNegado) return NextResponse.json({ erro: e.message }, { status: 403 });
    return NextResponse.json({ erro: "Não foi possível enviar o teste." }, { status: 500 });
  }
}
