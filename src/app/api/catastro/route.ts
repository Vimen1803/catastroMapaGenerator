import { NextResponse, type NextRequest } from "next/server";
import { getParcel } from "@/lib/catastro";
import { DEFAULT_COLOR } from "@/lib/colors";
import { CatastroServiceError } from "@/lib/gml";
import { buildKml } from "@/lib/kml";
import { normalizeRefcat } from "@/lib/refcat";
import type { CatastroErrorBody } from "@/lib/types";

const CACHE_OK = "public, s-maxage=86400, stale-while-revalidate=604800";

/**
 * GET /api/catastro?refcat=50900A00100001[&format=json|geojson|kml]
 *
 * Proxy de servidor hacia el WFS INSPIRE del Catastro (evita CORS),
 * con parseo del GML y normalización de ejes a [lon, lat].
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const raw = params.get("refcat") ?? params.get("ref") ?? "";
  const format = (params.get("format") ?? "json").toLowerCase();

  const ref = normalizeRefcat(raw);
  if (!ref.refcat) {
    return NextResponse.json<CatastroErrorBody>(
      { error: ref.error ?? "Referencia no válida" },
      { status: 400 },
    );
  }

  try {
    const parcel = await getParcel(ref.refcat);

    if (format === "kml") {
      const loaded = {
        id: parcel.refcat,
        data: parcel,
        name: "",
        crop: "",
        notes: "",
        color: DEFAULT_COLOR,
      };
      return new NextResponse(buildKml([loaded], `Parcela ${parcel.refcat}`), {
        headers: {
          "Content-Type": "application/vnd.google-earth.kml+xml; charset=utf-8",
          "Content-Disposition": `inline; filename="${parcel.refcat}.kml"`,
          "Cache-Control": CACHE_OK,
        },
      });
    }
    if (format === "geojson") {
      return NextResponse.json(parcel.feature, {
        headers: { "Content-Type": "application/geo+json", "Cache-Control": CACHE_OK },
      });
    }
    return NextResponse.json(parcel, { headers: { "Cache-Control": CACHE_OK } });
  } catch (err) {
    const status = err instanceof CatastroServiceError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Error desconocido";
    if (status >= 500) console.error(`[api/catastro] ${ref.refcat}:`, err);
    return NextResponse.json<CatastroErrorBody>(
      { error: message, refcat: ref.refcat },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
