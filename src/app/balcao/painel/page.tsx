"use client";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useEquipe } from "@/lib/equipe/useEquipe";
import { carregarDados, type Aviso, type Dados } from "./comum";
import dynamic from "next/dynamic";

// Cada aba carrega só quando é aberta (o painel abre mais rápido no celular).
const carregando = () => <p className="py-10 text-center font-semibold text-roxo/60">Carregando…</p>;
const Esgotado = dynamic(() => import("./Esgotado"), { loading: carregando });
const Cardapio = dynamic(() => import("./Cardapio"), { loading: carregando });
const LojaConfig = dynamic(() => import("./LojaConfig"), { loading: carregando });
const Relatorios = dynamic(() => import("./Relatorios"), { loading: carregando });
const Lista = dynamic(() => import("./Lista"), { loading: carregando });
const Compras = dynamic(() => import("./Compras"), { loading: carregando });
const Estoque = dynamic(() => import("./Estoque"), { loading: carregando });
const Financeiro = dynamic(() => import("./Financeiro"), { loading: carregando });
const Fornecedores = dynamic(() => import("./Fornecedores"), { loading: carregando });

const ABAS = [
  { id: "esgotado", nome: "Esgotado hoje" },
  { id: "cardapio", nome: "Cardápio e preços" },
  { id: "loja", nome: "Loja e entrega" },
  { id: "lista", nome: "Lista de compras" },
  { id: "compras", nome: "Compras" },
  { id: "estoque", nome: "Estoque" },
  { id: "fornecedores", nome: "Fornecedores" },
  { id: "financeiro", nome: "Financeiro" },
  { id: "relatorios", nome: "Relatórios" },
] as const;

/** As abas agrupadas em seções. */
const SECOES = [
  { id: "operacao", nome: "Operação", icone: "⚡", abas: ["esgotado", "lista"] },
  { id: "cardapio", nome: "Cardápio", icone: "🍧", abas: ["cardapio", "loja"] },
  { id: "estoque", nome: "Compras e estoque", curto: "Estoque", icone: "📦", abas: ["compras", "estoque", "fornecedores"] },
  { id: "financeiro", nome: "Financeiro", icone: "💰", abas: ["financeiro", "relatorios"] },
] as const;

/** Qual permissão libera cada aba. A lista de compras é de toda a equipe. */
const PERMISSAO_DA_ABA: Record<string, string | null> = { lista: null, compras: "financeiro", estoque: "estoque", fornecedores: "financeiro", financeiro: "financeiro" };

export default function Painel() {
  const eu = useEquipe();
  const [aba, setAba] = useState<(typeof ABAS)[number]["id"]>("esgotado");
  const [dados, setDados] = useState<Dados | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const avisar: Aviso = useCallback((tipo, texto) => {
    setAviso({ tipo, texto }); clearTimeout(timer.current);
    if (tipo === "ok") timer.current = setTimeout(() => setAviso(null), 2500);
  }, []);
  const recarregar = useCallback(() => carregarDados().then(setDados, (e) => avisar("erro", (e as Error).message)), [avisar]);
  useEffect(() => { if (eu) recarregar(); }, [eu, recarregar]);
  useEffect(() => { // /balcao/painel?aba=lista abre direto na aba
    const a = new URLSearchParams(window.location.search).get("aba");
    if (a && ABAS.some((x) => x.id === a)) setAba(a as (typeof ABAS)[number]["id"]);
  }, []);

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return <main className="grid min-h-dvh place-items-center p-6 text-center">O painel precisa do banco de dados (Supabase) configurado.</main>;
  if (!eu || !dados) return <main className="grid min-h-dvh place-items-center text-roxo">{aviso?.texto ?? "Carregando…"}</main>;
  const abas = ABAS.filter((a) => { const p = a.id in PERMISSAO_DA_ABA ? PERMISSAO_DA_ABA[a.id] : a.id; return p === null || eu.pode[p] || (p === "estoque" && eu.pode.financeiro); });
  if (!abas.length) return <main className="grid min-h-dvh place-items-center p-6 text-center"><div className="space-y-3"><p className="font-semibold">Você ainda não tem acesso a nenhuma parte do painel.</p><Link href="/balcao" className="botao">Voltar aos pedidos</Link></div></main>;
  const atual = abas.some((a) => a.id === aba) ? aba : abas[0].id;
  const secoes = SECOES.map((sc) => ({ ...sc, visiveis: abas.filter((a) => (sc.abas as readonly string[]).includes(a.id)) })).filter((sc) => sc.visiveis.length);
  const secao = secoes.find((sc) => sc.visiveis.some((a) => a.id === atual));

  return (
    <main className="min-h-dvh bg-creme pb-24">
      <header className="barra-app sticky top-0 z-30 text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
          <Image src="/img/logo.png" alt="Tropical Açaí" width={92} height={38} />
          <span className="h-5 w-px bg-white/20" aria-hidden /><span className="text-base font-extrabold">Painel</span>
          <div className="ml-auto flex gap-2">
            <Link href="/balcao" className="rounded-full bg-white/15 px-3 py-1.5 font-bold">Pedidos</Link>
            {eu.pode.caixa && <Link href="/balcao/caixa" className="rounded-full bg-white/15 px-3 py-1.5 font-bold">Caixa</Link>}
            <Link href="/" target="_blank" className="rounded-full bg-lima px-3 py-1.5 font-extrabold text-roxo-escuro">Ver site ↗</Link>
          </div>
        </div>
        <nav aria-label="Seções do painel" className="mx-auto grid max-w-5xl grid-cols-2 gap-1.5 px-4 pb-2 sm:grid-cols-4">
          {secoes.map((sc) => (
            <button key={sc.id} aria-current={secao?.id === sc.id ? "page" : undefined} onClick={() => setAba(sc.visiveis[0].id)}
              className={`flex items-center justify-center gap-1.5 rounded-2xl px-3 py-2 text-sm font-extrabold transition ${secao?.id === sc.id ? "bg-white text-roxo shadow" : "bg-white/10 text-white hover:bg-white/20"}`}>
              <span aria-hidden>{sc.icone}</span>{"curto" in sc ? <><span className="sm:hidden">{sc.curto}</span><span className="hidden sm:inline">{sc.nome}</span></> : sc.nome}
            </button>
          ))}
        </nav>
        {secao && secao.visiveis.length > 1 && (
          <div role="tablist" className="mx-auto flex max-w-5xl gap-1.5 overflow-x-auto px-4 pb-3">
            {secao.visiveis.map((a) => <button key={a.id} role="tab" aria-selected={atual === a.id} onClick={() => setAba(a.id)} className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-extrabold ${atual === a.id ? "bg-lima text-roxo-escuro" : "bg-white/10 text-white/90"}`}>{a.nome}</button>)}
          </div>
        )}
      </header>

      <div className="mx-auto max-w-5xl space-y-4 px-4 pt-4">
        {atual === "esgotado" && <Esgotado dados={dados} avisar={avisar} recarregar={recarregar} />}
        {atual === "cardapio" && <Cardapio dados={dados} avisar={avisar} recarregar={recarregar} />}
        {atual === "loja" && <LojaConfig dados={dados} avisar={avisar} recarregar={recarregar} />}
        {atual === "relatorios" && <Relatorios avisar={avisar} />}
        {atual === "lista" && <Lista avisar={avisar} euId={eu.id} financeiro={!!eu.pode.financeiro} />}
        {atual === "compras" && <Compras avisar={avisar} />}
        {atual === "estoque" && <Estoque avisar={avisar} financeiro={!!eu.pode.financeiro} dados={dados} />}
        {atual === "fornecedores" && <Fornecedores avisar={avisar} />}
        {atual === "financeiro" && <Financeiro avisar={avisar} />}
      </div>

      {aviso && (
        <div role="status" className={`fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl px-4 py-3 text-sm font-bold shadow-xl ${aviso.tipo === "erro" ? "bg-red-700 text-white" : "bg-roxo text-white"}`}>
          <span className="flex-1">{aviso.tipo === "ok" ? "✓ " : ""}{aviso.texto}</span>
          {aviso.tipo === "erro" && <button onClick={() => setAviso(null)} aria-label="Fechar aviso" className="text-lg">×</button>}
        </div>
      )}
    </main>
  );
}
