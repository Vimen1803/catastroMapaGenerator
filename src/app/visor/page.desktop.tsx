import type { Metadata } from "next";
import CatastroApp from "@/components/CatastroApp";

export const metadata: Metadata = {
  title: "Visor catastral",
};

export default function Visor() {
  return <CatastroApp />;
}
