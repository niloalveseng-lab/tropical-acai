/**
 * Detecta lançamentos de estoque com cara de erro de unidade — o caso mais comum é digitar gramas
 * (ou a quantidade de unidades, como 12 morangos) num item medido em kg ou litro.
 */
export type ItemBase = { nome: string; unidade: string; estoque: number; ultimo_custo: number | null };
export type Suspeita = { motivo: string; sugestao: number | null; valor: number };

const PESO = ["kg", "l"];
const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * @param q quantidade digitada (na unidade do item)
 * @param modo "contagem" = quanto tem agora; "perda" = quanto saiu
 * @param maiorCompra maior quantidade já comprada de uma vez (na unidade do item), se houver
 */
export function suspeitar(i: ItemBase, q: number, modo: "contagem" | "perda", maiorCompra?: number | null): Suspeita | null {
  if (!(q > 0)) return null;
  const custo = Number(i.ultimo_custo) || 0;
  const estoque = Math.max(0, Number(i.estoque) || 0);
  const peso = PESO.includes(i.unidade);
  const ref = Math.max(maiorCompra ?? 0, estoque, 0);
  const sugestao = peso ? Math.round((q / 1000) * 1000) / 1000 : null;
  const valor = modo === "perda" ? q * custo : Math.max(0, q - estoque) * custo;

  if (modo === "contagem") {
    if (peso && q >= 20 && (ref === 0 || q > ref * 5))
      return { motivo: `${fmt(q)} ${i.unidade} é muito mais do que costuma ter${ref ? ` (maior compra: ${fmt(ref)} ${i.unidade})` : ""}. Foi digitado em gramas?`, sugestao, valor };
    if (custo > 0 && valor > 300 && ref > 0 && q > ref * 3)
      return { motivo: `A contagem aumenta o estoque em ${brl(valor)}. Confira a quantidade.`, sugestao, valor };
    return null;
  }
  // perda
  if (estoque > 0 && q > estoque * 1.05)
    return { motivo: `A perda (${fmt(q)} ${i.unidade}) é maior que o estoque (${fmt(estoque)} ${i.unidade}).${peso ? " Foi digitado em gramas ou em unidades?" : ""}`, sugestao: peso ? sugestao : null, valor };
  if (peso && q >= 2 && (ref === 0 || q > ref * 0.5))
    return { motivo: `Perda de ${fmt(q)} ${i.unidade}${custo ? ` = ${brl(valor)}` : ""}. Foi digitado em gramas ou em unidades?`, sugestao, valor };
  if (custo > 0 && valor > 100)
    return { motivo: `Perda de ${brl(valor)}. Confira antes de salvar.`, sugestao: null, valor };
  return null;
}
