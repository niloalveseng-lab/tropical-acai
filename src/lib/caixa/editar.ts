import { z } from "zod";

/** Formas que podem ser escolhidas ao editar uma venda (pagamento online não se altera aqui). */
export const FORMAS_EDITAVEIS = ["dinheiro", "pix", "debito", "credito"] as const;
export type FormaEditavel = (typeof FORMAS_EDITAVEIS)[number];

export const editarVendaSchema = z.object({
  id: z.string().uuid(),
  cliente: z.string().trim().max(60).optional(),
  telefone: z.string().trim().max(20).optional(),
  observacao: z.string().trim().max(300).optional(),
  pago: z.boolean().optional(),
  /** Uma ou mais formas com valor. A soma precisa bater com o total do pedido. */
  pagamentos: z.array(z.object({ metodo: z.enum(FORMAS_EDITAVEIS), valor: z.number().positive().max(100000) })).min(1).max(4).optional(),
  motivo: z.string().trim().max(200).optional(),
});
export type EditarVenda = z.infer<typeof editarVendaSchema>;

const c2 = (v: number) => Math.round(v * 100) / 100;

/** Confere se os pagamentos fecham o total. Devolve a mensagem de erro ou null. */
export function conferirPagamentos(pagamentos: { valor: number }[], total: number): string | null {
  const soma = c2(pagamentos.reduce((s, p) => s + p.valor, 0));
  if (Math.abs(soma - c2(total)) > 0.009) return `As formas somam ${soma.toFixed(2).replace(".", ",")}, mas o pedido é de ${c2(total).toFixed(2).replace(".", ",")}.`;
  return null;
}

/** Nome gravado em orders.forma_pagamento: a forma única, ou "misto". */
export const formaResumo = (pagamentos: { metodo: string }[]) => (new Set(pagamentos.map((p) => p.metodo)).size > 1 ? "misto" : pagamentos[0].metodo);
