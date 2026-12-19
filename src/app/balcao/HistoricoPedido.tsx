"use client";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { brl, PAGAMENTO } from "@/lib/pedidos/comanda";

type Registro = { id: number; acao: string; antes: Record<string, unknown>; depois: Record<string, unknown>; motivo: string | null; por_nome: string | null; criado_em: string };

const CAMPO: Record<string, string> = { forma_pagamento: "Pagamento", pago: "Situação", total: "Total", cliente_nome: "Cliente", cliente_telefone: "Telefone", observacao: "Observação", troco_para: "Troco para", status: "Status" };
const ACAO: Record<string, string> = { edicao: "Editou", cancelamento: "Cancelou", reabertura: "Reabriu" };

function valor(campo: string, v: unknown): string {
  if (v == null || v === "") return "—";
  if (campo === "forma_pagamento") return PAGAMENTO[String(v)] ?? String(v);
  if (campo === "pago") return v ? "pago" : "a receber";
  if (campo === "total" || campo === "troco_para") return brl(Number(v));
  return String(v);
}
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Fortaleza" });

/** Lista as alterações feitas no pedido (some se ainda não houver nenhuma). */
export default function HistoricoPedido({ id, versao }: { id: string; versao: string }) {
  const [lista, setLista] = useState<Registro[]>([]);
  useEffect(() => {
    supabaseNavegador().from("pedido_historico").select("id,acao,antes,depois,motivo,por_nome,criado_em").eq("order_id", id).order("criado_em", { ascending: false }).limit(20)
      .then(({ data }) => setLista((data ?? []) as Registro[]));
  }, [id, versao]);
  if (!lista.length) return null;
  return (
    <details className="mt-3 rounded-xl bg-white/70 px-3 py-2 text-xs">
      <summary className="cursor-pointer font-extrabold text-roxo">Histórico de alterações ({lista.length})</summary>
      <ul className="mt-2 space-y-2">
        {lista.map((r) => (
          <li key={r.id} className="border-l-2 border-roxo/20 pl-2">
            <div className="font-bold">{ACAO[r.acao] ?? r.acao} · {r.por_nome ?? "sistema"} · <span className="font-semibold text-roxo/60">{quando(r.criado_em)}</span></div>
            {Object.keys(r.depois).map((k) => <div key={k} className="text-roxo/80">{CAMPO[k] ?? k}: <s className="text-roxo/50">{valor(k, r.antes[k])}</s> → <b>{valor(k, r.depois[k])}</b></div>)}
            {r.motivo && <div className="italic text-roxo/70">“{r.motivo}”</div>}
          </li>
        ))}
      </ul>
    </details>
  );
}
