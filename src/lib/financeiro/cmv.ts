/**
 * CMV pelo período: estoque inicial + compras − estoque final.
 * O estoque numa data é refeito a partir dos movimentos (cada movimento guarda o saldo depois dele).
 */

export type Mov = { insumo_id: string; tipo: string; quantidade: number; saldo: number; created_at: string };
export type InsumoCusto = { id: string; nome: string; categoria: string; unidade: string; estoque: number; ultimo_custo: number | null; ativo: boolean };

/** Categorias que entram no custo do que é vendido (CMV). */
export const CAT_CMV = ["acai_sorvete", "cremes", "frutas", "insumos", "descartaveis", "mercado", "bomboniere"];
/** Categorias que formam o copo/quilo de açaí (base do custo por kg). */
export const CAT_ACAI = ["acai_sorvete", "cremes", "frutas", "insumos", "descartaveis"];

/** Quantidade de cada insumo no instante `limite` (ISO). Sem movimento antes: saldo anterior ao primeiro movimento. */
export function estoqueEm(movs: Mov[], insumos: InsumoCusto[], limite: string): Map<string, number> {
  const porInsumo = new Map<string, Mov[]>();
  for (const m of movs) { const a = porInsumo.get(m.insumo_id) ?? []; a.push(m); porInsumo.set(m.insumo_id, a); }
  const out = new Map<string, number>();
  for (const ins of insumos) {
    const ms = (porInsumo.get(ins.id) ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at));
    if (!ms.length) { out.set(ins.id, Number(ins.estoque) || 0); continue; }
    const antes = ms.filter((m) => m.created_at < limite);
    const q = antes.length ? Number(antes[antes.length - 1].saldo) : Number(ms[0].saldo) - Number(ms[0].quantidade);
    out.set(ins.id, Math.max(0, q));
  }
  return out;
}

/** Valor do estoque em R$, pelo último custo de cada insumo, opcionalmente só de algumas categorias. */
export function valorEstoque(qtd: Map<string, number>, insumos: InsumoCusto[], categorias?: string[]): number {
  let v = 0;
  for (const i of insumos) if (!categorias || categorias.includes(i.categoria)) v += (qtd.get(i.id) ?? 0) * (Number(i.ultimo_custo) || 0);
  return Math.round(v * 100) / 100;
}

/** Perdas registradas entre `de` e `ate` (ISO), em R$. */
export function valorPerdas(movs: Mov[], insumos: InsumoCusto[], de: string, ate: string): { total: number; itens: { nome: string; valor: number }[] } {
  const custo = new Map(insumos.map((i) => [i.id, { nome: i.nome, c: Number(i.ultimo_custo) || 0 }]));
  const m = new Map<string, number>();
  for (const x of movs) if (x.tipo === "perda" && x.created_at >= de && x.created_at < ate) {
    const i = custo.get(x.insumo_id); if (!i) continue;
    m.set(i.nome, (m.get(i.nome) ?? 0) + Math.abs(Number(x.quantidade)) * i.c);
  }
  const itens = [...m.entries()].map(([nome, valor]) => ({ nome, valor: Math.round(valor * 100) / 100 })).sort((a, b) => b.valor - a.valor);
  return { total: itens.reduce((s, i) => s + i.valor, 0), itens };
}

export type ResultadoCmv = {
  estoqueInicial: number; compras: number; estoqueFinal: number; cmv: number; pctCmv: number | null;
  kg: number; receitaKg: number; participacaoKg: number | null; custoKg: number | null; precoMedioKg: number | null; margemKg: number | null;
};

/**
 * Custo por kg: o custo dos ingredientes do açaí é dividido pela participação do quilo no faturamento total
 * (premissa: mesma proporção de custo em todo açaí vendido), e a parte do quilo é dividida pelos kg vendidos.
 */
export function calcularCmv(p: {
  estoqueInicial: number; compras: number; estoqueFinal: number; receita: number;
  custoAcai: number; receitaAcai: number; kg: number; receitaKg: number;
}): ResultadoCmv {
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const cmv = r2(p.estoqueInicial + p.compras - p.estoqueFinal);
  const participacaoKg = p.receitaAcai > 0 ? Math.min(1, p.receitaKg / p.receitaAcai) : null;
  const custoKg = p.kg > 0 && participacaoKg != null ? r2((p.custoAcai * participacaoKg) / p.kg) : null;
  const precoMedioKg = p.kg > 0 ? r2(p.receitaKg / p.kg) : null;
  return {
    estoqueInicial: p.estoqueInicial, compras: p.compras, estoqueFinal: p.estoqueFinal, cmv,
    pctCmv: p.receita > 0 ? Math.round((cmv / p.receita) * 1000) / 10 : null,
    kg: p.kg, receitaKg: p.receitaKg, participacaoKg, custoKg, precoMedioKg,
    margemKg: custoKg != null && precoMedioKg ? Math.round(((precoMedioKg - custoKg) / precoMedioKg) * 1000) / 10 : null,
  };
}
