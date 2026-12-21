"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { brl, type Aviso } from "./comum";

type Bolso = "gaveta" | "conta" | "maos";
type Resumo = { bolso: Bolso; inicial: number; desde: string; entradas: number; saidas: number; saldo: number };
type Mov = { bolso: Bolso; quando: string; descricao: string; valor: number; origem: string };
type Dados = { bolsos: Resumo[]; extrato: Mov[] };

const BOLSO: Record<Bolso, { nome: string; icone: string; dica: string; cor: string }> = {
  gaveta: { nome: "Dinheiro na gaveta", icone: "💵", dica: "vendas em dinheiro − compras pagas com o caixa − sangrias", cor: "from-emerald-500 to-emerald-700" },
  conta: { nome: "PIX e conta da loja", icone: "📱", dica: "PIX, cartão e iFood já sem as taxas − contas pagas pela conta", cor: "from-sky-500 to-indigo-600" },
  maos: { nome: "Em mãos", icone: "👛", dica: "dinheiro guardado com você (sangrias entram aqui)", cor: "from-amber-500 to-orange-600" },
};
const ORDEM: Bolso[] = ["gaveta", "conta", "maos"];
const num = (s: string) => Number(s.replace(/\./g, "").replace(",", ".")) || 0;
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Fortaleza" });

type Acao = null | { tipo: "transferir" } | { tipo: "lancar" } | { tipo: "conferir"; bolso: Bolso };

/** Carteira: quanto a loja tem agora em dinheiro, PIX/conta e em mãos. */
export default function Carteira({ avisar }: { avisar: Aviso }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState<Bolso | "todos">("todos");
  const [acao, setAcao] = useState<Acao>(null);

  const carregar = useCallback(async () => {
    const { data, error } = await supabaseNavegador().rpc("carteira");
    if (error) return setErro(/carteira/.test(error.message) ? "A Carteira ainda não está ativa: falta rodar o SQL 0020 no Supabase." : error.message);
    setDados((data as Dados) ?? { bolsos: [], extrato: [] });
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const porBolso = useMemo(() => new Map((dados?.bolsos ?? []).map((b) => [b.bolso, b])), [dados]);
  const total = (dados?.bolsos ?? []).reduce((s, b) => s + Number(b.saldo), 0);
  const extrato = (dados?.extrato ?? []).filter((m) => filtro === "todos" || m.bolso === filtro);

  async function lancar(linhas: { bolso: Bolso; tipo: string; valor: number; descricao: string }[]) {
    const sb = supabaseNavegador();
    const { data: { user } } = await sb.auth.getUser();
    const { data: st } = await sb.from("staff").select("nome").eq("user_id", user?.id ?? "").maybeSingle();
    const grupo = linhas.length > 1 ? crypto.randomUUID() : null;
    const { error } = await sb.from("carteira_lancamentos").insert(linhas.map((l) => ({ ...l, grupo, por_nome: st?.nome ?? null })));
    if (error) return avisar("erro", "Não foi possível salvar: " + error.message);
    avisar("ok", "Carteira atualizada.");
    setAcao(null); carregar();
  }

  if (erro) return <p className="rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-900">{erro}</p>;
  if (!dados) return <p className="py-10 text-center font-semibold text-roxo/60">Abrindo a carteira…</p>;
  if (!dados.bolsos.length) return <p className="rounded-2xl bg-white p-6 text-center text-sm font-semibold text-roxo/70">Nenhum saldo inicial informado ainda. Rode o SQL de saldo inicial para começar.</p>;

  return (
    <div className="space-y-4">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#3a0f5f] via-roxo to-[#2a0a44] p-6 text-white shadow-xl">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-lima/20 blur-3xl" />
        <div className="text-sm font-semibold text-white/70">Total na carteira agora</div>
        <motion.div key={total} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-1 text-4xl font-extrabold tabular-nums sm:text-5xl">{brl(total)}</motion.div>
        <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-white/10">
          {ORDEM.map((b) => { const s = Math.max(0, Number(porBolso.get(b)?.saldo ?? 0)); return total > 0 && s > 0 ? <motion.div key={b} initial={{ width: 0 }} animate={{ width: `${(s / total) * 100}%` }} transition={{ duration: 0.6 }} className={`bg-gradient-to-r ${BOLSO[b].cor}`} /> : null; })}
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <button onClick={() => setAcao({ tipo: "transferir" })} className="rounded-xl bg-white px-4 py-2 text-sm font-bold text-roxo">⇄ Transferir</button>
          <button onClick={() => setAcao({ tipo: "lancar" })} className="rounded-xl bg-white/15 px-4 py-2 text-sm font-bold">+ Entrada ou saída</button>
          <button onClick={carregar} className="rounded-xl bg-white/10 px-4 py-2 text-sm font-bold">↻ Atualizar</button>
        </div>
      </section>

      <div className="grid gap-3 md:grid-cols-3">
        {ORDEM.map((b) => {
          const r = porBolso.get(b);
          return (
            <article key={b} className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2"><span className={`grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br text-lg ${BOLSO[b].cor}`} aria-hidden>{BOLSO[b].icone}</span><h3 className="flex-1 font-bold text-roxo">{BOLSO[b].nome}</h3></div>
              {r ? <>
                <div className={`mt-3 text-2xl font-extrabold tabular-nums ${Number(r.saldo) < 0 ? "text-red-600" : "text-roxo"}`}>{brl(Number(r.saldo))}</div>
                <dl className="mt-2 space-y-0.5 text-xs text-roxo/70">
                  <div className="flex justify-between"><dt>Saldo em {quando(r.desde)}</dt><dd className="font-semibold">{brl(Number(r.inicial))}</dd></div>
                  <div className="flex justify-between"><dt>Entrou depois</dt><dd className="font-semibold text-emerald-700">+ {brl(Number(r.entradas))}</dd></div>
                  <div className="flex justify-between"><dt>Saiu depois</dt><dd className="font-semibold text-red-700">− {brl(Number(r.saidas))}</dd></div>
                </dl>
              </> : <p className="mt-3 text-sm text-roxo/60">Sem saldo inicial.</p>}
              <p className="mt-2 text-[11px] text-roxo/50">{BOLSO[b].dica}</p>
              <button onClick={() => setAcao({ tipo: "conferir", bolso: b })} className="mt-3 w-full rounded-xl bg-roxo/[0.06] py-2 text-sm font-bold text-roxo hover:bg-roxo/10">✓ Conferir saldo</button>
            </article>
          );
        })}
      </div>

      <AnimatePresence>
        {acao && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <Formulario acao={acao} saldos={porBolso} onCancelar={() => setAcao(null)} onSalvar={lancar} />
          </motion.div>
        )}
      </AnimatePresence>

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-roxo">Movimentos</h3>
          <div className="inline-flex gap-1 rounded-xl bg-roxo/[0.06] p-1 text-xs font-bold">
            {(["todos", ...ORDEM] as const).map((f) => <button key={f} aria-pressed={filtro === f} onClick={() => setFiltro(f)} className={`rounded-lg px-3 py-1.5 ${filtro === f ? "bg-white text-roxo shadow-sm" : "text-roxo/60"}`}>{{ todos: "Todos", gaveta: "Gaveta", conta: "PIX/conta", maos: "Em mãos" }[f]}</button>)}
          </div>
        </div>
        {extrato.length ? (
          <ul className="mt-3 divide-y divide-roxo/[0.06]">
            {extrato.slice(0, 120).map((m, i) => (
              <li key={i} className="flex items-center gap-3 py-2 text-sm">
                <span className="w-6 text-center" aria-hidden>{BOLSO[m.bolso].icone}</span>
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{m.descricao}</span><span className="text-xs text-roxo/50">{quando(m.quando)}</span></span>
                <span className={`font-bold tabular-nums ${Number(m.valor) >= 0 ? "text-emerald-700" : "text-red-700"}`}>{Number(m.valor) >= 0 ? "+" : "−"} {brl(Math.abs(Number(m.valor)))}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-roxo/60">Nenhum movimento desde o saldo inicial.</p>}
      </section>
    </div>
  );
}

function Formulario({ acao, saldos, onCancelar, onSalvar }: {
  acao: NonNullable<Acao>; saldos: Map<Bolso, Resumo>;
  onCancelar: () => void; onSalvar: (l: { bolso: Bolso; tipo: string; valor: number; descricao: string }[]) => void;
}) {
  const [de, setDe] = useState<Bolso>(acao.tipo === "conferir" ? acao.bolso : "gaveta");
  const [para, setPara] = useState<Bolso>("conta");
  const [sentido, setSentido] = useState<"entrada" | "saida">("saida");
  const [valor, setValor] = useState("");
  const [desc, setDesc] = useState("");
  const v = num(valor);
  const atual = Number(saldos.get(de)?.saldo ?? 0);
  const dif = Math.round((v - atual) * 100) / 100;
  const sel = (val: Bolso, set: (b: Bolso) => void, rot: string) => (
    <label className="block"><span className="rotulo">{rot}</span><select className="campo !py-2" value={val} onChange={(e) => set(e.target.value as Bolso)}>{ORDEM.map((b) => <option key={b} value={b}>{BOLSO[b].nome}</option>)}</select></label>
  );

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (acao.tipo === "conferir") { if (!valor) return; if (dif !== 0) onSalvar([{ bolso: de, tipo: "ajuste", valor: dif, descricao: `Conferência: contado ${brl(v)}, sistema ${brl(atual)}${desc ? ` · ${desc}` : ""}` }]); else onCancelar(); return; }
    if (v <= 0) return;
    if (acao.tipo === "transferir") { if (de === para) return; onSalvar([{ bolso: de, tipo: "transferencia", valor: -v, descricao: `Para ${BOLSO[para].nome}${desc ? ` · ${desc}` : ""}` }, { bolso: para, tipo: "transferencia", valor: v, descricao: `De ${BOLSO[de].nome}${desc ? ` · ${desc}` : ""}` }]); return; }
    onSalvar([{ bolso: de, tipo: sentido, valor: sentido === "entrada" ? v : -v, descricao: desc || (sentido === "entrada" ? "Entrada" : "Saída") }]);
  }

  return (
    <form onSubmit={salvar} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-2 ring-roxo/15">
      <h3 className="font-bold text-roxo">{acao.tipo === "transferir" ? "Transferir entre bolsos" : acao.tipo === "conferir" ? `Conferir ${BOLSO[de].nome.toLowerCase()}` : "Entrada ou saída avulsa"}</h3>
      {acao.tipo === "transferir" && <div className="grid gap-2 sm:grid-cols-2">{sel(de, setDe, "De")}{sel(para, setPara, "Para")}</div>}
      {acao.tipo === "lancar" && <div className="grid gap-2 sm:grid-cols-2">{sel(de, setDe, "Bolso")}
        <div><span className="rotulo">Tipo</span><div className="grid grid-cols-2 gap-1 rounded-xl bg-roxo/[0.06] p-1">{(["entrada", "saida"] as const).map((s) => <button type="button" key={s} aria-pressed={sentido === s} onClick={() => setSentido(s)} className={`rounded-lg py-2 text-sm font-bold ${sentido === s ? (s === "entrada" ? "bg-emerald-600 text-white" : "bg-red-600 text-white") : "text-roxo"}`}>{s === "entrada" ? "Entrada" : "Saída"}</button>)}</div></div>
      </div>}
      <label className="block"><span className="rotulo">{acao.tipo === "conferir" ? "Quanto tem de verdade (contado ou no app do banco)" : "Valor"}</span>
        <input autoFocus className="campo text-xl font-bold" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d,.]/g, ""))} /></label>
      {acao.tipo === "conferir" && valor && <p className={`rounded-xl px-3 py-2 text-sm font-bold ${dif === 0 ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>Sistema: {brl(atual)} · {dif === 0 ? "bateu certinho ✓" : `diferença de ${dif > 0 ? "+" : "−"}${brl(Math.abs(dif))} (será registrada como ajuste)`}</p>}
      <label className="block"><span className="rotulo">Descrição (opcional)</span><input className="campo !py-2" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={120} placeholder={acao.tipo === "transferir" ? "Ex.: depósito do dinheiro no banco" : "Ex.: troco, retirada, gás"} /></label>
      <div className="flex gap-2"><button className="botao flex-1">{acao.tipo === "conferir" ? "Registrar conferência" : "Salvar"}</button><button type="button" onClick={onCancelar} className="rounded-xl bg-gray-100 px-4 font-bold">Cancelar</button></div>
    </form>
  );
}
