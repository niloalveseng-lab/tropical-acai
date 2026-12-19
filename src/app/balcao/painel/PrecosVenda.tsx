"use client";
import { useMemo, useState } from "react";
import { brl, type Dados } from "./comum";

type Linha = { grupo: string; nome: string; detalhe: string; preco: number; ativo: boolean; esgotado?: boolean };

/** Lista de todos os produtos do cardápio com o preço de venda, para consulta e impressão. */
export default function PrecosVenda({ dados }: { dados: Dados }) {
  const [busca, setBusca] = useState("");
  const [inativos, setInativos] = useState(false);
  const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

  const linhas = useMemo(() => {
    const l: Linha[] = [];
    for (const t of dados.tamanhos) l.push({ grupo: "Açaí", nome: `${t.embalagem} ${t.rotulo}`, detalhe: `${t.acomp_inclusos} acompanhamentos inclusos`, preco: Number(t.preco), ativo: t.ativo });
    if (dados.config.preco_kg) l.push({ grupo: "Açaí", nome: "Açaí no quilo", detalhe: "por kg", preco: Number(dados.config.preco_kg), ativo: true });
    if (dados.config.acomp_extra) l.push({ grupo: "Açaí", nome: "Acompanhamento extra", detalhe: "além dos inclusos", preco: Number(dados.config.acomp_extra), ativo: true });
    for (const a of dados.addons.filter((x) => Number(x.preco_adicional) > 0)) {
      const g = dados.grupos.find((x) => x.id === a.group_id);
      l.push({ grupo: "Adicionais pagos", nome: a.nome, detalhe: g?.nome ?? "", preco: Number(a.preco_adicional), ativo: a.ativo, esgotado: a.esgotado_em === hoje });
    }
    for (const c of dados.categorias) for (const p of dados.produtos.filter((x) => x.category_id === c.id)) {
      const esg = p.esgotado_em === hoje;
      if (p.kind === "opcoes" && p.tamanhos?.length) for (const t of p.tamanhos) l.push({ grupo: c.nome, nome: p.nome, detalhe: t.nome, preco: Number(t.preco), ativo: p.ativo, esgotado: esg });
      else if (p.preco != null) l.push({ grupo: c.nome, nome: p.nome, detalhe: p.descricao ?? "", preco: Number(p.preco), ativo: p.ativo, esgotado: esg });
    }
    for (const p of dados.promos) l.push({ grupo: "Promoções", nome: p.nome, detalhe: p.tamanho, preco: Number(p.preco), ativo: p.ativo });
    return l;
  }, [dados, hoje]);

  const termo = busca.trim().toLowerCase();
  const visiveis = linhas.filter((x) => (inativos || x.ativo) && (!termo || `${x.nome} ${x.detalhe} ${x.grupo}`.toLowerCase().includes(termo)));
  const grupos = [...new Set(visiveis.map((x) => x.grupo))];

  return (
    <section className="rounded-3xl bg-white p-4 shadow-sm sm:p-5 print:shadow-none">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <h2 className="mr-auto text-lg font-extrabold text-roxo">Produtos e preços de venda</h2>
        <input aria-label="Buscar produto" className="campo !w-48 !py-1.5 text-sm" placeholder="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <label className="flex items-center gap-1.5 text-xs font-bold text-roxo/70"><input type="checkbox" className="accent-roxo" checked={inativos} onChange={(e) => setInativos(e.target.checked)} />mostrar ocultos</label>
        <button onClick={() => window.print()} className="rounded-full bg-roxo/10 px-3 py-1.5 text-xs font-extrabold text-roxo">Imprimir</button>
      </div>
      <p className="mt-1 text-xs text-roxo/60 print:hidden">{visiveis.length} preços · para mudar um preço, use a aba Cardápio e preços.</p>
      <h2 className="hidden text-xl font-extrabold print:block">Tropical Açaí — tabela de preços</h2>
      <div className="mt-3 space-y-4">
        {grupos.map((g) => (
          <div key={g}>
            <h3 className="border-b border-roxo/10 py-1 text-sm font-extrabold text-roxo/70">{g}</h3>
            <table className="w-full table-fixed text-sm">
              <colgroup><col className="w-[46%]" /><col /><col className="w-28" /></colgroup>
              <tbody className="divide-y divide-roxo/5">
                {visiveis.filter((x) => x.grupo === g).map((x, i) => (
                  <tr key={i} className={!x.ativo ? "opacity-50" : ""}>
                    <td className="py-1.5 pr-2 font-semibold">{x.nome}{x.esgotado && <span className="ml-1.5 rounded bg-red-100 px-1 text-[10px] font-bold text-red-700">esgotado hoje</span>}{!x.ativo && <span className="ml-1.5 text-[10px] font-bold text-roxo/50">oculto</span>}</td>
                    <td className="py-1.5 pr-2 text-xs text-roxo/60">{x.detalhe}</td>
                    <td className="py-1.5 text-right font-extrabold tabular-nums">{brl(x.preco)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        {!grupos.length && <p className="py-6 text-center text-sm font-semibold text-roxo/50">Nada encontrado.</p>}
      </div>
    </section>
  );
}
