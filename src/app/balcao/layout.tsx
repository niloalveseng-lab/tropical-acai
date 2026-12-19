import type { Metadata } from "next";
import { Suspense } from "react";
import AvisoPedidos from "./AvisoPedidos";
import Trilho from "./Trilho";
// Ícone próprio do app da equipe: marca no fundo claro + sino de pedido (diferente do ícone do site).
export const metadata: Metadata = {
  title: "Balcão · Tropical Açaí",
  robots: { index: false, follow: false },
  icons: {
    icon: [{ url: "/icones/balcao-fav-32.png", sizes: "32x32", type: "image/png" }, { url: "/icones/balcao-fav-48.png", sizes: "48x48", type: "image/png" }, { url: "/icones/balcao-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icones/balcao-180.png", sizes: "180x180" }],
  },
  manifest: "/balcao.webmanifest",
  appleWebApp: { capable: true, title: "Balcão", statusBarStyle: "default" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-balcao">
      <Suspense><Trilho /></Suspense>
      <div className="com-trilho">{children}</div>
      <AvisoPedidos />
    </div>
  );
}
