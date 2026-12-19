"use client";
import { useState } from "react";
import { FORMAS_EDITAVEIS, conferirPagamentos, type FormaEditavel } from "@/lib/caixa/editar";
import { brl, type PedidoBalcao } from "@/lib/pedidos/comanda";

const NOME: Record<FormaEditavel, string> = { dinheiro: "Dinheiro", pix: "PIX", debito: "Débito", credito: "Crédito" };
const num = (s: string) => Number(s.replace(/\./g, "").replace(",", ".")) || 0;
const fmt = (v: number) => v.toFixed(2).replace(".", ",");

/** Avisa as listas de pedidos que um pedido mudou (sem esperar o tempo real). */
export const EVENTO_EDITADO = "tropical:pedido-editado";

/** Formulário para corrigir uma venda já registrada. */
export default function EditarVenda({ p, onFechar }: { p: PedidoBalcao; onFechar: () => void }) {
  const online = ["pix_online", "cartao_online", "ifood"].includes(p.forma_pagamento);
  const total = Number(p.total);
  const inicial: FormaEditavel = (FORMAS_EDITAVEIS as readonly string[]).includes(p.forma_pagamento) ? (p.forma_pagamento as FormaEditavel) : "pix";
  const [cliente, setCliente] = useState(p.cliente_nome ?? "");
  const [telefone, setTelefone] = useState(p.cliente_telefone ?? "");
  const [obs, setObs] = useState(p.observacao ?? "");
  const [pago, setPago] = useState(p.pago);
  const [dividir, setDividir] = useState(p.forma_pagamento === "misto");
  const [forma, setForma] = useState<FormaEditavel>(inicial);
  const [partes, setPartes] = useState<Record<FormaEditavel, string>>({ dinheiro: "", pix: "", debito: "", credito: "" });
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const pagamentos = dividir
    ? FORMAS_EDITAVEIS.map((m) => ({ metodo: m, valor: num(partes[m]) })).filter((x) => x.valor > 0)
    : [{ metodo: forma, valor: total }];
  const somaPartes = pagamentos.reduce((s, x) => s + x.valor, 0);
  const falta = Math.round((total - somaPartes) * 100) / 100;
  const problema = !online && pago && dividir ? (pagamentos.length ? conferirPagamentos(pagamentos, total) : "Informe os valores de cada forma.") : null;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (problema) return setErro(problema);
    setSalvando(true); setErro("");
    const corpo: Record<string, unknown> = { id: p.id, cliente, telefone, observacao: obs, motivo: motivo || undefined };
    if (!online) { corpo.pago = pago; corpo.pagamentos = pagamentos; } else if (pago !== p.pago) corpo.pago = pago;
    const r = await fetch("/api/caixa/editar", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    setSalvando(false);
    if (!r.ok) return setErro(j.erro ?? "Não foi possível salvar.");
    window.dispatchEvent(new CustomEvent(EVENTO_EDITADO, { detail: j.pedido }));
    onFechar();
  }

  return (
    <form onSubmit={salvar} className="space-y-3 rounded-2xl bg-white p-3 ring-2 ring-roxo/20">
      <div className="flex items-center justify-between"><h3 className="font-extrabold text-roxo">Editar venda #{p.numero}</h3><span className="font-extrabold">{brl(total)}</span></div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label><span className="rotulo">Cliente</span><input className="campo !py-2" value={cliente} onChange={(e) => setCliente(e.target.value)} maxLength={60} /></label>
        <label><span className="rotulo">Telefone</span><input className="campo !py-2" inputMode="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} maxLength={20} /></label>
      </div>
      <label className="block"><span className="rotulo">Observação</span><input className="campo !py-2" value={obs} onChange={(e) => setObs(e.target.value)} maxLength={300} /></label>

      {online ? <p className="rounded-xl bg-creme px-3 py-2 text-xs font-semibold text-roxo/70">Pago online (site ou iFood) — a forma de pagamento não muda por aqui.</p> : (
        <fieldset className="space-y-2">
          <legend className="rotulo">Pagamento</legend>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-creme p-1">
            {([[true, "Pago"], [false, "A receber"]] as const).map(([v, t]) => <button type="button" key={t} aria-pressed={pago === v} onClick={() => setPago(v)} className={`rounded-lg py-2 text-sm font-extrabold ${pago === v ? (v ? "bg-emerald-600 text-white" : "bg-amber-500 text-amber-950") : "text-roxo"}`}>{t}</button>)}
          </div>
          {!dividir ? (
            <div className="grid grid-cols-4 gap-1">
              {FORMAS_EDITAVEIS.map((m) => <button type="button" key={m} aria-pressed={forma === m} onClick={() => setForma(m)} className={`rounded-xl px-2 py-2.5 text-sm font-bold ${forma === m ? "bg-roxo text-white" : "bg-creme text-roxo"}`}>{NOME[m]}</button>)}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {FORMAS_EDITAVEIS.map((m) => <label key={m} className="flex items-center gap-2 rounded-xl bg-creme px-2 py-1"><span className="w-16 text-xs font-bold">{NOME[m]}</span><input className="campo !py-1.5 text-right" inputMode="decimal" placeholder="0,00" value={partes[m]} onChange={(e) => setPartes((x) => ({ ...x, [m]: e.target.value.replace(/[^\d,]/g, "") }))} /></label>)}
              <p className={`col-span-2 text-xs font-bold ${falta === 0 ? "text-emerald-700" : "text-amber-800"}`}>{falta === 0 ? "Fecha o total ✓" : falta > 0 ? `Faltam ${brl(falta)}` : `Passou ${brl(-falta)}`}</p>
            </div>
          )}
          <button type="button" onClick={() => { setDividir(!dividir); if (!dividir) setPartes((x) => ({ ...x, [forma]: fmt(total) })); }} className="text-xs font-bold text-roxo underline">{dividir ? "Usar uma forma só" : "Dividir em mais de uma forma"}</button>
        </fieldset>
      )}
      <label className="block"><span className="rotulo">Motivo da correção (opcional)</span><input className="campo !py-2" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Ex.: cliente pagou no PIX, não no cartão" /></label>
      {erro && <p role="alert" className="rounded-lg bg-red-50 px-2 py-1.5 text-xs font-bold text-red-800">{erro}</p>}
      <div className="flex gap-2"><button disabled={salvando} className="botao flex-1">{salvando ? "Salvando…" : "Salvar alterações"}</button><button type="button" onClick={onFechar} className="rounded-full bg-gray-100 px-4 font-bold">Cancelar</button></div>
    </form>
  );
}
