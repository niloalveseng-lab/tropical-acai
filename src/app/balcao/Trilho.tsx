"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const ITENS = [
  { href: "/balcao", nome: "Pedidos", icone: "M4 6h16M4 12h16M4 18h10" },
  { href: "/balcao/caixa", nome: "Caixa", icone: "M3 7h18v10H3zM7 7V5h10v2M7 12h4" },
  { href: "/balcao/painel?aba=estoque", nome: "Estoque", icone: "M4 8l8-4 8 4-8 4-8-4zm0 0v8l8 4 8-4V8" },
  { href: "/balcao/painel?aba=financeiro", nome: "Financeiro", icone: "M4 19V9m6 10V5m6 14v-7m4 7H2" },
  { href: "/balcao/painel", nome: "Painel", icone: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-2.9 1.2V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-2.9-1.2l-.1.1a2 2 0 11-2.8-2.8l.1-.1A1.7 1.7 0 003 15a2 2 0 110-4 1.7 1.7 0 001.6-2.9l-.1-.1a2 2 0 112.8-2.8l.1.1A1.7 1.7 0 0010 3a2 2 0 114 0 1.7 1.7 0 002.9 1.2l.1-.1a2 2 0 112.8 2.8l-.1.1A1.7 1.7 0 0021 11a2 2 0 110 4z" },
  { href: "/balcao/equipe", nome: "Equipe", icone: "M16 19v-1a4 4 0 00-4-4H6a4 4 0 00-4 4v1M9 10a3 3 0 100-6 3 3 0 000 6zm13 9v-1a4 4 0 00-3-3.9M16 4.1a3 3 0 010 5.8" },
];

/** Trilho lateral fixo (só em telas grandes): troca de tela com um clique, sem voltar ao menu. */
export default function Trilho() {
  const rota = usePathname();
  const aba = useSearchParams().get("aba");
  const ativo = (href: string) => {
    const [caminho, q] = href.split("?aba=");
    if (caminho !== rota) return false;
    if (caminho !== "/balcao/painel") return true;
    if (q) return aba === q;
    return aba !== "estoque" && aba !== "financeiro";
  };
  return (
    <nav aria-label="Telas do sistema" className="fixed inset-y-0 left-0 z-40 hidden w-[76px] flex-col items-center gap-1 border-r border-white/5 bg-[#22083a] py-3 lg:flex">
      <Link href="/balcao" className="mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-white/5" aria-label="Início">
        <Image src="/icones/balcao-192.png" alt="" width={34} height={34} className="rounded-xl" />
      </Link>
      {ITENS.map((i) => {
        const on = ativo(i.href);
        return (
          <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined}
            className={`group relative flex w-16 flex-col items-center gap-1 rounded-2xl py-2 text-[10px] font-semibold ${on ? "bg-white/10 text-white" : "text-white/55 hover:bg-white/5 hover:text-white"}`}>
            {on && <span className="absolute -left-1.5 top-2 bottom-2 w-1 rounded-full bg-lima" />}
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={i.icone} /></svg>
            {i.nome}
          </Link>
        );
      })}
    </nav>
  );
}
