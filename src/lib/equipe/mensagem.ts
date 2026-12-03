import { efetiva, PERMISSOES, type Funcao, type Permissao } from "./permissoes";

const FUNCAO = { dono: "Dono", gerente: "Gerente", atendente: "Atendente" } as const;

/** Texto de boas-vindas com o acesso ao sistema (para mandar pelo WhatsApp ou copiar). */
export function mensagemAcesso(p: { nome: string; email: string; senha: string; funcao: Funcao; ajustes?: Partial<Record<Permissao, boolean>> | null; site: string }) {
  const primeiro = p.nome.trim().split(/\s+/)[0];
  const pode = PERMISSOES.filter((x) => efetiva(p.funcao, p.ajustes, x.id));
  const temCaixa = pode.some((x) => x.id === "caixa");
  return [
    `Olá, ${primeiro}! 👋`,
    `Seu acesso ao sistema do *Tropical Açaí* está pronto.`,
    ``,
    `🔗 *Entrar:* ${p.site.replace(/\/$/, "")}/entrar`,
    `📧 *E-mail:* ${p.email}`,
    `🔑 *Senha:* ${p.senha}`,
    ``,
    `*Como começar*`,
    `1. Abra o link e entre com o e-mail e a senha acima.`,
    `2. Salve na tela inicial do celular: no iPhone, toque em Compartilhar → "Adicionar à Tela de Início"; no Android, menu ⋮ → "Adicionar à tela inicial".`,
    `3. Para criar uma senha só sua, toque em "Esqueci a senha" na tela de entrar e siga o e-mail.`,
    ``,
    `*O que você pode usar* (${FUNCAO[p.funcao]})`,
    `• Pedidos: ver, aceitar e acompanhar os pedidos que chegam`,
    ...pode.map((x) => `• ${x.nome}: ${x.descricao.charAt(0).toLowerCase()}${x.descricao.slice(1)}`),
    ``,
    `*Combinados*`,
    `• A senha é pessoal: não passe para ninguém.`,
    `• Deixe o som de pedidos ligado (botão 🔔 Som).`,
    ...(temCaixa ? [`• Abra o caixa ao começar e feche ao terminar o expediente.`] : []),
    `• Qualquer dúvida, fale comigo.`,
  ].join("\n");
}
