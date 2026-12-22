/**
 * Enquadramento das fotos do cardápio, guardado junto com o caminho da foto:
 *   "produto-123.jpg#x=50&y=30"      → ponto que fica no centro do recorte (em %)
 *   "produto-123.jpg#x=50&y=50&i=1"  → mostrar a foto inteira, sem cortar
 * Assim não precisa de coluna nova no banco: quem não ajustou continua centralizado.
 */
export type Enquadramento = { x: number; y: number; inteira: boolean };
export const PADRAO: Enquadramento = { x: 50, y: 50, inteira: false };

const lim = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

export function lerFoto(src: string | null | undefined): { src: string | null; enq: Enquadramento } {
  if (!src) return { src: null, enq: PADRAO };
  const i = src.indexOf("#");
  if (i < 0) return { src, enq: PADRAO };
  const q = new URLSearchParams(src.slice(i + 1));
  return {
    src: src.slice(0, i),
    enq: { x: lim(Number(q.get("x") ?? 50)), y: lim(Number(q.get("y") ?? 50)), inteira: q.get("i") === "1" },
  };
}

export function comporFoto(path: string, e: Enquadramento): string {
  const base = path.split("#")[0];
  if (!e.inteira && lim(e.x) === 50 && lim(e.y) === 50) return base;
  return `${base}#x=${lim(e.x)}&y=${lim(e.y)}${e.inteira ? "&i=1" : ""}`;
}
