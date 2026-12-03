/**
 * Relatório financeiro em planilha (.xlsx) com a marca do Tropical Açaí.
 * Abas: Resumo · Vendas por dia · Entradas e saídas · Contas · Mais vendidos.
 * Os números vêm das mesmas funções do painel (resultado_periodo / extrato), então batem com a tela.
 */
import type { Worksheet, Workbook, Cell, Fill, Borders } from "exceljs";
import { PAGAMENTO } from "@/lib/pedidos/comanda";
import { supabaseNavegador } from "@/lib/supabase/client";
import { formaTexto, ORIGEM } from "./Extrato";
import { CAT_CONTA, CATEGORIAS, PAGO_COM } from "./estoqueComum";

type Resultado = {
  de: string; ate: string; vendas_sistema: number; vendas_caderno: number; dias_caderno: number; pedidos: number; ticket_medio: number;
  taxas_cartao: number; externas_bruto: number; externas_liquido: number; compras: number; despesas: number; contas_abertas: number; devido_aos_donos: number;
  por_canal: { canal: string; total: number; pedidos: number }[];
  por_forma: { forma: string; total: number; percentual: number; taxa: number }[];
  compras_por_categoria: { categoria: string; total: number }[];
  despesas_por_categoria: { categoria: string; total: number; pago: boolean }[];
  vendas_por_dia: { data: string; pedidos: number; sistema: number; caderno: number; externas: number }[];
  mais_vendidos: { nome: string; quantidade: number; total: number }[];
};
type Linha = { data: string; tipo: "entrada" | "saida"; origem: string; descricao: string; categoria: string; forma: string | null; pago_com: string | null; valor: number };
type Conta = { descricao: string; categoria: string; valor: number; vencimento: string; pago_em: string | null; pago_com: string | null };

export type TipoRelatorio = "mensal" | "semanal";

const COR = { escuro: "FF2A0A44", roxo: "FF421268", lima: "FF9ACD1F", lilas: "FFF6F1F9", lilas2: "FFEDE3F4", cinza: "FF6B5A78", vermelho: "FFB42318", verde: "FF2E7D32", branco: "FFFFFFFF" };
const MOEDA = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const CANAL: Record<string, string> = { site: "Site", balcao: "Balcão", whatsapp: "WhatsApp", caderno: "Caderno (antes do sistema)" };
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const dataXls = (d: string) => new Date(`${d}T12:00:00Z`);
const n = (v: unknown) => Number(v ?? 0);
const solido = (argb: string): Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const linhaFina: Partial<Borders> = { bottom: { style: "thin", color: { argb: "FFE2D6EA" } } };

export function tituloPeriodo(tipo: TipoRelatorio, de: string, ate: string) {
  if (tipo === "mensal") { const m = MESES[Number(de.slice(5, 7)) - 1]; return `${m.charAt(0).toUpperCase()}${m.slice(1)} de ${de.slice(0, 4)}`; }
  return `Semana de ${de.slice(8, 10)}/${de.slice(5, 7)} a ${br(ate)}`;
}

/** Faixa da marca no topo de cada aba: fundo açaí, logo e título. */
function cabecalho(ws: Worksheet, logo: number | null, titulo: string, sub: string, ultimaCol: number) {
  for (let r = 1; r <= 4; r++) { ws.getRow(r).height = r === 1 || r === 4 ? 12 : 26; for (let c = 1; c <= ultimaCol; c++) ws.getCell(r, c).fill = solido(COR.escuro); }
  ws.getRow(5).height = 4; for (let c = 1; c <= ultimaCol; c++) ws.getCell(5, c).fill = solido(COR.lima);
  if (logo != null) ws.addImage(logo, { tl: { col: 1, row: 0.15 }, ext: { width: 104, height: 68 }, editAs: "absolute" });
  const t = ws.getCell(2, ultimaCol - 1); t.value = titulo; t.font = { name: "Calibri", size: 16, bold: true, color: { argb: COR.branco } }; t.alignment = { horizontal: "right", vertical: "middle" };
  const s = ws.getCell(3, ultimaCol - 1); s.value = sub; s.font = { name: "Calibri", size: 12, bold: true, color: { argb: COR.lima } }; s.alignment = { horizontal: "right", vertical: "middle" };
}

function secao(ws: Worksheet, row: number, texto: string, de: number, ate: number) {
  const c = ws.getCell(row, de); c.value = texto; c.font = { size: 13, bold: true, color: { argb: COR.roxo } };
  for (let i = de; i <= ate; i++) ws.getCell(row, i).border = { bottom: { style: "medium", color: { argb: COR.lima } } };
  ws.getRow(row).height = 22;
}

function cabecalhoTabela(ws: Worksheet, row: number, titulos: string[], de: number, direita: number[] = []) {
  titulos.forEach((t, i) => {
    const c = ws.getCell(row, de + i); c.value = t; c.fill = solido(COR.roxo); c.font = { bold: true, color: { argb: COR.branco } };
    c.alignment = { vertical: "middle", horizontal: direita.includes(i) ? "right" : "left", indent: 1 };
  });
  ws.getRow(row).height = 22;
}

function zebra(ws: Worksheet, row: number, de: number, ate: number, i: number) {
  for (let c = de; c <= ate; c++) { const cell = ws.getCell(row, c); if (i % 2) cell.fill = solido(COR.lilas); cell.border = linhaFina; cell.alignment = { ...(cell.alignment ?? {}), vertical: "middle", indent: 1 }; }
}

function total(ws: Worksheet, row: number, de: number, ate: number) {
  for (let c = de; c <= ate; c++) { const cell = ws.getCell(row, c); cell.fill = solido(COR.lilas2); cell.font = { bold: true, color: { argb: COR.escuro } }; cell.border = { top: { style: "thin", color: { argb: COR.roxo } } }; cell.alignment = { ...(cell.alignment ?? {}), vertical: "middle", indent: 1 }; }
  ws.getRow(row).height = 20;
}

const moeda = (c: Cell) => { c.numFmt = MOEDA; c.alignment = { horizontal: "right", vertical: "middle", indent: 1 }; };

function impressao(ws: Worksheet, deitado: boolean) {
  ws.pageSetup = { paperSize: 9, orientation: deitado ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 } };
  ws.headerFooter = { oddFooter: "&L&8Tropical Açaí · Sousa-PB&R&8Página &P de &N" };
  ws.views = [{ showGridLines: false }];
}

export async function gerarRelatorio(tipo: TipoRelatorio, de: string, ate: string, hoje: string, agora: string) {
  const sb = supabaseNavegador();
  const [res, ext, ct] = await Promise.all([
    sb.rpc("resultado_periodo", { p_de: de, p_ate: ate }),
    sb.rpc("extrato", { p_de: de, p_ate: ate }),
    sb.from("contas").select("descricao,categoria,valor,vencimento,pago_em,pago_com").or(`and(vencimento.gte.${de},vencimento.lte.${ate}),and(pago_em.is.null,vencimento.lte.${ate})`).order("vencimento"),
  ]);
  const erro = res.error ?? ext.error ?? ct.error;
  if (erro) throw new Error(erro.message);
  if (!res.data) throw new Error("Sem permissão para o financeiro.");
  const r = res.data as Resultado;
  const linhas = (ext.data ?? []) as Linha[];
  const contas = (ct.data ?? []) as Conta[];

  const ExcelJS = (await import("exceljs")).default;
  const wb: Workbook = new ExcelJS.Workbook();
  wb.creator = "Tropical Açaí"; wb.created = new Date();
  let logo: number | null = null;
  try { const buf = await fetch("/img/logo.png").then((x) => x.arrayBuffer()); logo = wb.addImage({ buffer: buf, extension: "png" }); } catch { /* sem logo, segue */ }

  const titulo = tipo === "mensal" ? "Relatório mensal" : "Relatório semanal";
  const periodo = tituloPeriodo(tipo, de, ate);
  const caderno = n(r.vendas_caderno), comIfood = n(r.externas_bruto) - n(r.externas_liquido);
  const receita = n(r.vendas_sistema) + caderno + n(r.externas_bruto);
  const resultado = receita - n(r.taxas_cartao) - comIfood - n(r.compras) - n(r.despesas);

  /* ---------------- Resumo ---------------- */
  const ws = wb.addWorksheet("Resumo", { properties: { tabColor: { argb: COR.roxo } } });
  ws.columns = [{ width: 2 }, { width: 38 }, { width: 17 }, { width: 17 }, { width: 19 }, { width: 2 }];
  cabecalho(ws, logo, titulo, periodo, 6);
  let row = 7;
  const info = ws.getCell(row, 2); info.value = `Período: ${br(de)} a ${br(ate)}  ·  Gerado em ${agora}`; info.font = { italic: true, size: 9, color: { argb: COR.cinza } };

  // Indicadores
  row = 9;
  const kpis: [string, number, string][] = [["Vendas", receita, `${r.pedidos} pedidos · ticket médio`], ["Compras", n(r.compras), receita ? `${Math.round((n(r.compras) / receita) * 100)}% das vendas` : ""], ["Despesas fixas", n(r.despesas), ""], ["Resultado", resultado, resultado >= 0 ? "positivo" : "negativo"]];
  kpis.forEach(([rot, val, dica], i) => {
    const col = 2 + i;
    const a = ws.getCell(row, col); a.value = rot; a.font = { size: 9, bold: true, color: { argb: COR.cinza } }; a.fill = solido(COR.lilas); a.alignment = { indent: 1, vertical: "middle" };
    const b = ws.getCell(row + 1, col); b.value = val; moeda(b); b.alignment = { horizontal: "left", indent: 1, vertical: "middle" };
    b.font = { size: 15, bold: true, color: { argb: i === 3 ? (resultado >= 0 ? COR.verde : COR.vermelho) : COR.escuro } }; b.fill = solido(i === 3 ? (resultado >= 0 ? "FFEAF5D3" : "FFFDECEA") : COR.lilas);
    const c = ws.getCell(row + 2, col); c.value = i === 0 ? `${r.pedidos} pedidos · ticket ${Number(r.ticket_medio).toFixed(2).replace(".", ",")}` : dica; c.font = { size: 8, color: { argb: COR.cinza } }; c.fill = solido(i === 3 ? (resultado >= 0 ? "FFEAF5D3" : "FFFDECEA") : COR.lilas); c.alignment = { indent: 1 };
  });
  ws.getRow(row + 1).height = 26;

  // Demonstrativo
  row = 14; secao(ws, row, "Como chegou no resultado", 2, 5); row++;
  const dre: [string, number, boolean][] = [
    ["Vendas no sistema (balcão, site e WhatsApp)", n(r.vendas_sistema), false],
    ...(caderno ? [[`Vendas anotadas no caderno (${r.dias_caderno} dia(s))`, caderno, false] as [string, number, boolean]] : []),
    ...(n(r.externas_bruto) ? [["Vendas iFood (bruto)", n(r.externas_bruto), false] as [string, number, boolean]] : []),
    ["(−) Taxas da maquininha e do site", -n(r.taxas_cartao), true],
    ...(comIfood ? [["(−) Comissão e taxas iFood", -comIfood, true] as [string, number, boolean]] : []),
    ["(−) Compras (mercadoria, descartáveis, mercado)", -n(r.compras), true],
    ["(−) Despesas fixas do período", -n(r.despesas), true],
  ];
  const ini = row;
  dre.forEach(([rot, val], i) => {
    ws.mergeCells(row, 2, row, 4); const a = ws.getCell(row, 2); a.value = rot;
    const b = ws.getCell(row, 5); b.value = val; moeda(b);
    zebra(ws, row, 2, 5, i); row++;
  });
  ws.mergeCells(row, 2, row, 4); ws.getCell(row, 2).value = "= Resultado";
  const cr = ws.getCell(row, 5); cr.value = { formula: `SUM(E${ini}:E${row - 1})`, result: resultado }; moeda(cr);
  total(ws, row, 2, 5); cr.font = { bold: true, size: 12, color: { argb: resultado >= 0 ? COR.verde : COR.vermelho } };
  row += 2;

  // Formas de pagamento
  secao(ws, row, "Vendas por forma de pagamento", 2, 5); row++;
  cabecalhoTabela(ws, row, ["Forma", "Vendido", "Taxa (%)", "Taxa (R$)"], 2, [1, 2, 3]); row++;
  const f0 = row;
  r.por_forma.forEach((f, i) => {
    ws.getCell(row, 2).value = PAGAMENTO[f.forma] ?? f.forma;
    const a = ws.getCell(row, 3); a.value = n(f.total); moeda(a);
    const b = ws.getCell(row, 4); b.value = n(f.percentual) / 100; b.numFmt = "0.00%"; b.alignment = { horizontal: "right" };
    const c = ws.getCell(row, 5); c.value = n(f.taxa); moeda(c);
    zebra(ws, row, 2, 5, i); row++;
  });
  if (!r.por_forma.length) { ws.getCell(row, 2).value = "Sem vendas no período"; row++; }
  ws.getCell(row, 2).value = "Total";
  const t1 = ws.getCell(row, 3); t1.value = { formula: `SUM(C${f0}:C${row - 1})`, result: r.por_forma.reduce((s, f) => s + n(f.total), 0) }; moeda(t1);
  const t2 = ws.getCell(row, 5); t2.value = { formula: `SUM(E${f0}:E${row - 1})`, result: n(r.taxas_cartao) }; moeda(t2);
  total(ws, row, 2, 5); row += 2;

  // Canais
  secao(ws, row, "Vendas por canal", 2, 5); row++;
  cabecalhoTabela(ws, row, ["Canal", "Pedidos", "", "Vendido"], 2, [1, 3]); row++;
  r.por_canal.forEach((c, i) => {
    ws.getCell(row, 2).value = CANAL[c.canal] ?? c.canal;
    const a = ws.getCell(row, 3); a.value = n(c.pedidos); a.alignment = { horizontal: "right" };
    const b = ws.getCell(row, 5); b.value = n(c.total); moeda(b);
    zebra(ws, row, 2, 5, i); row++;
  });
  if (n(r.externas_bruto)) { ws.getCell(row, 2).value = "iFood (lançado à parte)"; const b = ws.getCell(row, 5); b.value = n(r.externas_bruto); moeda(b); zebra(ws, row, 2, 5, r.por_canal.length); row++; }
  row++;

  // Para onde foi o dinheiro
  secao(ws, row, "Para onde foi o dinheiro", 2, 5); row++;
  cabecalhoTabela(ws, row, ["Categoria", "Tipo", "Situação", "Valor"], 2, [3]); row++;
  const g0 = row; let gi = 0;
  r.compras_por_categoria.forEach((c) => { ws.getCell(row, 2).value = CATEGORIAS[c.categoria] ?? "Sem insumo (limpeza, outros)"; ws.getCell(row, 3).value = "Compra"; const v = ws.getCell(row, 5); v.value = n(c.total); moeda(v); zebra(ws, row, 2, 5, gi++); row++; });
  r.despesas_por_categoria.forEach((c) => { ws.getCell(row, 2).value = CAT_CONTA[c.categoria] ?? c.categoria; ws.getCell(row, 3).value = "Despesa fixa"; const s = ws.getCell(row, 4); s.value = c.pago ? "Pago" : "A pagar"; s.font = { bold: !c.pago, color: { argb: c.pago ? COR.verde : COR.vermelho } }; const v = ws.getCell(row, 5); v.value = n(c.total); moeda(v); zebra(ws, row, 2, 5, gi++); row++; });
  if (!gi) { ws.getCell(row, 2).value = "Nada lançado no período"; row++; }
  ws.getCell(row, 2).value = "Total";
  const tg = ws.getCell(row, 5); tg.value = { formula: `SUM(E${g0}:E${row - 1})`, result: n(r.compras) + n(r.despesas) }; moeda(tg);
  total(ws, row, 2, 5); row += 2;

  // Pendências
  secao(ws, row, "Pendências", 2, 5); row++;
  ([["Contas em aberto até o fim do período", n(r.contas_abertas)], ["A loja deve aos donos (pago do bolso)", n(r.devido_aos_donos)]] as [string, number][]).forEach(([rot, val], i) => {
    ws.mergeCells(row, 2, row, 4); ws.getCell(row, 2).value = rot; const v = ws.getCell(row, 5); v.value = val; moeda(v);
    if (val > 0) v.font = { bold: true, color: { argb: COR.vermelho } };
    zebra(ws, row, 2, 5, i); row++;
  });
  row++;
  ws.mergeCells(row, 2, row + 1, 5);
  const nota = ws.getCell(row, 2);
  nota.value = "Compras contam na data da compra (boleto também, mesmo pago depois). Despesas fixas contam pelo vencimento. Taxas calculadas com os percentuais cadastrados em “Fixas e taxas”.";
  nota.font = { size: 8, italic: true, color: { argb: COR.cinza } }; nota.alignment = { wrapText: true, vertical: "top" };
  impressao(ws, false);

  /* ---------------- Vendas por dia ---------------- */
  const wd = wb.addWorksheet("Vendas por dia", { properties: { tabColor: { argb: COR.lima } } });
  wd.columns = [{ width: 2 }, { width: 13 }, { width: 12 }, { width: 10 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 16 }, { width: 2 }];
  cabecalho(wd, logo, "Vendas por dia", periodo, 9);
  cabecalhoTabela(wd, 7, ["Data", "Dia", "Pedidos", "Sistema", "Caderno", "iFood", "Total"], 2, [2, 3, 4, 5, 6]);
  let rd = 8;
  r.vendas_por_dia.forEach((d, i) => {
    const a = wd.getCell(rd, 2); a.value = dataXls(d.data); a.numFmt = "dd/mm/yyyy";
    wd.getCell(rd, 3).value = DIAS[new Date(d.data + "T12:00:00Z").getUTCDay()];
    const p = wd.getCell(rd, 4); p.value = n(d.pedidos); p.alignment = { horizontal: "right" };
    [n(d.sistema), n(d.caderno), n(d.externas)].forEach((v, k) => { const c = wd.getCell(rd, 5 + k); c.value = v; moeda(c); });
    const t = wd.getCell(rd, 8); t.value = { formula: `SUM(E${rd}:G${rd})`, result: n(d.sistema) + n(d.caderno) + n(d.externas) }; moeda(t); t.font = { bold: true };
    zebra(wd, rd, 2, 8, i);
    if (n(d.sistema) + n(d.caderno) + n(d.externas) === 0) for (let c = 2; c <= 8; c++) wd.getCell(rd, c).font = { color: { argb: "FFA89BB3" } };
    rd++;
  });
  wd.getCell(rd, 2).value = "Total";
  for (const [col, letra] of [[4, "D"], [5, "E"], [6, "F"], [7, "G"], [8, "H"]] as [number, string][]) {
    const c = wd.getCell(rd, col); c.value = { formula: `SUM(${letra}8:${letra}${rd - 1})` }; if (col > 4) moeda(c); else c.alignment = { horizontal: "right" };
  }
  total(wd, rd, 2, 8);
  const dm = wd.getCell(rd + 2, 2); dm.value = "Média por dia aberto"; dm.font = { bold: true, color: { argb: COR.roxo } };
  const dv = wd.getCell(rd + 2, 8); dv.value = { formula: `IFERROR(AVERAGEIF(H8:H${rd - 1},">0"),0)` }; moeda(dv); dv.font = { bold: true };
  wd.views = [{ state: "frozen", ySplit: 7, showGridLines: false }];
  wd.autoFilter = { from: { row: 7, column: 2 }, to: { row: rd - 1, column: 8 } };
  impressao(wd, false); wd.views = [{ state: "frozen", ySplit: 7, showGridLines: false }];

  /* ---------------- Entradas e saídas ---------------- */
  const we = wb.addWorksheet("Entradas e saídas", { properties: { tabColor: { argb: COR.roxo } } });
  we.columns = [{ width: 2 }, { width: 12 }, { width: 10 }, { width: 14 }, { width: 42 }, { width: 22 }, { width: 24 }, { width: 20 }, { width: 15 }, { width: 2 }];
  cabecalho(we, logo, "Entradas e saídas", periodo, 10);
  cabecalhoTabela(we, 7, ["Data", "Tipo", "Origem", "Descrição", "Categoria", "Forma", "Pago com", "Valor"], 2, [7]);
  let re = 8;
  linhas.forEach((l, i) => {
    const a = we.getCell(re, 2); a.value = dataXls(l.data); a.numFmt = "dd/mm/yyyy";
    const tp = we.getCell(re, 3); tp.value = l.tipo === "entrada" ? "Entrada" : "Saída"; tp.font = { bold: true, color: { argb: l.tipo === "entrada" ? COR.verde : COR.vermelho } };
    we.getCell(re, 4).value = ORIGEM[l.origem] ?? l.origem;
    we.getCell(re, 5).value = l.descricao;
    we.getCell(re, 6).value = l.tipo === "entrada" ? "" : CAT_CONTA[l.categoria] ?? CATEGORIAS[l.categoria] ?? l.categoria.charAt(0).toUpperCase() + l.categoria.slice(1);
    we.getCell(re, 7).value = formaTexto(l.forma);
    we.getCell(re, 8).value = l.pago_com ? PAGO_COM[l.pago_com] ?? l.pago_com : "";
    const v = we.getCell(re, 9); v.value = l.tipo === "saida" ? -n(l.valor) : n(l.valor); moeda(v);
    zebra(we, re, 2, 9, i); re++;
  });
  if (!linhas.length) { we.getCell(re, 2).value = "Nenhum lançamento no período"; re++; }
  const ult = re - 1;
  ([["Entradas", `SUMIF(C8:C${ult},"Entrada",I8:I${ult})`], ["Saídas", `SUMIF(C8:C${ult},"Saída",I8:I${ult})`], ["Saldo do período", `SUM(I8:I${ult})`]] as [string, string][]).forEach(([rot, f], k) => {
    const rr = re + 1 + k; we.mergeCells(rr, 2, rr, 8); we.getCell(rr, 2).value = rot; we.getCell(rr, 2).alignment = { horizontal: "right", indent: 1 };
    const c = we.getCell(rr, 9); c.value = { formula: f }; moeda(c);
    if (k === 2) total(we, rr, 2, 9); else for (let cc = 2; cc <= 9; cc++) we.getCell(rr, cc).font = { bold: true, color: { argb: COR.roxo } };
  });
  we.autoFilter = { from: { row: 7, column: 2 }, to: { row: Math.max(8, ult), column: 9 } };
  impressao(we, true); we.views = [{ state: "frozen", ySplit: 7, showGridLines: false }];

  /* ---------------- Contas ---------------- */
  const wc = wb.addWorksheet("Contas", { properties: { tabColor: { argb: COR.lima } } });
  wc.columns = [{ width: 2 }, { width: 13 }, { width: 38 }, { width: 18 }, { width: 15 }, { width: 14 }, { width: 13 }, { width: 22 }, { width: 2 }];
  cabecalho(wc, logo, "Contas a pagar", periodo, 9);
  cabecalhoTabela(wc, 7, ["Vencimento", "Descrição", "Categoria", "Valor", "Situação", "Pago em", "Pago com"], 2, [3]);
  let rc = 8;
  contas.forEach((c, i) => {
    const a = wc.getCell(rc, 2); a.value = dataXls(c.vencimento); a.numFmt = "dd/mm/yyyy";
    wc.getCell(rc, 3).value = c.descricao;
    wc.getCell(rc, 4).value = CAT_CONTA[c.categoria] ?? c.categoria;
    const v = wc.getCell(rc, 5); v.value = n(c.valor); moeda(v);
    const vencida = !c.pago_em && c.vencimento < hoje;
    const s = wc.getCell(rc, 6); s.value = c.pago_em ? "Paga" : vencida ? "Vencida" : "A pagar";
    s.font = { bold: true, color: { argb: c.pago_em ? COR.verde : vencida ? COR.vermelho : "FFB26A00" } };
    if (c.pago_em) { const p = wc.getCell(rc, 7); p.value = dataXls(c.pago_em); p.numFmt = "dd/mm/yyyy"; }
    wc.getCell(rc, 8).value = c.pago_com ? PAGO_COM[c.pago_com] ?? c.pago_com : "";
    zebra(wc, rc, 2, 8, i); rc++;
  });
  if (!contas.length) { wc.getCell(rc, 2).value = "Nenhuma conta no período"; rc++; }
  ([["Total", `SUM(E8:E${rc - 1})`], ["Pago", `SUMIF(F8:F${rc - 1},"Paga",E8:E${rc - 1})`], ["Em aberto", `SUM(E8:E${rc - 1})-SUMIF(F8:F${rc - 1},"Paga",E8:E${rc - 1})`]] as [string, string][]).forEach(([rot, f], k) => {
    const rr = rc + 1 + k; wc.mergeCells(rr, 2, rr, 4); wc.getCell(rr, 2).value = rot; wc.getCell(rr, 2).alignment = { horizontal: "right", indent: 1 };
    const c = wc.getCell(rr, 5); c.value = { formula: f }; moeda(c);
    if (k === 0) total(wc, rr, 2, 8); else for (let cc = 2; cc <= 5; cc++) wc.getCell(rr, cc).font = { bold: true, color: { argb: k === 2 ? COR.vermelho : COR.verde } };
  });
  impressao(wc, true); wc.views = [{ state: "frozen", ySplit: 7, showGridLines: false }];

  /* ---------------- Mais vendidos ---------------- */
  const wm = wb.addWorksheet("Mais vendidos", { properties: { tabColor: { argb: COR.roxo } } });
  wm.columns = [{ width: 2 }, { width: 6 }, { width: 40 }, { width: 13 }, { width: 16 }, { width: 14 }, { width: 2 }];
  cabecalho(wm, logo, "Mais vendidos", periodo, 7);
  cabecalhoTabela(wm, 7, ["#", "Produto", "Quantidade", "Vendido", "% das vendas"], 2, [2, 3, 4]);
  let rm = 8;
  r.mais_vendidos.forEach((m, i) => {
    const a = wm.getCell(rm, 2); a.value = i + 1; a.font = { bold: true, color: { argb: COR.roxo } };
    wm.getCell(rm, 3).value = m.nome;
    const q = wm.getCell(rm, 4); q.value = n(m.quantidade); q.alignment = { horizontal: "right" };
    const v = wm.getCell(rm, 5); v.value = n(m.total); moeda(v);
    const p = wm.getCell(rm, 6); p.value = { formula: `IFERROR(E${rm}/${n(r.vendas_sistema) || 1},0)`, result: n(r.vendas_sistema) ? n(m.total) / n(r.vendas_sistema) : 0 }; p.numFmt = "0.0%"; p.alignment = { horizontal: "right" };
    zebra(wm, rm, 2, 6, i); rm++;
  });
  if (!r.mais_vendidos.length) { wm.getCell(rm, 3).value = "Sem vendas no sistema no período"; rm++; }
  const nm = wm.getCell(rm + 1, 3); nm.value = "Só vendas registradas no sistema (balcão, site e WhatsApp). Percentual sobre as vendas do sistema no período.";
  nm.font = { size: 8, italic: true, color: { argb: COR.cinza } };
  impressao(wm, false); wm.views = [{ state: "frozen", ySplit: 7, showGridLines: false }];

  // Mesma fonte em tudo (célula sem fonte definida abre com fonte serifada em alguns programas)
  wb.eachSheet((folha) => folha.eachRow({ includeEmpty: true }, (linha) => linha.eachCell({ includeEmpty: true }, (c) => { c.font = { name: "Calibri", size: 10, ...(c.font ?? {}) }; })));

  const buf = await wb.xlsx.writeBuffer();
  const nome = tipo === "mensal" ? `Tropical-Acai_Relatorio-mensal_${de.slice(0, 7)}.xlsx` : `Tropical-Acai_Relatorio-semanal_${de}_a_${ate}.xlsx`;
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return nome;
}
