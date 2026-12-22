import { describe, expect, it } from "vitest";
import { comporFoto, lerFoto } from "./foto";

describe("enquadramento da foto", () => {
  it("lê e escreve o ponto e o modo inteira", () => {
    const s = comporFoto("p-1.jpg", { x: 30, y: 72.4, inteira: true });
    expect(s).toBe("p-1.jpg#x=30&y=72&i=1");
    expect(lerFoto("https://x/cardapio/" + s)).toEqual({ src: "https://x/cardapio/p-1.jpg", enq: { x: 30, y: 72, inteira: true } });
  });
  it("sem ajuste fica só o caminho", () => {
    expect(comporFoto("p-1.jpg#x=10&y=10", { x: 50, y: 50, inteira: false })).toBe("p-1.jpg");
    expect(lerFoto("/img/a.jpg").enq).toEqual({ x: 50, y: 50, inteira: false });
  });
});
