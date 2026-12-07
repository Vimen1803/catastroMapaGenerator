import type { Metadata } from "next";
import SharedViewer from "@/components/SharedViewer";

const description =
  "Tus parcelas sobre el satélite. Toca una para que Google Maps te lleve hasta ella.";

export const metadata: Metadata = {
  title: "Mapa de parcelas · Visor catastral",
  description,
  // Cada enlace es privado de quien lo recibe: nada que indexar.
  robots: { index: false, follow: false },
  openGraph: { title: "Mapa de parcelas", description, siteName: "Visor catastral" },
  // Para «Añadir a pantalla de inicio» en el iPhone (el manifiesto lo pone InstallBanner).
  icons: { apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { title: "Parcelas", capable: true },
};

/** Mapa compartido: las parcelas van en el fragmento del enlace (ver lib/share.ts). */
export default function Mapa() {
  return <SharedViewer />;
}
