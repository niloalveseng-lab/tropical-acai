import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const montserrat = localFont({ src: "./fonts/Montserrat-VF.ttf", variable: "--font-montserrat", weight: "100 900", display: "swap" });
const pacifico = localFont({ src: "./fonts/Pacifico-Regular.ttf", variable: "--font-pacifico", display: "swap" });

export const metadata: Metadata = {
  // Endereço oficial: usado nas prévias de link do WhatsApp e Instagram.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://otropicalacai.com.br"),
  title: "Tropical Açaí · Sousa-PB",
  description: "Açaí, milkshakes, sorvetes e picolés em Sousa-PB. Peça online para entrega ou retirada.",
  // Ícone do site (cliente): marca no roxo + sacola. O balcão tem o seu (ver app/balcao/layout.tsx).
  icons: {
    icon: [{ url: "/icones/site-fav-32.png", sizes: "32x32", type: "image/png" }, { url: "/icones/site-fav-48.png", sizes: "48x48", type: "image/png" }, { url: "/icones/site-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icones/site-180.png", sizes: "180x180" }],
  },
  manifest: "/site.webmanifest",
  appleWebApp: { capable: true, title: "Tropical Açaí", statusBarStyle: "black-translucent" },
  openGraph: { title: "Tropical Açaí", description: "O sabor gelado para os dias quentes", images: ["/img/logo.png"], locale: "pt_BR" },
};

// Barra do navegador no celular com a cor da marca (combina com o cabeçalho)
export const viewport: Viewport = { themeColor: "#2a0a44" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body className={`${montserrat.variable} ${pacifico.variable} font-sans`}>{children}</body>
    </html>
  );
}
