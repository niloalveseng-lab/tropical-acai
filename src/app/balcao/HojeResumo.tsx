"use client";
import { motion } from "framer-motion";
import { useState } from "react";
import { brl, PAGAMENTO, type PedidoBalcao } from "@/lib/pedidos/comanda";

const horaSousa = (iso: string) => (new Date(iso).getUTCHours() + 21) % 24;
const CANAL: Record<string, string> = { balcao: "Balcão", site: "Site", whatsapp: "WhatsApp", ifood: "iFood" };

/** Painel rápido do dia: vendas por hora, ticket médio, formas de pagamento e canais. */
export default function HojeResumo({ hoje }: { hoje: PedidoBalcao[] }) {
  const [aberto, setAberto] = useState(true);
  if (!hoje.length) return null;
  const total = hoje.reduce((s, p) => s + Number(p.total), 0);
  const horas = hoje.map((p) => horaSousa(p.created_at));
  const ini = Math.min(14, ...horas), fim = Math.max(21, ...horas);
  const porHora = Array.from({ length: fim - ini + 1 }, (_, i) => { const h = ini + i; const l = hoje.filter((p) => horaSousa(p.created_at) === h); return { h, n: l.length, v: l.reduce((s, p) => s + Number(p.total), 0) }; });
  const max = Math.max(1, ...porHora.map((x) => x.v));
  const agora = (new Date().getUTCHours() + 21) % 24;
  const pico = porHora.reduce((a, b) => (b.v > a.v ? b : a));
  const agrupar = (f: (p: PedidoBalcao) => string) => { const m = new Map<string, number>(); for (const p of hoje) m.set(f(p), (m.get(f(p)) ?? 0) + Number(p.total)); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
  const formas = agrupar((p) => PAGAMENTO[p.forma_pagamento] ?? p.forma_pagamento);
  const canais = agrupar((p) => CANAL[p.canal] ?? p.canal);

  return (
    <section className="mt-2 overflow-hidden rounded-2xl bg-white shadow-sm">
      <button onClick={() => setAberto(!aberto)} aria-expanded={aberto} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm">
        <span className="font-extrabold text-roxo">Hoje em números</span>
        <span className="text-xs font-semibold text-roxo/60">ticket médio {brl(total / hoje.length)} · pico às {pico.h}h</span>
        <span className={`ml-auto text-roxo/50 transition-transform ${aberto ? "rotate-180" : ""}`}>▾</span>
      </button>
      {aberto && (
        <div className="grid gap-4 border-t border-roxo/10 px-4 py-3 md:grid-cols-[1.5fr_1fr_1fr]">
          <div>
            <div className="text-xs font-bold text-roxo/60">Vendas por hora</div>
            <div className="mt-2 flex h-24 items-end gap-1" role="img" aria-label="Vendas por hora hoje">
              {porHora.map((x, i) => (
                <div key={x.h} className="group relative flex h-full flex-1 flex-col items-center justify-end">
                  <motion.div initial={{ height: 0 }} animate={{ height: `${(x.v / max) * 100}%` }} transition={{ duration: 0.45, delay: i * 0.03, ease: [0.22, 1, 0.36, 1] }} className={`w-full min-h-[2px] rounded-t ${x.h === agora ? "bg-lima" : "bg-roxo/75"}`} />
                  <span className="pointer-events-none absolute -top-6 z-10 hidden whitespace-nowrap rounded bg-roxo-escuro px-1.5 py-0.5 text-[10px] font-bold text-white group-hover:block">{x.n} · {brl(x.v)}</span>
                </div>
              ))}
            </div>
            <div className="mt-1 flex gap-1 text-[10px] font-semibold text-roxo/50">{porHora.map((x) => <span key={x.h} className="flex-1 text-center">{x.h}</span>)}</div>
          </div>
          <Barras titulo="Formas de pagamento" itens={formas} total={total} />
          <Barras titulo="Canais" itens={canais} total={total} />
        </div>
      )}
    </section>
  );
}

function Barras({ titulo, itens, total }: { titulo: string; itens: [string, number][]; total: number }) {
  return (
    <div>
      <div className="text-xs font-bold text-roxo/60">{titulo}</div>
      <ul className="mt-2 space-y-1.5">
        {itens.map(([k, v], i) => (
          <li key={k} className="text-xs">
            <div className="flex justify-between font-bold"><span>{k}</span><span>{brl(v)} <span className="font-semibold text-roxo/50">{Math.round((v / total) * 100)}%</span></span></div>
            <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-creme"><motion.div initial={{ width: 0 }} animate={{ width: `${(v / total) * 100}%` }} transition={{ duration: 0.5, delay: i * 0.05 }} className="h-full rounded-full bg-roxo" /></div>
          </li>
        ))}
      </ul>
    </div>
  );
}
