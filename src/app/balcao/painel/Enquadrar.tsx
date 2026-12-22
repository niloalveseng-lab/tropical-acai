"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import { FotoEnquadrada } from "@/components/FotoEnquadrada";
import { comporFoto, lerFoto, type Enquadramento } from "@/lib/foto";

/** Formatos em que a foto aparece no site, para conferir o recorte antes de salvar. */
const FORMATOS = [
  { nome: "Cartão", classe: "aspect-[4/3] w-36" },
  { nome: "Copo/Pote", classe: "aspect-[3/4] w-24" },
  { nome: "Faixa larga", classe: "aspect-[5/4] w-28" },
  { nome: "Miniatura", classe: "aspect-square w-16" },
];

/** Editor de enquadramento: toque na foto no ponto que deve ficar no centro, ou escolha "mostrar inteira". */
export function Enquadrar({ url, caminho, onSalvar, onFechar }: { url: string; caminho: string; onSalvar: (novoCaminho: string) => void; onFechar: () => void }) {
  const [enq, setEnq] = useState<Enquadramento>(() => lerFoto(caminho).enq);
  const area = useRef<HTMLDivElement>(null);
  const arrastando = useRef(false);
  const base = lerFoto(url).src!;
  const previa = `${base}#x=${enq.x}&y=${enq.y}${enq.inteira ? "&i=1" : ""}`;

  function marcar(e: React.PointerEvent) {
    const r = area.current!.getBoundingClientRect();
    setEnq((v) => ({ ...v, inteira: false, x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }));
  }

  return (
    <div className="mt-3 space-y-3 rounded-2xl bg-white p-3 ring-2 ring-roxo/20">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-extrabold text-roxo">Ajustar enquadramento</h4>
        <button onClick={onFechar} className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold">Fechar</button>
      </div>
      <p className="text-xs text-roxo/60">Toque (ou arraste) no ponto da foto que não pode ser cortado — por exemplo, o topo do copo. As miniaturas mostram como fica no site.</p>
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
        <div ref={area} className="relative mx-auto aspect-square w-full max-w-sm touch-none select-none overflow-hidden rounded-xl bg-creme"
          onPointerDown={(e) => { arrastando.current = true; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); marcar(e); }}
          onPointerMove={(e) => arrastando.current && marcar(e)} onPointerUp={() => (arrastando.current = false)}>
          <Image src={base} alt="" fill sizes="384px" className="pointer-events-none object-contain" />
          {!enq.inteira && <span aria-hidden className="pointer-events-none absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-roxo/50 shadow-lg" style={{ left: `${enq.x}%`, top: `${enq.y}%` }} />}
        </div>
        <div className="flex flex-wrap content-start items-end gap-3">
          {FORMATOS.map((f) => (
            <div key={f.nome} className="text-center text-[11px] font-bold text-roxo/60">
              <div className={`relative overflow-hidden rounded-xl bg-creme ring-1 ring-roxo/10 ${f.classe}`}><FotoEnquadrada src={previa} sizes="150px" /></div>
              <span className="mt-1 block">{f.nome}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 rounded-xl bg-creme px-3 py-2 text-sm font-bold">
          <input type="checkbox" className="h-5 w-5 accent-roxo" checked={enq.inteira} onChange={(e) => setEnq((v) => ({ ...v, inteira: e.target.checked }))} />
          Mostrar a foto inteira (sem cortar)
        </label>
        <button onClick={() => setEnq({ x: 50, y: 50, inteira: false })} className="rounded-xl px-3 py-2 text-sm font-bold text-roxo underline">Centralizar</button>
        <button onClick={() => onSalvar(comporFoto(caminho, enq))} className="botao ml-auto !min-h-[40px] !py-2 text-sm">Salvar enquadramento</button>
      </div>
    </div>
  );
}
