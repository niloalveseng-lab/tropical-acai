"use client";
import EditarVenda, { EVENTO_EDITADO } from "./EditarVenda";
import HojeResumo from "./HojeResumo";
import HistoricoPedido from "./HistoricoPedido";
import Notificacoes from "./Notificacoes";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { lerConfigSom, REPETICOES, salvarConfigSom, tocarTom, TONS, type ConfigSom, type Tom } from "@/lib/pedidos/som";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { supabaseNavegador } from "@/lib/supabase/client";
import { emAberto, proximo, ROTULO, type Status } from "@/lib/pedidos/status";
import { autoImpressaoDesde, brl, CAMPOS, hora, imprimir, imprimirNovos, ligarAutoImpressao, linkMapa, linkWhatsApp, PAGAMENTO, papelSalvo, salvarPapel, type Papel, type PedidoBalcao } from "@/lib/pedidos/comanda";


/** 00:00 de hoje em Sousa-PB (UTC−3), em ISO. */
function inicioDoDia() {
  const d = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return new Date(`${d}T00:00:00-03:00`).toISOString();
}

const COR: Record<Status, string> = {
  aguardando_pagamento: "bg-gray-200 text-gray-700", novo: "bg-amber-400 text-amber-950", preparo: "bg-sky-200 text-sky-900",
  pronto: "bg-lima text-roxo-escuro", saiu: "bg-violet-200 text-violet-900", entregue: "bg-emerald-100 text-emerald-800", cancelado: "bg-red-100 text-red-800",
};

/** Faixa colorida à esquerda de cada pedido: o status se lê de longe. */
const FAIXA: Record<Status, string> = {
  aguardando_pagamento: "bg-gray-300", novo: "bg-amber-400", preparo: "bg-sky-400", pronto: "bg-lima", saiu: "bg-violet-400", entregue: "bg-emerald-400", cancelado: "bg-red-400",
};

type Permissoes = Partial<Record<"caixa" | "cancelar" | "financeiro" | "esgotado" | "historico" | "relatorios" | "cardapio" | "loja" | "equipe", boolean>>;
type Atualizar = (p: PedidoBalcao, c: Partial<Pick<PedidoBalcao, "status" | "pago" | "motivo_cancelamento" | "entregador">>) => void;

/** Data de hoje e de ontem em Sousa-PB (AAAA-MM-DD). */
const diaSousa = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const ontem = () => diaSousa(new Date(Date.now() - 86_400_000));
const CANAL: Record<string, string> = { site: "🌐 Site", balcao: "🏪 Balcão", whatsapp: "💬 WhatsApp", ifood: "🛵 iFood" };
const TIPO: Record<string, string> = { entrega: "🛵 Entrega", retirada: "🛍️ Retirada", balcao: "Na loja" };

export default function Balcao() {
  const router = useRouter();
  const sb = supabaseNavegador;
  const [eu, setEu] = useState<{ id: string; email: string; funcao: string; pode: Permissoes } | null>(null);
  const [semAcesso, setSemAcesso] = useState(false);
  const [pedidos, setPedidos] = useState<PedidoBalcao[]>([]);
  const [aba, setAba] = useState<"abertos" | "concluidos" | "historico">("abertos");
  const [filtro, setFiltro] = useState<"todos" | "entrega" | "retirada" | "balcao">("todos");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const [conexao, setConexao] = useState<"ok" | "caiu" | "...">("...");
  const [cfgSom, setCfgSom] = useState<ConfigSom | null>(null);
  const [somLiberado, setSomLiberado] = useState(false);
  const [menu, setMenu] = useState(false);
  const [painelSom, setPainelSom] = useState(false);
  const [painelImp, setPainelImp] = useState(false);
  const [autoImp, setAutoImp] = useState(false);
  useEffect(() => setAutoImp(!!autoImpressaoDesde()), []);
  const [erro, setErro] = useState("");
  const audio = useRef<AudioContext | null>(null);
  const vistos = useRef<Set<string> | null>(null);

  // Uma consulta por vez: se chegar outro aviso no meio, roda mais uma no fim (nunca empilha).
  // Cada consulta tem limite de 15 s, para uma resposta perdida não deixar a tela presa.
  const emCurso = useRef(false), pendente = useRef(false), ultimoOk = useRef(Date.now());
  const carregar = useCallback(async () => {
    if (emCurso.current) { pendente.current = true; return; }
    emCurso.current = true;
    try {
      const { data, error } = await sb().from("orders").select(CAMPOS)
        .or(`status.in.(novo,preparo,pronto,saiu),created_at.gte.${inicioDoDia()}`)
        .neq("status", "aguardando_pagamento")
        .order("created_at", { ascending: false }).limit(300)
        .abortSignal(AbortSignal.timeout(15_000));
      if (error) { setErro("Não foi possível carregar os pedidos: " + error.message); return; }
      ultimoOk.current = Date.now();
      setErro("");
      const lista = (data ?? []) as unknown as PedidoBalcao[];
      // Toca quando aparece um pedido novo que ainda não tinha sido visto.
      if (vistos.current) {
        const chegou = lista.some((p) => p.status === "novo" && !vistos.current!.has(p.id));
        if (chegou) tocarRef.current();
      }
      vistos.current = new Set(lista.map((p) => p.id));
      setPedidos(lista);
      imprimirNovos(lista);
    } catch (e) {
      setErro("Sem resposta do servidor — tentando de novo… " + (e instanceof Error ? e.message : ""));
    } finally {
      emCurso.current = false;
      if (pendente.current) { pendente.current = false; setTimeout(carregar, 300); }
    }
  }, [sb]);

  // Login, função e permissões
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return;
    (async () => {
      const { data: { user } } = await sb().auth.getUser();
      if (!user) return router.replace("/entrar");
      const [{ data: funcao }, { data: pode }] = await Promise.all([sb().rpc("minha_funcao"), sb().rpc("minhas_permissoes")]);
      if (!funcao) return setSemAcesso(true);
      setEu({ id: user.id, email: user.email ?? "", funcao: funcao as string, pode: (pode ?? {}) as Permissoes });
    })();
  }, [sb, router]);

  // Pedidos em tempo real + conferência a cada 30 s.
  // Se a conexão ao vivo cair (aba em segundo plano, Wi-Fi, computador hibernou), refaz sozinha.
  useEffect(() => {
    if (!eu) return;
    let canal: ReturnType<ReturnType<typeof sb>["channel"]> | null = null;
    let caiuEm = 0, aviso: ReturnType<typeof setTimeout> | undefined;
    const conectar = () => {
      if (canal) sb().removeChannel(canal);
      caiuEm = 0;
      canal = sb().channel("pedidos-balcao-" + Date.now())
        .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
          // Um pedido gera vários avisos seguidos: junta tudo numa consulta só.
          clearTimeout(aviso); aviso = setTimeout(carregar, 400);
        })
        .subscribe((s) => {
          const ok = s === "SUBSCRIBED", caiu = s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED";
          setConexao(ok ? "ok" : caiu ? "caiu" : "...");
          if (ok) { caiuEm = 0; carregar(); } else if (caiu && !caiuEm) caiuEm = Date.now();
        });
    };
    carregar();
    conectar();
    const vigia = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      carregar();
      // Ao vivo caído há mais de 1 min, ou nenhuma consulta deu certo em 2 min: reconecta do zero.
      if ((caiuEm && Date.now() - caiuEm > 60_000) || Date.now() - ultimoOk.current > 120_000) {
        sb().realtime.connect();
        conectar();
      }
    }, 30_000);
    const voltou = () => {
      if (document.visibilityState !== "visible") return;
      carregar();
      if (canal?.state !== "joined") conectar();
    };
    document.addEventListener("visibilitychange", voltou);
    document.addEventListener("resume", voltou); // Chrome "congela" abas paradas; isso avisa quando descongela
    window.addEventListener("online", voltou);
    window.addEventListener("pageshow", voltou);
    return () => {
      clearInterval(vigia); clearTimeout(aviso);
      if (canal) sb().removeChannel(canal);
      document.removeEventListener("visibilitychange", voltou);
      document.removeEventListener("resume", voltou);
      window.removeEventListener("online", voltou);
      window.removeEventListener("pageshow", voltou);
    };
  }, [eu, sb, carregar]);

  // Som: configuração deste aparelho; o navegador só libera áudio depois de um toque na página.
  useEffect(() => { setCfgSom(lerConfigSom()); }, []);
  const tocar = useCallback((forcar = false) => {
    const c = cfgSom;
    if (!c || (!c.ligado && !forcar) || !audio.current) return;
    if (audio.current.state !== "running") audio.current.resume().catch(() => {});
    tocarTom(audio.current, c.tom, c.volume);
  }, [cfgSom]);
  const tocarRef = useRef(tocar);
  useEffect(() => { tocarRef.current = tocar; }, [tocar]);
  useEffect(() => {
    if (!cfgSom?.ligado) return;
    try { audio.current ??= new AudioContext(); } catch { return; }
    const ctx = audio.current;
    const liberar = () => ctx.resume().then(() => setSomLiberado(ctx.state === "running")).catch(() => {});
    if (ctx.state === "running") setSomLiberado(true); else liberar();
    // Qualquer toque na página libera o som (não precisa achar um botão).
    window.addEventListener("pointerdown", liberar);
    window.addEventListener("keydown", liberar);
    return () => { window.removeEventListener("pointerdown", liberar); window.removeEventListener("keydown", liberar); };
  }, [cfgSom?.ligado]);
  function mudarSom(c: ConfigSom) { setCfgSom(c); salvarConfigSom(c); }

  // Tela sempre acesa (tablet/celular no balcão).
  useEffect(() => {
    if (!cfgSom?.telaAcesa || !("wakeLock" in navigator)) return;
    let trava: WakeLockSentinel | null = null;
    const pedir = () => { if (document.visibilityState === "visible") navigator.wakeLock.request("screen").then((t) => { trava?.release().catch(() => {}); trava = t; }).catch(() => {}); };
    pedir();
    document.addEventListener("visibilitychange", pedir);
    return () => { document.removeEventListener("visibilitychange", pedir); trava?.release().catch(() => {}); };
  }, [cfgSom?.telaAcesa]);

  // Enquanto houver pedido "Novo" sem aceitar, a campainha repete no intervalo escolhido.
  const novos = pedidos.filter((p) => p.status === "novo").length;
  useEffect(() => {
    document.title = novos ? `(${novos}) Novo pedido · Balcão` : "Balcão · Tropical Açaí";
    if (!novos || !cfgSom?.ligado || !cfgSom.repetir) return;
    const t = setInterval(() => tocarRef.current(), cfgSom.repetir * 1000);
    return () => clearInterval(t);
  }, [novos, cfgSom?.ligado, cfgSom?.repetir]);

  useEffect(() => {
    const f = (e: Event) => { const n = (e as CustomEvent).detail as Partial<PedidoBalcao> & { id: string }; if (n?.id) setPedidos((l) => l.map((x) => (x.id === n.id ? { ...x, ...n } : x))); };
    addEventListener(EVENTO_EDITADO, f); return () => removeEventListener(EVENTO_EDITADO, f);
  }, []);
  const atualizar: Atualizar = async (p, campos) => {
    setPedidos((l) => l.map((x) => (x.id === p.id ? { ...x, ...campos } : x)));
    const { error } = await sb().from("orders").update({ ...campos, operador: eu!.id, updated_at: new Date().toISOString() }).eq("id", p.id);
    if (error) { setErro("Não foi possível atualizar o pedido #" + p.numero + ": " + error.message); carregar(); }
  };

  async function sair() { await sb().auth.signOut(); router.replace("/entrar"); }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return <main className="grid min-h-dvh place-items-center bg-creme p-6 text-center">O balcão precisa do banco de dados (Supabase) configurado.</main>;
  if (semAcesso) return (
    <main className="grid min-h-dvh place-items-center bg-creme p-6 text-center">
      <div className="max-w-sm space-y-3"><h1 className="text-xl font-extrabold">Sem acesso ao balcão</h1>
        <p>Seu usuário ainda não foi cadastrado na equipe. Peça ao dono para cadastrar seu e-mail na página Equipe.</p>
        <button onClick={sair} className="botao">Sair</button></div>
    </main>
  );
  if (!eu) return <main className="grid min-h-dvh place-items-center bg-creme text-roxo">Carregando…</main>;

  const termo = busca.trim().toLowerCase();
  const filtrar = (l: PedidoBalcao[]) => l.filter((p) => (filtro === "todos" || p.tipo === filtro)
    && (!termo || String(p.numero) === termo.replace("#", "") || (p.cliente_nome ?? "").toLowerCase().includes(termo)));
  // Abertos: fila na ordem de chegada (o mais antigo em cima). Concluídos: o mais recente em cima.
  const lista = aba === "abertos" ? filtrar(pedidos.filter((p) => emAberto(p.status))).reverse() : filtrar(pedidos.filter((p) => !emAberto(p.status)));
  const ini = inicioDoDia();
  const hoje = pedidos.filter((p) => p.created_at >= ini && p.status !== "cancelado");
  const faturado = hoje.reduce((s, p) => s + Number(p.total), 0);
  const aReceber = pedidos.filter((p) => p.status !== "cancelado" && !p.pago).reduce((s, p) => s + Number(p.total), 0);
  const entregadores = Array.from(new Set(pedidos.map((p) => p.entregador).filter(Boolean))) as string[];

  return (
    <main className="min-h-dvh bg-creme pb-16">
      <header className="barra-app sticky top-0 z-30 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3">
          <Image src="/img/logo.png" alt="Tropical Açaí" width={92} height={38} className="w-[76px] sm:w-[92px]" />
          <span title={conexao === "ok" ? "Recebendo pedidos ao vivo" : "Reconectando — conferindo a cada 30 s"} className={`ml-1 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-bold ${conexao === "ok" ? "bg-lima text-roxo-escuro" : "bg-amber-300 text-amber-950"}`}>
            <span className={`h-2 w-2 rounded-full ${conexao === "ok" ? "animate-pulse bg-roxo-escuro" : "bg-amber-800"}`} /><span className="hidden sm:inline">{conexao === "ok" ? "Ao vivo" : "Reconectando"}</span>
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2 text-sm">
            {eu.pode.caixa && <Link href="/balcao/caixa" className="rounded-full bg-lima px-3 py-1.5 font-extrabold text-roxo-escuro">Caixa</Link>}
            <button onClick={() => setPainelSom((x) => !x)} aria-expanded={painelSom} aria-label="Som de novos pedidos" title="Som de novos pedidos" className={`rounded-full px-3 py-1.5 font-bold ${cfgSom?.ligado ? "bg-white/15 hover:bg-white/25" : "bg-red-500/80"}`}>{cfgSom?.ligado ? "🔔" : "🔕"}<span className="hidden sm:inline"> Som</span></button>
            <button onClick={() => setPainelImp((x) => !x)} aria-expanded={painelImp} aria-label="Impressora" title="Impressora" className={`rounded-full px-3 py-1.5 font-bold ${autoImp ? "bg-white/15 hover:bg-white/25" : "bg-white/10 hover:bg-white/20"}`}>🖨️<span className="hidden sm:inline"> {autoImp ? "Auto" : "Impressora"}</span></button>
            <div className="relative">
              <button onClick={() => setMenu((x) => !x)} aria-expanded={menu} aria-haspopup="menu" className="rounded-full bg-white/15 px-3 py-1.5 font-bold hover:bg-white/25">☰ Menu</button>
              {menu && (
                <>
                  <button aria-label="Fechar menu" className="fixed inset-0 z-40 cursor-default" onClick={() => setMenu(false)} />
                  <div role="menu" className="absolute right-0 z-50 mt-2 w-52 origin-top-right overflow-hidden rounded-2xl bg-white py-1 text-roxo shadow-2xl ring-1 ring-roxo/10 animate-[surgir_.16s_ease-out]">
                    <Link role="menuitem" href="/balcao/painel" className="block px-4 py-2.5 font-bold hover:bg-creme">⚙️ Painel</Link>
                    <Link role="menuitem" href="/balcao/painel?aba=lista" className="block px-4 py-2.5 font-bold hover:bg-creme">🛒 Lista de compras</Link>
                    {eu.pode.equipe && <Link role="menuitem" href="/balcao/equipe" className="block px-4 py-2.5 font-bold hover:bg-creme">👥 Equipe</Link>}
                    <Link role="menuitem" href="/" target="_blank" className="block px-4 py-2.5 font-bold hover:bg-creme">🌐 Ver site ↗</Link>
                    <button role="menuitem" onClick={sair} className="block w-full border-t border-roxo/10 px-4 py-2.5 text-left font-bold text-red-700 hover:bg-red-50">Sair</button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4">
        {painelImp && <PainelImpressora auto={autoImp} onAuto={(v) => { ligarAutoImpressao(v); setAutoImp(v); }} teste={pedidos[0]} onFechar={() => setPainelImp(false)} />}
        {painelSom && cfgSom && <PainelSom cfg={cfgSom} onMudar={mudarSom} testar={(c) => { try { audio.current ??= new AudioContext(); audio.current.resume(); tocarTom(audio.current, c.tom, c.volume); setSomLiberado(true); } catch { /* sem áudio */ } }} onFechar={() => setPainelSom(false)} />}
        {cfgSom?.ligado && !somLiberado && (
          <button onClick={() => tocar(true)} className="mt-4 w-full rounded-2xl bg-amber-400 px-4 py-3 text-left font-extrabold text-amber-950 shadow">
            🔔 Toque em qualquer lugar da tela para ligar o som <span className="block text-sm font-semibold">O navegador só libera som depois do primeiro toque. Depois disso fica ligado enquanto a página estiver aberta.</span>
          </button>
        )}
        <Notificacoes compacto />
        {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{erro}</p>}

        <div className="mt-5 flex items-end justify-between gap-3">
          <div><h1 className="text-2xl font-extrabold text-roxo">Pedidos</h1><p className="text-sm font-semibold text-roxo/55">{new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Fortaleza" }).format(new Date())}</p></div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Resumo rotulo="Novos agora" valor={String(novos)} destaque={novos > 0} dica={novos ? "aguardando aceite" : "tudo aceito"} />
          <Resumo rotulo="Pedidos hoje" valor={String(hoje.length)} dica={hoje.length ? `ticket ${brl(faturado / hoje.length)}` : "nenhum ainda"} />
          <Resumo rotulo="Vendido hoje" valor={brl(faturado)} />
          <Resumo rotulo="A receber" valor={brl(aReceber)} alerta={aReceber > 0} />
        </div>
        {(eu.pode.relatorios || eu.pode.financeiro) && <HojeResumo hoje={hoje} />}

        <div role="tablist" className="mt-6 inline-flex flex-wrap gap-1 rounded-xl bg-roxo/[0.06] p-1">
          {([["abertos", "Em andamento"], ["concluidos", "Concluídos hoje"], ...(eu.pode.historico ? [["historico", "Dias anteriores"]] : [])] as [typeof aba, string][]).map(([k, v]) => (
            <button key={k} role="tab" aria-selected={aba === k} onClick={() => { setAba(k); setAberto(null); }} className={`rounded-lg px-4 py-1.5 text-sm font-extrabold ${aba === k ? "bg-white text-roxo shadow-sm" : "text-roxo/60 hover:text-roxo"}`}>{v}</button>
          ))}
        </div>

        {aba === "historico" ? <Historico pode={eu.pode} onAtualizar={atualizar} entregadores={entregadores} /> : <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {([["todos", "Todos"], ["entrega", "Entregas"], ["retirada", "Retiradas"], ["balcao", "Na loja"]] as const).map(([k, v]) => (
              <button key={k} aria-pressed={filtro === k} onClick={() => setFiltro(k)} className={`rounded-full px-3 py-1.5 text-xs font-extrabold ${filtro === k ? "bg-roxo/90 text-white" : "bg-white text-roxo ring-1 ring-roxo/15"}`}>{v}</button>
            ))}
            <input aria-label="Buscar pedido" className="campo !w-48 !py-1.5 text-sm sm:ml-auto" placeholder="Buscar nome ou nº" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          {!lista.length
            ? <div className="mt-3 rounded-2xl border border-dashed border-roxo/15 bg-white/50 px-6 py-12 text-center"><div className="text-3xl" aria-hidden>{aba === "abertos" ? "🍧" : "✓"}</div><p className="mt-2 font-bold text-roxo">{aba === "abertos" ? "Nenhum pedido em andamento" : "Nenhum pedido concluído hoje"}</p><p className="text-sm text-roxo/55">{aba === "abertos" ? "Os novos aparecem aqui sozinhos, com som." : "Os pedidos entregues hoje ficam aqui."}</p></div>
            : <ListaPedidos lista={lista} aberto={aberto} setAberto={setAberto} onAtualizar={atualizar} pode={eu.pode} entregadores={entregadores} />}
        </>}
      </div>
    </main>
  );
}

function Resumo({ rotulo, valor, destaque, alerta, dica }: { rotulo: string; valor: string; destaque?: boolean; alerta?: boolean; dica?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-2xl px-4 py-3.5 ${destaque ? "bg-amber-400 text-amber-950 shadow-[0_10px_30px_-12px_rgb(217_119_6/.7)]" : "bg-white text-roxo"}`}>
      <div className="flex items-center gap-1.5 text-xs font-bold opacity-70">{destaque && <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-900 opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-amber-900" /></span>}{rotulo}</div>
      <div className={`mt-1 text-2xl font-extrabold tabular-nums ${alerta ? "text-amber-700" : ""}`}>{valor}</div>
      {dica && <div className="mt-0.5 truncate text-[11px] font-semibold opacity-60">{dica}</div>}
    </div>
  );
}

/** Pedidos em lista, um por linha. Toque na linha para ver os detalhes. */
function ListaPedidos({ lista, aberto, setAberto, onAtualizar, pode, entregadores }: { lista: PedidoBalcao[]; aberto: string | null; setAberto: (id: string | null) => void; onAtualizar: Atualizar; pode: Permissoes; entregadores: string[] }) {
  return (
    <ul className="mt-3 divide-y divide-roxo/[0.07] overflow-hidden rounded-2xl bg-white shadow-sm">
      <AnimatePresence initial={false}>
        {lista.map((p) => <LinhaPedido key={p.id} p={p} aberto={aberto === p.id} onAlternar={() => setAberto(aberto === p.id ? null : p.id)} onAtualizar={onAtualizar} pode={pode} entregadores={entregadores} />)}
      </AnimatePresence>
    </ul>
  );
}

function LinhaPedido({ p, aberto, onAlternar, onAtualizar, pode, entregadores }: { p: PedidoBalcao; aberto: boolean; onAlternar: () => void; onAtualizar: Atualizar; pode: Permissoes; entregadores: string[] }) {
  const prox = proximo(p.status, p.tipo);
  const minutos = Math.floor((Date.now() - new Date(p.created_at).getTime()) / 60000);
  const resumoItens = p.order_items.slice(0, 2).map((i) => `${i.quantidade}× ${i.nome}`).join(", ") + (p.order_items.length > 2 ? ` +${p.order_items.length - 2}` : "");
  return (
    <motion.li layout="position" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }} className={`relative ${p.status === "novo" ? "bg-amber-50/70" : aberto ? "bg-roxo/[0.025]" : "hover:bg-roxo/[0.02]"}`}>
      <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${FAIXA[p.status]}`} />
      <div className="flex items-center gap-3 py-3 pl-4 pr-3 sm:pl-5 sm:pr-4">
        <button onClick={onAlternar} aria-expanded={aberto} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="w-14 shrink-0 text-lg font-extrabold tabular-nums text-roxo">#{p.numero}</span>
          <span className="w-16 shrink-0 text-xs font-semibold text-roxo/60">{hora(p.created_at)}{emAberto(p.status) && <span className={`block ${minutos >= 20 ? "font-extrabold text-red-700" : ""}`}>há {minutos < 60 ? minutos + " min" : Math.floor(minutos / 60) + " h"}</span>}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold">{p.cliente_nome || "Cliente no balcão"} <span className="text-xs font-semibold text-roxo/60">· {CANAL[p.canal] ?? p.canal} · {TIPO[p.tipo] ?? p.tipo}</span></span>
            <span className="block truncate text-xs text-roxo/70">{resumoItens}</span>
          </span>
          <span className="hidden shrink-0 text-right sm:block">
            <span className="block font-extrabold">{brl(p.total)}</span>
            <span className={`text-xs font-bold ${p.pago ? "text-emerald-700" : "text-amber-700"}`}>{p.pago ? "Pago" : "A receber"}</span>
          </span>
          <span className={`hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold md:inline ${COR[p.status]}`}>{ROTULO[p.status]}</span>
        </button>
        {prox && <button onClick={() => onAtualizar(p, { status: prox.status })} className={`shrink-0 rounded-full px-3 py-2 text-xs font-extrabold ${p.status === "novo" ? "bg-lima text-roxo-escuro" : "bg-roxo text-white"}`}>{prox.acao}</button>}
      </div>
      {aberto && <Detalhes p={p} onAtualizar={onAtualizar} pode={pode} entregadores={entregadores} />}
    </motion.li>
  );
}

function Detalhes({ p, onAtualizar, pode, entregadores }: { p: PedidoBalcao; onAtualizar: Atualizar; pode: Permissoes; entregadores: string[] }) {
  const [cancelando, setCancelando] = useState(false);
  const [editando, setEditando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [entregador, setEntregador] = useState(p.entregador ?? "");
  const wa = linkWhatsApp(p), mapa = p.tipo === "entrega" ? linkMapa(p) : null;
  return (
    <div className="grid gap-4 border-t border-roxo/10 bg-creme/60 px-4 py-3 text-sm md:grid-cols-2">
      <div>
        <div className="mb-2 flex flex-wrap gap-1.5 md:hidden"><span className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${COR[p.status]}`}>{ROTULO[p.status]}</span></div>
        <ul className="space-y-1.5">
          {p.order_items.map((i, k) => (
            <li key={k}>
              <div className="flex gap-2 font-bold"><span>{i.quantidade}×</span><span className="flex-1">{i.nome}</span><span>{brl(i.total)}</span></div>
              {i.descricao && <div className="pl-6 text-roxo/70">{i.descricao}</div>}
              {i.detalhes?.obs && <div className="ml-6 mt-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-900">OBS: {i.detalhes.obs}</div>}
            </li>
          ))}
        </ul>
        {p.observacao && <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">{p.observacao}</p>}
        <div className="mt-2 space-y-0.5 border-t border-roxo/10 pt-2">
          {Number(p.taxa_entrega) > 0 && <div className="flex justify-between text-roxo/70"><span>Taxa de entrega{p.distancia_km != null ? ` (${Number(p.distancia_km).toFixed(1).replace(".", ",")} km)` : ""}</span><span>{brl(p.taxa_entrega)}</span></div>}
          <div className="flex justify-between text-base font-extrabold"><span>Total</span><span>{brl(p.total)}</span></div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{PAGAMENTO[p.forma_pagamento] ?? p.forma_pagamento}</span>
            {p.troco_para && <span className="rounded bg-amber-100 px-1.5 text-xs font-bold text-amber-900">Troco p/ {brl(p.troco_para)} → levar {brl(Number(p.troco_para) - Number(p.total))}</span>}
            {p.status !== "cancelado" && <button onClick={() => onAtualizar(p, { pago: !p.pago })} className={`ml-auto rounded-full px-2.5 py-1 text-xs font-extrabold ${p.pago ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>{p.pago ? "✓ Pago" : "Marcar como pago"}</button>}
          </div>
        </div>
      </div>
      <div className="space-y-3">
        {p.cliente_telefone && <div className="font-semibold">📞 {p.cliente_telefone}</div>}
        {p.tipo === "entrega" && (
          <div className="rounded-xl bg-white p-2.5">
            <div className="font-semibold">{p.endereco}</div>
            {p.bairro && <div className="text-roxo/70">{p.bairro}</div>}
            {mapa && <a href={mapa} target="_blank" rel="noreferrer" className="mt-1 inline-block font-bold text-roxo underline">Abrir no mapa ↗</a>}
            <label className="mt-2 flex items-center gap-2"><span className="text-xs font-bold text-roxo/70">Entregador</span>
              <input list="entregadores" className="campo !py-1.5 text-sm" placeholder="Nome de quem levou" value={entregador} maxLength={40}
                onChange={(e) => setEntregador(e.target.value)} onBlur={() => entregador.trim() !== (p.entregador ?? "") && onAtualizar(p, { entregador: entregador.trim() || null })} />
            </label>
            <datalist id="entregadores">{entregadores.map((n) => <option key={n} value={n} />)}</datalist>
          </div>
        )}
        {p.status === "cancelado" && p.motivo_cancelamento && <p className="text-red-800">Motivo do cancelamento: {p.motivo_cancelamento}</p>}
        {editando ? <EditarVenda p={p} onFechar={() => setEditando(false)} /> : cancelando ? (
          <form onSubmit={(e) => { e.preventDefault(); if (motivo.trim()) { onAtualizar(p, { status: "cancelado", motivo_cancelamento: motivo.trim() }); setCancelando(false); } }} className="space-y-2">
            <input autoFocus className="campo" placeholder="Motivo do cancelamento" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            <div className="flex gap-2"><button className="botao flex-1 !bg-red-700">Confirmar cancelamento</button><button type="button" onClick={() => setCancelando(false)} className="rounded-full bg-gray-100 px-4 font-bold">Voltar</button></div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            {wa && <a href={wa} target="_blank" rel="noreferrer" className="flex-1 rounded-full bg-whats px-3 py-2 text-center font-extrabold text-white">WhatsApp</a>}
            <button onClick={() => imprimir(p)} className="flex-1 rounded-full bg-roxo/10 px-3 py-2 font-extrabold text-roxo">Imprimir</button>
            {(pode.cancelar || pode.financeiro) && p.status !== "cancelado" && <button onClick={() => setEditando(true)} className="rounded-full bg-roxo/10 px-3 py-2 font-extrabold text-roxo">✎ Editar</button>}
            {pode.cancelar && p.status !== "cancelado" && <button onClick={() => setCancelando(true)} className="rounded-full bg-red-50 px-3 py-2 font-extrabold text-red-700">Cancelar</button>}
          </div>
        )}
        {!editando && <HistoricoPedido id={p.id} versao={p.updated_at} />}
      </div>
    </div>
  );
}

/** Pedidos de um dia anterior, com os totais do dia. */
function Historico({ pode, onAtualizar, entregadores }: { pode: Permissoes; onAtualizar: Atualizar; entregadores: string[] }) {
  const [dia, setDia] = useState(ontem());
  const [lista, setLista] = useState<PedidoBalcao[] | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const carregar = useCallback(async (d: string) => {
    setLista(null); setErro("");
    const ini = new Date(`${d}T00:00:00-03:00`).toISOString(), fim = new Date(new Date(`${d}T00:00:00-03:00`).getTime() + 86_400_000).toISOString();
    const { data, error } = await supabaseNavegador().from("orders").select(CAMPOS).gte("created_at", ini).lt("created_at", fim).neq("status", "aguardando_pagamento").order("numero", { ascending: true }).limit(1000);
    if (error) return setErro("Não foi possível carregar: " + error.message);
    setLista((data ?? []) as unknown as PedidoBalcao[]);
  }, []);
  useEffect(() => { carregar(dia); }, [dia, carregar]);
  useEffect(() => {
    const f = (e: Event) => { const n = (e as CustomEvent).detail as Partial<PedidoBalcao> & { id: string }; if (n?.id) setLista((l) => l?.map((x) => (x.id === n.id ? { ...x, ...n } : x)) ?? l); };
    addEventListener(EVENTO_EDITADO, f); return () => removeEventListener(EVENTO_EDITADO, f);
  }, []);
  const atualizarAqui: Atualizar = (p, c) => { setLista((l) => l?.map((x) => (x.id === p.id ? { ...x, ...c } : x)) ?? l); onAtualizar(p, c); };

  const validos = (lista ?? []).filter((p) => p.status !== "cancelado");
  const total = validos.reduce((s, p) => s + Number(p.total), 0);
  const entregas = validos.filter((p) => p.tipo === "entrega");
  const taxas = entregas.reduce((s, p) => s + Number(p.taxa_entrega), 0);
  const aReceber = validos.filter((p) => !p.pago).reduce((s, p) => s + Number(p.total), 0);
  const dataBr = dia.split("-").reverse().join("/");

  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setDia(diaSousa(new Date(new Date(`${dia}T12:00:00-03:00`).getTime() - 86_400_000)))} className="rounded-full bg-white px-3 py-2 font-extrabold text-roxo" aria-label="Dia anterior">←</button>
        <input type="date" aria-label="Dia" className="campo !w-auto !py-1.5" value={dia} max={diaSousa()} onChange={(e) => e.target.value && setDia(e.target.value)} />
        <button disabled={dia >= diaSousa()} onClick={() => setDia(diaSousa(new Date(new Date(`${dia}T12:00:00-03:00`).getTime() + 86_400_000)))} className="rounded-full bg-white px-3 py-2 font-extrabold text-roxo disabled:opacity-40" aria-label="Próximo dia">→</button>
        {pode.relatorios && <Link href="/balcao/painel" className="ml-auto text-sm font-bold text-roxo underline">Relatório completo no Painel →</Link>}
      </div>
      {erro && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{erro}</p>}
      {!lista ? <p className="py-8 text-center font-semibold text-roxo/60">Carregando…</p> : <>
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          <Resumo rotulo={`Vendido em ${dataBr}`} valor={brl(total)} />
          <Resumo rotulo="Pedidos" valor={String(validos.length)} />
          <Resumo rotulo={`Entregas (taxas ${brl(taxas)})`} valor={String(entregas.length)} />
          <Resumo rotulo="Ficou a receber" valor={brl(aReceber)} />
        </div>
        {!lista.length ? <p className="py-8 text-center font-semibold text-roxo/60">Nenhum pedido em {dataBr}.</p>
          : <ListaPedidos lista={lista} aberto={aberto} setAberto={setAberto} onAtualizar={atualizarAqui} pode={pode} entregadores={entregadores} />}
      </>}
    </div>
  );
}

/** Impressora deste computador: largura do papel e impressão automática (ficam salvas no navegador). */
function PainelImpressora({ auto, onAuto, teste, onFechar }: { auto: boolean; onAuto: (v: boolean) => void; teste?: PedidoBalcao; onFechar: () => void }) {
  const [papel, setPapel] = useState<Papel>(58);
  useEffect(() => setPapel(papelSalvo()), []);
  return (
    <section aria-label="Configurar impressora" className="mt-4 space-y-4 rounded-3xl bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-lg font-extrabold text-roxo">Impressora deste computador</h2>
        <button onClick={onFechar} className="rounded-full bg-gray-100 px-3 py-1.5 text-sm font-bold">Fechar</button>
      </div>
      <label className="flex items-center gap-3 rounded-2xl bg-creme p-3 font-bold">
        <input type="checkbox" className="h-6 w-6 accent-roxo" checked={auto} onChange={(e) => onAuto(e.target.checked)} />
        <span className="flex-1">Imprimir sozinho quando chegar pedido<span className="block text-xs font-semibold text-roxo/60">Ligue só no computador que tem a impressora. Vale para pedidos que chegarem a partir de agora, em qualquer tela do balcão (Pedidos, Caixa, Painel).</span></span>
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label><span className="rotulo">Largura do papel</span>
          <select className="campo !w-36" value={papel} onChange={(e) => { const v = Number(e.target.value) as Papel; setPapel(v); salvarPapel(v); }}>
            <option value={58}>58 mm</option><option value={80}>80 mm</option>
          </select>
        </label>
        {teste && <button onClick={() => imprimir(teste)} className="rounded-full bg-roxo/10 px-4 py-2.5 font-bold text-roxo">Imprimir teste (pedido #{teste.numero})</button>}
      </div>
      <details className="rounded-2xl bg-creme/70 p-3 text-sm">
        <summary className="cursor-pointer font-extrabold text-roxo">Para imprimir sem a tela de confirmação do Chrome</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>No Windows, deixe a <b>Mobile Printer BT</b> como impressora padrão.</li>
          <li>Crie um atalho do Chrome na área de trabalho e, em Propriedades → Destino, acrescente no final: <code className="rounded bg-white px-1">--kiosk-printing</code></li>
          <li>Feche todas as janelas do Chrome e abra o balcão por esse atalho.</li>
        </ol>
        <p className="mt-2 text-roxo/70">Sem isso, a comanda abre a tela de impressão e é só apertar Enter.</p>
      </details>
    </section>
  );
}

function PainelSom({ cfg, onMudar, testar, onFechar }: { cfg: ConfigSom; onMudar: (c: ConfigSom) => void; testar: (c: ConfigSom) => void; onFechar: () => void }) {
  const mudar = (p: Partial<ConfigSom>) => onMudar({ ...cfg, ...p });
  return (
    <section aria-label="Configurar som" className="mt-4 space-y-4 rounded-3xl bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-lg font-extrabold text-roxo">Som e notificações</h2>
        <button onClick={onFechar} className="rounded-full bg-gray-100 px-3 py-1.5 text-sm font-bold">Fechar</button>
      </div>
      <Notificacoes />
      <label className="flex items-center gap-3 rounded-2xl bg-creme p-3 font-bold">
        <input type="checkbox" className="h-6 w-6 accent-roxo" checked={cfg.ligado} onChange={(e) => mudar({ ligado: e.target.checked })} />
        <span className="flex-1">Som ligado<span className="block text-xs font-semibold text-roxo/60">Fica salvo neste aparelho. Desligue em aparelhos que não ficam no balcão.</span></span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className="rotulo">Volume: {cfg.volume}%</span>
          <input type="range" min={5} max={100} step={5} value={cfg.volume} onChange={(e) => mudar({ volume: Number(e.target.value) })} onPointerUp={() => testar(cfg)} className="mt-2 w-full accent-roxo" aria-label="Volume" />
        </label>
        <label className="block"><span className="rotulo">Repetir enquanto o pedido não for aceito</span>
          <select className="campo" value={cfg.repetir} onChange={(e) => mudar({ repetir: Number(e.target.value) })}>
            {REPETICOES.map((r) => <option key={r} value={r}>{r ? `A cada ${r} segundos` : "Não repetir (toca uma vez)"}</option>)}
          </select>
        </label>
      </div>
      <div>
        <span className="rotulo">Tom</span>
        <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {TONS.map((t) => (
            <button key={t.id} aria-pressed={cfg.tom === t.id} onClick={() => { const c = { ...cfg, tom: t.id as Tom }; onMudar(c); testar(c); }}
              className={`rounded-2xl border-2 px-3 py-2.5 text-left text-sm font-bold ${cfg.tom === t.id ? "border-roxo bg-roxo text-white" : "border-roxo/10 bg-creme text-roxo"}`}>▶ {t.nome}</button>
          ))}
        </div>
      </div>
      <label className="flex items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="h-5 w-5 accent-roxo" checked={cfg.telaAcesa} onChange={(e) => mudar({ telaAcesa: e.target.checked })} />
        Manter a tela sempre acesa nesta página
      </label>
      <button onClick={() => testar(cfg)} className="botao w-full sm:w-auto">🔔 Testar som</button>
      <p className="text-xs text-roxo/60">Confira também se o volume do computador/celular não está no mudo.</p>
    </section>
  );
}
