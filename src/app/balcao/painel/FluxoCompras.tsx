"use client";
import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { analisarFluxo, comprasPorDiaSemana, gastoPorSemana, type CompraLinha, type Fluxo } from "@/lib/estoque/fluxo";
import { supabaseNavegador } from "@/lib/supabase/client";
import { brl, type Aviso } from "./comum";
import { CATEGORIAS, dataBr, FREQUENCIAS, qtd, type Insumo } from "./estoqueComum";

const hojeSousa = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const SITUACAO: Record<Fluxo["situacao"], { t: string; c: string }> = {
  atrasada: { t: "Comprar já", c: "bg-red-100 text-red-800" },
  semana: { t: "Esta semana", c: "bg-amber-100 text-amber-900" },
  ok: { t: "Em dia", c: "bg-emerald-100 text-emerald-800" },
  sem_dados: { t: "Sem histórico", c: "bg-gray-100 text-gray-600" },
};
const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const PERIODOS = [[60, "2 meses"], [90, "3 meses"], [180, "6 meses"], [365, "1 ano"]] as const;

export default function FluxoCompras({ insumos, avisar }: { insumos: Insumo[]; avisar: Aviso }) {
  const [dias, setDias] = useState<number>(90);
  const [linhas, setLinhas] = useState<CompraLinha[] | null>(null);
  const [erro, setErro] = useState("");
  const [cat, setCat] = useState("todas");
  const [aberto, setAberto] = useState<string | null>(null);
  const [naLista, setNaLista] = useState<Set<string>>(new Set());
  const [adicionando, setAdicionando] = useState(false);
  const hoje = hojeSousa();

  useEffect(() => {
    setLinhas(null); setErro("");
    const desde = new Date(Date.parse(hoje) - dias * 86_400_000).toISOString().slice(0, 10);
    supabaseNavegador().from("compra_itens").select("insumo_id,quantidade,qtd_estoque,valor_total,compras!inner(data,fornecedor)").not("insumo_id", "is", null).gte("compras.data", desde).limit(5000)
      .then(({ data, error }) => {
        if (error) { setErro(error.message.includes("permission") ? "A análise usa as compras lançadas — precisa de acesso ao Financeiro." : error.message); return; }
        type Bruta = { insumo_id: string; quantidade: number; qtd_estoque: number | null; valor_total: number; compras: { data: string; fornecedor: string | null } | { data: string; fornecedor: string | null }[] };
        setLinhas((data as unknown as Bruta[]).map((r) => { const c = Array.isArray(r.compras) ? r.compras[0] : r.compras; return { insumo_id: r.insumo_id, data: c.data, fornecedor: c.fornecedor, qtd: Number(r.qtd_estoque ?? r.quantidade) || 0, valor: Number(r.valor_total) || 0 }; }));
      }, (e) => avisar("erro", String(e)));
  }, [dias, hoje, avisar]);

  useEffect(() => {
    supabaseNavegador().from("lista_compras").select("insumo_id").is("comprado_em", null).not("insumo_id", "is", null)
      .then(({ data }) => setNaLista(new Set((data ?? []).map((x) => x.insumo_id as string))));
  }, []);
  /** Coloca itens na lista de compras (quem já está na lista é ignorado). */
  async function paraLista(ids: string[]) {
    const novos = ids.filter((id) => !naLista.has(id)); if (!novos.length) return avisar("ok", "Já está tudo na lista de compras.");
    setAdicionando(true);
    const sb = supabaseNavegador();
    const { data: { user } } = await sb.auth.getUser();
    const res = await Promise.all(novos.map((id) => sb.from("lista_compras").insert({ insumo_id: id, pedido_por: user?.id, pedido_por_nome: "Previsão de compras" })));
    setAdicionando(false);
    const falhas = res.filter((r) => r.error && r.error.code !== "23505");
    setNaLista((s) => new Set([...s, ...novos]));
    if (falhas.length) avisar("erro", "Não foi possível adicionar: " + falhas[0].error!.message);
    else avisar("ok", `${novos.length} item(ns) adicionado(s) à lista de compras.`);
  }

  const fluxo = useMemo(() => (linhas ? analisarFluxo(linhas, insumos, hoje) : []), [linhas, insumos, hoje]);
  const semanas = useMemo(() => (linhas ? gastoPorSemana(linhas, hoje, Math.min(26, Math.ceil(dias / 7))) : []), [linhas, hoje, dias]);
  const porDia = useMemo(() => (linhas ? comprasPorDiaSemana(linhas.map((l) => l.data)) : []), [linhas]);

  if (erro) return <p className="rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-900">{erro}</p>;
  if (!linhas) return <p className="py-10 text-center font-semibold text-roxo/60">Analisando as compras…</p>;

  const visiveis = fluxo.filter((f) => cat === "todas" || f.insumo.categoria === cat);
  const comDados = fluxo.filter((f) => f.compras > 0);
  const gastoTotal = comDados.reduce((s, f) => s + f.gasto, 0);
  const urgentes = fluxo.filter((f) => f.situacao === "atrasada" || f.situacao === "semana");
  const maxSem = Math.max(1, ...semanas.map((s) => s.valor));
  const maxDia = Math.max(1, ...porDia);
  const top = [...comDados].sort((a, b) => b.gasto - a.gasto).slice(0, 6);
  const categorias = [...new Set(fluxo.map((f) => f.insumo.categoria))];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold text-roxo/70">Analisar os últimos</span>
        {PERIODOS.map(([d, t]) => <button key={d} aria-pressed={dias === d} onClick={() => setDias(d)} className={`rounded-full px-3 py-1.5 text-xs font-extrabold ${dias === d ? "bg-roxo text-white" : "bg-white text-roxo ring-1 ring-roxo/15"}`}>{t}</button>)}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador rotulo="Gasto em compras" valor={brl(gastoTotal)} dica={`${dias} dias · ${brl(gastoTotal / (dias / 30))}/mês`} />
        <Indicador rotulo="Média por semana" valor={brl(gastoTotal / (dias / 7))} />
        <Indicador rotulo="Comprar nos próximos 7 dias" valor={String(urgentes.length)} dica={urgentes.slice(0, 3).map((u) => u.insumo.nome).join(", ") || "nada urgente"} alerta={urgentes.length > 0} />
        <Indicador rotulo="Itens com histórico" valor={`${comDados.length} de ${insumos.filter((i) => i.ativo).length}`} dica="ligue os itens das compras ao estoque para entrar aqui" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <section className="rounded-3xl bg-white p-4 shadow-sm">
          <h3 className="font-extrabold text-roxo">Gasto por semana</h3>
          <div className="mt-3 flex h-40 items-end gap-1" role="img" aria-label="Gráfico de gasto com compras por semana">
            {semanas.map((s, i) => (
              <div key={s.inicio} className="group relative flex h-full flex-1 flex-col justify-end">
                <motion.div initial={{ height: 0 }} animate={{ height: `${(s.valor / maxSem) * 100}%` }} transition={{ duration: 0.5, delay: i * 0.025, ease: [0.22, 1, 0.36, 1] }} className={`min-h-[2px] rounded-t-md ${i === semanas.length - 1 ? "bg-lima" : "bg-roxo/80 group-hover:bg-roxo"}`} />
                <span className="pointer-events-none absolute -top-7 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-roxo-escuro px-1.5 py-0.5 text-[11px] font-bold text-white group-hover:block">{brl(s.valor)}</span>
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[11px] font-semibold text-roxo/50"><span>{dataBr(semanas[0]?.inicio).slice(0, 5)}</span><span>esta semana</span></div>
        </section>
        <section className="rounded-3xl bg-white p-4 shadow-sm">
          <h3 className="font-extrabold text-roxo">Em que dia você compra</h3>
          <div className="mt-3 space-y-1.5">
            {porDia.map((v, i) => (
              <div key={i} className="flex items-center gap-2 text-xs font-bold">
                <span className="w-8 text-roxo/60">{DIAS[i]}</span>
                <div className="h-4 flex-1 overflow-hidden rounded-full bg-creme"><motion.div initial={{ width: 0 }} animate={{ width: `${(v / maxDia) * 100}%` }} transition={{ duration: 0.5, delay: i * 0.04 }} className="h-full rounded-full bg-roxo/70" /></div>
                <span className="w-5 text-right">{v}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {top.length > 0 && (
        <section className="rounded-3xl bg-white p-4 shadow-sm">
          <h3 className="font-extrabold text-roxo">Onde vai o dinheiro das compras</h3>
          <div className="mt-3 flex h-4 overflow-hidden rounded-full">{top.map((f, i) => <div key={f.insumo.id} style={{ width: `${(f.gasto / gastoTotal) * 100}%`, opacity: 1 - i * 0.13 }} className="bg-roxo" title={`${f.insumo.nome}: ${brl(f.gasto)}`} />)}</div>
          <ul className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">{top.map((f, i) => <li key={f.insumo.id} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-roxo" style={{ opacity: 1 - i * 0.13 }} /><span className="flex-1 truncate font-semibold">{f.insumo.nome}</span><span className="font-extrabold">{brl(f.gasto)}</span><span className="w-10 text-right text-xs text-roxo/60">{Math.round((f.gasto / gastoTotal) * 100)}%</span></li>)}</ul>
        </section>
      )}

      {urgentes.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-200">
          <p className="flex-1 text-sm font-bold text-amber-900">{urgentes.length} item(ns) para comprar nos próximos 7 dias{urgentes.every((u) => naLista.has(u.insumo.id)) ? " — todos já estão na lista." : "."}</p>
          <button disabled={adicionando || urgentes.every((u) => naLista.has(u.insumo.id))} onClick={() => paraLista(urgentes.map((u) => u.insumo.id))} className="rounded-full bg-roxo px-4 py-2 text-sm font-extrabold text-white disabled:opacity-40">{adicionando ? "Adicionando…" : "🛒 Pôr todos na lista de compras"}</button>
        </div>
      )}

      <section className="rounded-3xl bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-extrabold text-roxo">Ritmo de cada item</h3>
          <select aria-label="Filtrar categoria" className="campo !w-auto !py-1.5 text-sm" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="todas">Todas as categorias</option>{categorias.map((c) => <option key={c} value={c}>{CATEGORIAS[c] ?? c}</option>)}
          </select>
        </div>
        <p className="mt-1 text-xs text-roxo/60">Consumo estimado pelo que foi comprado entre a primeira e a última compra. Previsão = o que vier antes: o ritmo de compras ou o fim do estoque contado.</p>
        <ul className="mt-3 divide-y divide-roxo/10">
          {visiveis.map((f) => (
            <li key={f.insumo.id}>
              <button onClick={() => setAberto(aberto === f.insumo.id ? null : f.insumo.id)} aria-expanded={aberto === f.insumo.id} className="flex w-full items-center gap-3 py-2.5 text-left">
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${SITUACAO[f.situacao].c}`}>{SITUACAO[f.situacao].t}</span>
                <span className="min-w-0 flex-1"><span className="block truncate font-bold">{f.insumo.nome}{naLista.has(f.insumo.id) && <span className="ml-1.5 text-[11px] font-extrabold text-emerald-700">🛒 na lista</span>}</span>
                  <span className="block text-xs text-roxo/60">{f.compras ? f.intervaloMedio != null ? `${f.compras} compras · a cada ${f.intervaloMedio.toLocaleString("pt-BR")} dias · ${qtd(f.qtdMedia, f.insumo.unidade)} por vez` : `1 compra (${qtd(f.qtdMedia, f.insumo.unidade)}) · previsão pelo cadastro: ${(FREQUENCIAS[f.insumo.frequencia] ?? f.insumo.frequencia).toLowerCase()}` : `Cadastro: ${FREQUENCIAS[f.insumo.frequencia] ?? f.insumo.frequencia}`}</span></span>
                <span className="shrink-0 text-right text-xs"><span className="block font-extrabold text-roxo">{f.proxima ? dataBr(f.proxima).slice(0, 5) : "—"}</span><span className="text-roxo/60">{f.diasParaProxima == null ? "" : f.diasParaProxima < 0 ? `${-f.diasParaProxima} d atrasado` : f.diasParaProxima === 0 ? "hoje" : `em ${f.diasParaProxima} d`}</span></span>
              </button>
              {aberto === f.insumo.id && f.compras > 0 && (
                <dl className="mb-3 grid grid-cols-2 gap-2 rounded-2xl bg-creme p-3 text-sm sm:grid-cols-4">
                  <Dado t="Consumo estimado" v={f.consumoDia != null ? `${qtd(f.consumoDia * 7, f.insumo.unidade)}/semana` : "precisa de 2 compras"} />
                  <Dado t="Estoque dura" v={Number(f.insumo.estoque) <= 0 ? "zerado ou não contado" : f.coberturaDias != null ? `${f.coberturaDias} dias` : "—"} />
                  <Dado t="Sugestão de compra" v={f.sugestao != null ? qtd(Math.ceil(f.sugestao), f.insumo.unidade) : "—"} />
                  <Dado t="Gasto no período" v={brl(f.gasto)} />
                  <Dado t="Primeira / última" v={`${dataBr(f.primeira).slice(0, 5)} → ${dataBr(f.ultima).slice(0, 5)}`} />
                  <Dado t="Preço por unidade" v={f.precoUltimo != null ? `${brl(f.precoUltimo)}/${f.insumo.unidade}` : "—"} />
                  <Dado t="Variação do preço" v={f.variacaoPreco == null ? "—" : `${f.variacaoPreco > 0 ? "+" : ""}${f.variacaoPreco.toLocaleString("pt-BR")}%`} cor={f.variacaoPreco != null && f.variacaoPreco > 5 ? "text-red-700" : undefined} />
                  <Dado t="Fornecedor principal" v={f.fornecedorPrincipal ?? "—"} />
                  <div className="col-span-2 sm:col-span-4">
                    {naLista.has(f.insumo.id) ? <span className="text-xs font-extrabold text-emerald-700">✓ Já está na lista de compras</span>
                      : <button onClick={() => paraLista([f.insumo.id])} className="rounded-full bg-roxo/10 px-3 py-1.5 text-xs font-extrabold text-roxo">🛒 Pôr na lista de compras</button>}
                  </div>
                </dl>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Indicador({ rotulo, valor, dica, alerta }: { rotulo: string; valor: string; dica?: string; alerta?: boolean }) {
  return <div className="rounded-2xl bg-white p-4 shadow-sm"><div className="text-xs font-bold text-roxo/60">{rotulo}</div><div className={`mt-1 text-2xl font-extrabold ${alerta ? "text-amber-700" : "text-roxo"}`}>{valor}</div>{dica && <div className="truncate text-xs text-roxo/60">{dica}</div>}</div>;
}
function Dado({ t, v, cor }: { t: string; v: string; cor?: string }) {
  return <div><dt className="text-[11px] font-bold text-roxo/60">{t}</dt><dd className={`font-extrabold ${cor ?? ""}`}>{v}</dd></div>;
}
