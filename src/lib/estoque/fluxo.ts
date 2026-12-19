/** Análise do fluxo de compras por insumo: de quanto em quanto tempo compra, quanto, quanto gasta e quando deve comprar de novo. */

export type CompraLinha = { insumo_id: string; data: string; qtd: number; valor: number; fornecedor: string | null };
export type InsumoBase = { id: string; nome: string; unidade: string; categoria: string; estoque: number; minimo: number; frequencia: string; fornecedor: string | null; ativo: boolean };

export type Fluxo = {
  insumo: InsumoBase;
  compras: number;            // dias distintos com compra
  primeira: string; ultima: string;
  intervaloMedio: number | null;   // dias entre compras
  qtdMedia: number;           // por compra
  qtdTotal: number; gasto: number;
  consumoDia: number | null;  // estimado
  coberturaDias: number | null;    // quanto o estoque atual dura
  proxima: string | null;     // data prevista da próxima compra
  diasParaProxima: number | null;
  sugestao: number | null;    // quanto comprar para cobrir um intervalo
  precoPrimeiro: number | null; precoUltimo: number | null; variacaoPreco: number | null; // %
  fornecedorPrincipal: string | null;
  situacao: "atrasada" | "semana" | "ok" | "sem_dados";
};

const DIA = 86_400_000;
const FREQ_DIAS: Record<string, number> = { semanal: 7, quinzenal: 15, mensal: 30 };
const d = (iso: string) => new Date(iso.slice(0, 10) + "T12:00:00Z").getTime();
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const r1 = (v: number) => Math.round(v * 10) / 10;

export function analisarFluxo(linhas: CompraLinha[], insumos: InsumoBase[], hoje: string): Fluxo[] {
  const porInsumo = new Map<string, CompraLinha[]>();
  for (const l of linhas) { if (!l.insumo_id || !(l.qtd > 0)) continue; const a = porInsumo.get(l.insumo_id) ?? []; a.push(l); porInsumo.set(l.insumo_id, a); }
  const tHoje = d(hoje);
  const out: Fluxo[] = [];
  for (const ins of insumos) {
    const ls = (porInsumo.get(ins.id) ?? []).sort((a, b) => a.data.localeCompare(b.data));
    if (!ls.length) { if (ins.ativo) out.push(vazio(ins)); continue; }
    // Junta compras do mesmo dia.
    const dias = new Map<string, { qtd: number; valor: number }>();
    const forn = new Map<string, number>();
    for (const l of ls) {
      const k = l.data.slice(0, 10); const x = dias.get(k) ?? { qtd: 0, valor: 0 }; x.qtd += l.qtd; x.valor += l.valor; dias.set(k, x);
      if (l.fornecedor) forn.set(l.fornecedor, (forn.get(l.fornecedor) ?? 0) + l.valor);
    }
    const datas = [...dias.keys()].sort();
    const n = datas.length;
    const qtdTotal = [...dias.values()].reduce((s, x) => s + x.qtd, 0);
    const gasto = [...dias.values()].reduce((s, x) => s + x.valor, 0);
    const primeira = datas[0], ultima = datas[n - 1];
    const intervaloMedio = n >= 2 ? (d(ultima) - d(primeira)) / DIA / (n - 1) : null;
    // Consumo: o que foi comprado antes da última compra foi gasto entre a primeira e a última.
    const qtdAntesUltima = qtdTotal - dias.get(ultima)!.qtd;
    const consumoDia = n >= 2 && d(ultima) > d(primeira) ? qtdAntesUltima / ((d(ultima) - d(primeira)) / DIA) : null;
    const coberturaDias = consumoDia && consumoDia > 0 ? Number(ins.estoque) / consumoDia : null;
    // Próxima compra: o que vier primeiro entre o ritmo de compras e o fim do estoque (se o estoque estiver contado).
    // Com uma compra só, usa a frequência do cadastro como ritmo provisório.
    const ritmo = intervaloMedio ?? FREQ_DIAS[ins.frequencia] ?? null;
    let tProx: number | null = ritmo != null ? d(ultima) + ritmo * DIA : null;
    if (coberturaDias != null && Number(ins.estoque) > 0) { const fim = tHoje + coberturaDias * DIA; tProx = tProx == null ? fim : Math.min(tProx, fim); }
    const diasParaProxima = tProx != null ? Math.round((tProx - tHoje) / DIA) : null;
    const pUn = (k: string) => { const x = dias.get(k)!; return x.qtd > 0 && x.valor > 0 ? x.valor / x.qtd : null; };
    const precoPrimeiro = pUn(primeira), precoUltimo = pUn(ultima);
    out.push({
      insumo: ins, compras: n, primeira, ultima,
      intervaloMedio: intervaloMedio != null ? r1(intervaloMedio) : null,
      qtdMedia: qtdTotal / n, qtdTotal, gasto,
      consumoDia, coberturaDias: coberturaDias != null ? r1(coberturaDias) : null,
      proxima: tProx != null ? iso(tProx) : null, diasParaProxima,
      sugestao: consumoDia && intervaloMedio ? Math.max(0, consumoDia * intervaloMedio - Math.max(0, Number(ins.estoque) - consumoDia * Math.max(0, diasParaProxima ?? 0))) : null,
      precoPrimeiro, precoUltimo,
      variacaoPreco: precoPrimeiro && precoUltimo && n >= 2 ? r1(((precoUltimo - precoPrimeiro) / precoPrimeiro) * 100) : null,
      fornecedorPrincipal: [...forn.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ins.fornecedor,
      situacao: diasParaProxima == null ? "sem_dados" : diasParaProxima < 0 ? "atrasada" : diasParaProxima <= 7 ? "semana" : "ok",
    });
  }
  const ordem = { atrasada: 0, semana: 1, ok: 2, sem_dados: 3 } as const;
  return out.sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || (a.diasParaProxima ?? 999) - (b.diasParaProxima ?? 999) || b.gasto - a.gasto);
}

function vazio(ins: InsumoBase): Fluxo {
  return { insumo: ins, compras: 0, primeira: "", ultima: "", intervaloMedio: null, qtdMedia: 0, qtdTotal: 0, gasto: 0, consumoDia: null, coberturaDias: null, proxima: null, diasParaProxima: null, sugestao: null, precoPrimeiro: null, precoUltimo: null, variacaoPreco: null, fornecedorPrincipal: ins.fornecedor, situacao: "sem_dados" };
}

/** Gasto em compras por semana (segunda a domingo), das mais antigas para as mais novas. */
export function gastoPorSemana(linhas: { data: string; valor: number }[], hoje: string, semanas = 12): { inicio: string; valor: number }[] {
  const t = d(hoje); const dow = (new Date(t).getUTCDay() + 6) % 7; const seg = t - dow * DIA;
  const baldes = Array.from({ length: semanas }, (_, i) => ({ inicio: iso(seg - (semanas - 1 - i) * 7 * DIA), valor: 0 }));
  for (const l of linhas) { const i = Math.floor((d(l.data) - (seg - (semanas - 1) * 7 * DIA)) / (7 * DIA)); if (i >= 0 && i < semanas) baldes[i].valor += l.valor; }
  return baldes;
}

/** Em que dia da semana as compras costumam acontecer (contagem de compras). */
export function comprasPorDiaSemana(datas: string[]): number[] {
  const c = [0, 0, 0, 0, 0, 0, 0];
  for (const x of new Set(datas.map((s) => s.slice(0, 10)))) c[(new Date(d(x)).getUTCDay() + 6) % 7]++;
  return c; // seg..dom
}
