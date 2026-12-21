"use client";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { CAT_ACAI, CAT_CMV, calcularCmv, estoqueEm, itensEstoqueFinal, valorEstoque, valorPerdas, type InsumoCusto, type ItemEstoqueFinal, type Mov, type ResultadoCmv } from "@/lib/financeiro/cmv";
import { supabaseNavegador } from "@/lib/supabase/client";
import { brl, type Aviso } from "./comum";

type Mes = { mes: string; r: ResultadoCmv; receita: number; perdas: { total: number; itens: { nome: string; valor: number }[] }; contagemFinal: string | null; itens: ItemEstoqueFinal[] };

const somaMes = (mes: string, n: number) => { const [a, m] = mes.split("-").map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); };
/** Meia-noite de Sousa (UTC−3) do primeiro dia do mês, em ISO. */
const inicioIso = (mes: string) => `${mes}-01T03:00:00.000Z`;
const ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const nomeCurto = (mes: string) => `${ABREV[Number(mes.slice(5, 7)) - 1]}/${mes.slice(2, 4)}`;
const pct = (v: number | null) => (v == null ? "—" : `${v.toLocaleString("pt-BR")}%`);

async function todas<T>(q: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < 20; i++) {
    const { data, error } = await q(i * 1000, i * 1000 + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? [])); if (!data || data.length < 1000) break;
  }
  return out;
}

/** CMV do mês (estoque inicial + compras − estoque final), custo por kg e evolução dos últimos meses. */
export default function Cmv({ mes, hoje, avisar }: { mes: string; hoje: string; avisar: Aviso }) {
  const [meses, setMeses] = useState<Mes[] | null>(null);
  const [precoKg, setPrecoKg] = useState(0);
  const [mostrarTodos, setMostrarTodos] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true; setMeses(null); setErro("");
    (async () => {
      const sb = supabaseNavegador();
      const lista = Array.from({ length: 6 }, (_, i) => somaMes(mes, i - 5));
      const ini = lista[0], fim = somaMes(mes, 1);
      sb.from("settings").select("preco_kg").single().then((x) => { if (vivo && x.data) setPrecoKg(Number((x.data as { preco_kg: number }).preco_kg) || 0); });
      const [ins, movs, compras, itens, vendas, ...res] = await Promise.all([
        sb.from("insumos").select("id,nome,categoria,unidade,estoque,ultimo_custo,ativo").then((x) => { if (x.error) throw new Error(x.error.message); return x.data as InsumoCusto[]; }),
        todas<Mov>((a, b) => sb.from("estoque_movimentos").select("insumo_id,tipo,quantidade,saldo,created_at").gte("created_at", inicioIso(ini)).order("created_at").range(a, b)),
        todas<{ data: string; total: number }>((a, b) => sb.from("compras").select("data,total").gte("data", ini + "-01").lt("data", fim + "-01").range(a, b)),
        todas<{ valor_total: number; insumos: { categoria: string } | { categoria: string }[] | null; compras: unknown }>((a, b) => sb.from("compra_itens").select("valor_total,insumos(categoria),compras!inner(data)").gte("compras.data", mes + "-01").lt("compras.data", fim + "-01").range(a, b)),
        todas<{ total: number; peso_liquido_g: number | null }>((a, b) => sb.from("order_items").select("total,peso_liquido_g,orders!inner(created_at,status)").not("peso_liquido_g", "is", null).neq("orders.status", "cancelado").gte("orders.created_at", inicioIso(mes)).lt("orders.created_at", inicioIso(fim)).range(a, b)),
        ...lista.map((m) => sb.rpc("resultado_mes", { p_mes: m + "-01" })),
      ]);
      // Movimentos anteriores ao período: só o último de cada insumo importa para o saldo inicial.
      const antes = await sb.from("estoque_movimentos").select("insumo_id,tipo,quantidade,saldo,created_at").lt("created_at", inicioIso(ini)).order("created_at", { ascending: false }).limit(2000);
      const todosMovs = [...((antes.data ?? []) as Mov[]), ...movs];
      const fimMes = (m: string) => (m === hoje.slice(0, 7) ? new Date().toISOString() : inicioIso(somaMes(m, 1)));

      const out: Mes[] = lista.map((m, i) => {
        const r = res[i].data as { vendas_sistema: number; vendas_caderno?: number; externas_bruto: number } | null;
        const receita = r ? Number(r.vendas_sistema) + Number(r.vendas_caderno ?? 0) + Number(r.externas_bruto) : 0;
        const ei = estoqueEm(todosMovs, ins, inicioIso(m)), ef = estoqueEm(todosMovs, ins, fimMes(m));
        const comprasMes = compras.filter((c) => c.data.startsWith(m)).reduce((s, c) => s + Number(c.total), 0);
        const ehMes = m === mes;
        const custoAcai = ehMes ? valorEstoque(ei, ins, CAT_ACAI) + itens.filter((x) => { const c = Array.isArray(x.insumos) ? x.insumos[0]?.categoria : x.insumos?.categoria; return !!c && CAT_ACAI.includes(c); }).reduce((s, x) => s + Number(x.valor_total), 0) - valorEstoque(ef, ins, CAT_ACAI) : 0;
        const kgItens = ehMes ? vendas.filter((v) => v.peso_liquido_g != null) : [];
        const ultCont = todosMovs.filter((x) => x.tipo === "contagem" && x.created_at < fimMes(m)).map((x) => x.created_at).sort().pop() ?? null;
        return {
          mes: m, receita, contagemFinal: ultCont, itens: ehMes ? itensEstoqueFinal(todosMovs, ins, fimMes(m)) : [],
          perdas: valorPerdas(todosMovs, ins, inicioIso(m), fimMes(m)),
          r: calcularCmv({
            estoqueInicial: valorEstoque(ei, ins, CAT_CMV), compras: comprasMes, estoqueFinal: valorEstoque(ef, ins, CAT_CMV), receita,
            custoAcai: Math.max(0, custoAcai), receitaAcai: receita,
            kg: kgItens.reduce((s, v) => s + Number(v.peso_liquido_g), 0) / 1000, receitaKg: kgItens.reduce((s, v) => s + Number(v.total), 0),
          }),
        };
      });
      // Mês sem compras lançadas não tem CMV confiável.
      for (const x of out) if (x.r.compras === 0) x.r.pctCmv = null;
      if (vivo) setMeses(out);
    })().catch((e: Error) => { if (vivo) setErro(/permission|denied/i.test(e.message) ? "O CMV usa compras e estoque — precisa de acesso ao Financeiro." : e.message); });
    return () => { vivo = false; };
  }, [mes, hoje, avisar]);

  if (erro) return <p className="rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-900">{erro}</p>;
  if (!meses) return <p className="py-10 text-center font-semibold text-roxo/60">Calculando o CMV…</p>;

  const atual = meses[meses.length - 1]; const r = atual.r;
  const mesAtual = atual.mes === hoje.slice(0, 7);
  const desatualizados = atual.itens.filter((x) => x.desatualizado);
  const valorDesat = desatualizados.reduce((s, x) => s + x.valor, 0);
  const pesoDesat = r.estoqueFinal > 0 ? valorDesat / r.estoqueFinal : 0;
  const semContagem = !desatualizados.length && (!atual.contagemFinal || atual.contagemFinal < `${atual.mes}-20`);
  const alertaKg = r.custoKg != null && precoKg > 0 && r.custoKg / precoKg > 0.45;
  const maxPct = Math.max(50, ...meses.map((m) => m.r.pctCmv ?? 0));
  const cor = (p: number | null) => (p == null ? "bg-gray-200" : p <= 35 ? "bg-emerald-500" : p <= 45 ? "bg-amber-400" : "bg-red-500");

  return (
    <div className="space-y-3">
      {desatualizados.length > 0 && (
        <div role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-900 ring-1 ring-red-200">
          <p className="font-bold">⚠️ O CMV deste mês provavelmente está baixo demais.</p>
          <p className="mt-1">{brl(valorDesat)} do estoque final ({Math.round(pesoDesat * 100)}%) vem de {desatualizados.length} item(ns) que receberam compra e não foram contados depois: {desatualizados.slice(0, 3).map((x) => `${x.nome} (${x.qtd.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${x.unidade}${x.diasSemContagem != null ? `, ${x.diasSemContagem} dias sem contar` : ", nunca contado"})`).join("; ")}{desatualizados.length > 3 ? "…" : ""}.</p>
          <p className="mt-1 font-semibold">As vendas não baixam o estoque sozinhas — sem contagem, o sistema acha que tudo que foi comprado ainda está guardado. Conte esses itens em Estoque → Fazer contagem e o CMV corrige na hora.</p>
        </div>
      )}
      {semContagem && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
          {atual.contagemFinal ? "A última contagem de estoque foi antes do fim do mês." : "Ainda não há contagem de estoque neste mês."} O estoque final usa o saldo do sistema; para o CMV ficar exato, faça a contagem em Estoque → Contar estoque{mesAtual ? " no fechamento do dia 30" : ""}.
        </p>
      )}

      <div className="grid gap-3 lg:grid-cols-[1.1fr_1fr]">
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <div className="flex items-baseline justify-between"><h3 className="font-extrabold text-roxo">CMV do mês</h3><span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold text-white ${cor(r.pctCmv)}`}>{pct(r.pctCmv)} do faturamento</span></div>
          <table className="mt-3 w-full text-sm">
            <tbody className="divide-y divide-roxo/5">
              <tr><td className="py-1.5">Estoque no início do mês</td><td className="text-right font-bold tabular-nums">{brl(r.estoqueInicial)}</td></tr>
              <tr><td className="py-1.5">+ Compras do mês</td><td className="text-right font-bold tabular-nums">{brl(r.compras)}</td></tr>
              <tr><td className="py-1.5">− Estoque no {mesAtual ? "momento" : "fim do mês"}</td><td className="text-right font-bold tabular-nums">{brl(r.estoqueFinal)}</td></tr>
              <tr className="text-base"><td className="pt-2.5 font-extrabold text-roxo">= CMV</td><td className="pt-2.5 text-right font-extrabold tabular-nums text-roxo">{brl(r.cmv)}</td></tr>
              <tr><td className="py-1.5 text-roxo/70">Faturamento do mês</td><td className="text-right font-semibold tabular-nums text-roxo/70">{brl(atual.receita)}</td></tr>
              <tr><td className="py-1.5 text-roxo/70">Lucro bruto (faturamento − CMV)</td><td className="text-right font-semibold tabular-nums text-roxo/70">{brl(atual.receita - r.cmv)}</td></tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-roxo/60">Estoque avaliado pelo último custo de compra de cada item. Faixa de referência usada aqui: até 35% bom, 35–45% atenção, acima de 45% alto.</p>
        </section>

        <section className={`rounded-3xl p-5 shadow-sm ${alertaKg ? "bg-red-50 ring-1 ring-red-200" : "bg-white"}`}>
          <h3 className="font-extrabold text-roxo">Custo por kg do açaí no quilo</h3>
          {r.kg > 0 ? (
            <>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Num t="Custo por kg" v={r.custoKg != null ? brl(r.custoKg) : "—"} destaque />
                <Num t="Preço do kg" v={brl(precoKg)} />
                <Num t="Margem bruta no kg" v={pct(r.margemKg)} />
                <Num t="Kg vendidos" v={`${r.kg.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg`} />
              </div>
              {r.custoKg != null && precoKg > 0 && (
                <div className="mt-4">
                  <div className="flex h-3 overflow-hidden rounded-full bg-creme"><motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, (r.custoKg / precoKg) * 100)}%` }} transition={{ duration: 0.6 }} className={alertaKg ? "bg-red-500" : "bg-roxo"} /></div>
                  <p className="mt-1 text-xs font-bold text-roxo/70">O custo come {Math.round((r.custoKg / precoKg) * 100)}% do preço do kg{alertaKg ? " — acima de 45%, vale revisar o preço ou as compras." : "."}</p>
                </div>
              )}
              <p className="mt-3 text-xs text-roxo/60">Premissa: o custo dos ingredientes do açaí (açaí, cremes, frutas, complementos e descartáveis, ajustado pelo estoque) é dividido entre o quilo e o resto das vendas pela participação de cada um no faturamento total (inclui iFood e vendas fora do sistema). O quilo foi {r.participacaoKg != null ? `${Math.round(r.participacaoKg * 100)}%` : "—"} do faturamento ({brl(r.receitaKg)}).</p>
            </>
          ) : <p className="mt-3 text-sm text-roxo/60">Nenhuma venda no quilo registrada neste mês.</p>}
        </section>
      </div>

      {atual.itens.length > 0 && (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-extrabold text-roxo">O que forma o estoque {mesAtual ? "de agora" : "do fim do mês"}</h3>
            <span className="text-xs font-semibold text-roxo/60">{brl(r.estoqueFinal)} em {atual.itens.length} itens</span>
          </div>
          <table className="mt-3 w-full text-sm">
            <thead><tr className="text-left text-[11px] text-roxo/55"><th className="pb-1 font-bold">Item</th><th className="pb-1 text-right font-bold">No sistema</th><th className="pb-1 text-right font-bold">Valor</th><th className="pb-1 pl-3 font-bold">Última contagem</th></tr></thead>
            <tbody className="divide-y divide-roxo/5">
              {(mostrarTodos ? atual.itens : atual.itens.slice(0, 8)).map((x) => (
                <tr key={x.id} className={x.desatualizado ? "bg-red-50/60" : ""}>
                  <td className="py-1.5 pr-2 font-semibold">{x.nome}</td>
                  <td className="py-1.5 text-right tabular-nums">{x.qtd.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {x.unidade}</td>
                  <td className="py-1.5 text-right font-bold tabular-nums">{brl(x.valor)}</td>
                  <td className="py-1.5 pl-3 text-xs">
                    {x.desatualizado
                      ? <span className="font-bold text-red-700">{x.diasSemContagem != null ? `há ${x.diasSemContagem} dias` : "nunca"} · comprou {x.comprouDepois.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} {x.unidade} depois</span>
                      : <span className="text-roxo/60">{x.ultimaContagem ? (x.diasSemContagem === 0 ? "hoje" : `há ${x.diasSemContagem} dias`) : "sem compra nova"}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {atual.itens.length > 8 && <button onClick={() => setMostrarTodos(!mostrarTodos)} className="mt-2 text-xs font-bold text-roxo underline">{mostrarTodos ? "Mostrar só os principais" : `Ver todos os ${atual.itens.length} itens`}</button>}
          <p className="mt-2 text-xs text-roxo/60">Vermelho = recebeu compra e não foi contado nos últimos 7 dias: o saldo provavelmente está maior que o real.</p>
        </section>
      )}

      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h3 className="font-extrabold text-roxo">CMV nos últimos 6 meses</h3>
          <div className="relative mt-4 flex h-40 items-end gap-3" role="img" aria-label="CMV em porcentagem do faturamento por mês">
            <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-amber-400" style={{ bottom: `${(35 / maxPct) * 100}%` }}><span className="absolute -top-4 right-0 text-[10px] font-bold text-amber-700">35%</span></div>
            {meses.map((m, i) => (
              <div key={m.mes} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[11px] font-extrabold text-roxo">{pct(m.r.pctCmv)}</span>
                <motion.div initial={{ height: 0 }} animate={{ height: `${((m.r.pctCmv ?? 0) / maxPct) * 100}%` }} transition={{ duration: 0.5, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }} className={`w-full max-w-12 rounded-t-lg ${cor(m.r.pctCmv)} ${m.mes === mes ? "" : "opacity-60"}`} />
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-3 text-[11px] font-semibold text-roxo/60">{meses.map((m) => <span key={m.mes} className="flex-1 text-center">{nomeCurto(m.mes)}</span>)}</div>
          <p className="mt-2 text-xs text-roxo/60">Meses sem contagem de estoque ou com compras faltando aparecem distorcidos.</p>
        </section>

        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h3 className="font-extrabold text-roxo">Perdas registradas</h3>
          <div className="mt-2 text-2xl font-extrabold text-roxo">{brl(atual.perdas.total)}</div>
          <div className="text-xs text-roxo/60">{atual.receita > 0 ? `${((atual.perdas.total / atual.receita) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% do faturamento` : ""}</div>
          {atual.perdas.itens.length ? <ul className="mt-3 space-y-1 text-sm">{atual.perdas.itens.slice(0, 6).map((p) => <li key={p.nome} className="flex justify-between"><span className="truncate font-semibold">{p.nome}</span><span className="font-bold">{brl(p.valor)}</span></li>)}</ul>
            : <p className="mt-3 text-sm text-roxo/60">Nenhuma perda lançada. Registre em Estoque → Registrar perda para medir o desperdício.</p>}
        </section>
      </div>
    </div>
  );
}

function Num({ t, v, destaque }: { t: string; v: string; destaque?: boolean }) {
  return <div><div className="text-xs font-bold text-roxo/60">{t}</div><div className={`font-extrabold ${destaque ? "text-2xl text-roxo" : "text-lg"}`}>{v}</div></div>;
}
