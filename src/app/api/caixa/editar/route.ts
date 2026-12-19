import { NextResponse } from "next/server";
import { conferirPagamentos, editarVendaSchema, formaResumo } from "@/lib/caixa/editar";
import { AcessoNegado, admin, exigirEquipe } from "@/lib/equipe/admin";
import { createClient, supabaseConfigurado } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

class Recusado extends Error {}

/** Edita detalhes de uma venda já registrada: forma de pagamento, pago, cliente, telefone e observação. */
export async function PATCH(req: Request) {
  try {
    if (!supabaseConfigurado()) return NextResponse.json({ ok: true });
    const operador = await exigirEquipe();
    const [{ data: podeCancelar }, { data: podeFin }] = await Promise.all([createClient().rpc("pode", { p: "cancelar" }), createClient().rpc("pode", { p: "financeiro" })]);
    if (!podeCancelar && !podeFin) throw new AcessoNegado("Você não tem permissão para editar vendas.");

    const corpo = editarVendaSchema.safeParse(await req.json());
    if (!corpo.success) throw new Recusado(corpo.error.issues[0]?.message ?? "Dados inválidos");
    const e = corpo.data;
    const sb = admin();
    const { data: o } = await sb.from("orders").select("id,numero,total,forma_pagamento,pago,status,observacao").eq("id", e.id).single();
    if (!o) throw new Recusado("Pedido não encontrado.");
    if (o.status === "cancelado") throw new Recusado("Pedido cancelado não pode ser editado.");
    const online = ["pix_online", "cartao_online", "ifood"].includes(o.forma_pagamento);
    if (online && (e.pagamentos || e.pago === false)) throw new Recusado("Pagamento online não pode ser alterado por aqui.");

    const mudar: Record<string, unknown> = { operador, updated_at: new Date().toISOString() };
    if (e.cliente !== undefined) mudar.cliente_nome = e.cliente || null;
    if (e.telefone !== undefined) mudar.cliente_telefone = e.telefone || null;
    if (e.observacao !== undefined) mudar.observacao = e.observacao || null;

    const pago = e.pago ?? o.pago;
    if (!online && (e.pagamentos || e.pago !== undefined)) {
      const pagamentos = e.pagamentos ?? [{ metodo: (["dinheiro", "pix", "debito", "credito"].includes(o.forma_pagamento) ? o.forma_pagamento : "dinheiro") as "dinheiro", valor: Number(o.total) }];
      const erro = conferirPagamentos(pagamentos, Number(o.total));
      if (erro) throw new Recusado(erro);
      mudar.forma_pagamento = formaResumo(pagamentos);
      mudar.pago = pago;
      if (mudar.forma_pagamento !== "dinheiro") mudar.troco_para = null;
      // Refaz os registros de pagamento manuais (os do Mercado Pago ficam intactos).
      const { error: d } = await sb.from("payments").delete().eq("order_id", o.id).or("provedor.is.null,provedor.neq.mercadopago");
      if (d) throw new Error(d.message);
      if (pago) {
        const { error: i } = await sb.from("payments").insert(pagamentos.map((p) => ({ order_id: o.id, metodo: p.metodo, valor: p.valor, provedor: "manual", status: "approved", dados: { editado_por: operador, motivo: e.motivo ?? null } })));
        if (i) throw new Error(i.message);
      }
    } else if (online && e.pago !== undefined) mudar.pago = pago;

    const { data: novo, error } = await sb.from("orders").update(mudar).eq("id", o.id).select("id,numero,forma_pagamento,pago,cliente_nome,cliente_telefone,observacao,troco_para").single();
    if (error) throw new Error(error.message);
    // Motivo da correção no histórico (a linha é criada pelo gatilho do banco; se a tabela não existir, segue).
    if (e.motivo) {
      const { data: h } = await sb.from("pedido_historico").select("id").eq("order_id", o.id).order("criado_em", { ascending: false }).limit(1).maybeSingle();
      if (h) await sb.from("pedido_historico").update({ motivo: e.motivo }).eq("id", h.id);
    }
    return NextResponse.json({ ok: true, pedido: novo });
  } catch (e) {
    if (e instanceof AcessoNegado) return NextResponse.json({ erro: e.message }, { status: 403 });
    if (e instanceof Recusado) return NextResponse.json({ erro: e.message }, { status: 422 });
    console.error("[caixa/editar]", e);
    return NextResponse.json({ erro: "Não foi possível salvar a alteração. Tente de novo." }, { status: 500 });
  }
}
