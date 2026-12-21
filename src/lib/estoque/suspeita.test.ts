import { describe, expect, it } from "vitest";
import { suspeitar } from "./suspeita";

const morango = { nome: "Morango", unidade: "kg", estoque: 0.3, ultimo_custo: 47.5 };
const ovomaltine = { nome: "Ovomaltine", unidade: "kg", estoque: 0.4, ultimo_custo: 62 };
const copo = { nome: "Copo 300", unidade: "un", estoque: 200, ultimo_custo: 0.2 };

describe("lançamentos suspeitos de estoque", () => {
  it("pega perda de 12 kg de morango (eram 12 g/unidades) e sugere 0,012", () => {
    const s = suspeitar(morango, 12, "perda", 0.8)!;
    expect(s).not.toBeNull();
    expect(s.sugestao).toBe(0.012);
    expect(s.valor).toBe(570);
  });
  it("pega contagem de 500 kg de Ovomaltine", () => {
    expect(suspeitar(ovomaltine, 500, "contagem", 0.9)?.sugestao).toBe(0.5);
  });
  it("aceita valores normais", () => {
    expect(suspeitar(morango, 0.05, "perda", 0.8)).toBeNull();
    expect(suspeitar(ovomaltine, 0.9, "contagem", 0.9)).toBeNull();
    expect(suspeitar(copo, 150, "contagem", 500)).toBeNull();
    expect(suspeitar(copo, 10, "perda", 500)).toBeNull();
  });
  it("avisa perda maior que o estoque em unidades", () => {
    expect(suspeitar(copo, 300, "perda", 500)?.sugestao).toBeNull();
  });
});
