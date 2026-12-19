import type { SupabaseClient } from "@supabase/supabase-js";

/** Formato da venda em aberto usado pelo caixa. */
export type VendaAbertaBanco = {
  id: string; criadaEm: number; itens: unknown[]; cliente: string; paraPreparo: boolean;
  canal: "balcao" | "whatsapp" | "ifood"; tipo: "balcao" | "retirada" | "entrega"; telefone: string; entrega: unknown; obs: string; total: number;
};
type Linha = { id: string; cliente: string; itens: unknown[]; ajustes: Record<string, unknown>; total: number; ordem: number; criada_em: string };

const daLinha = (r: Linha): VendaAbertaBanco => ({
  id: r.id, criadaEm: Date.parse(r.criada_em), itens: r.itens ?? [], cliente: r.cliente ?? "", total: Number(r.total) || 0,
  paraPreparo: !!r.ajustes?.paraPreparo, canal: (r.ajustes?.canal as "balcao") ?? "balcao", tipo: (r.ajustes?.tipo as "balcao") ?? "balcao",
  telefone: (r.ajustes?.telefone as string) ?? "", entrega: r.ajustes?.entrega ?? null, obs: (r.ajustes?.obs as string) ?? "",
});
const paraLinha = (v: VendaAbertaBanco, ordem: number) => ({
  id: v.id, cliente: v.cliente, itens: v.itens, total: v.total, ordem, criada_em: new Date(v.criadaEm).toISOString(), atualizada_em: new Date().toISOString(),
  ajustes: { paraPreparo: v.paraPreparo, canal: v.canal, tipo: v.tipo, telefone: v.telefone, entrega: v.entrega, obs: v.obs },
});

/** Lista as vendas em aberto. Devolve null se a tabela ainda não existe ou não há acesso (o caixa usa o navegador). */
export async function listarAbertas(sb: SupabaseClient): Promise<VendaAbertaBanco[] | null> {
  const { data, error } = await sb.from("vendas_abertas").select("id,cliente,itens,ajustes,total,ordem,criada_em").order("ordem");
  if (error) return null;
  return (data as Linha[]).map(daLinha);
}
export async function gravarAberta(sb: SupabaseClient, v: VendaAbertaBanco, ordem: number) {
  const { error } = await sb.from("vendas_abertas").upsert(paraLinha(v, ordem));
  if (error) throw new Error(error.message);
}
export async function apagarAberta(sb: SupabaseClient, id: string) {
  const { error } = await sb.from("vendas_abertas").delete().eq("id", id);
  if (error) throw new Error(error.message);
}
/** Grava a nova ordem da fila (posição = índice). */
export async function reordenarAbertas(sb: SupabaseClient, ids: string[]) {
  const r = await Promise.all(ids.map((id, i) => sb.from("vendas_abertas").update({ ordem: i + 1 }).eq("id", id)));
  const e = r.find((x) => x.error); if (e?.error) throw new Error(e.error.message);
}
