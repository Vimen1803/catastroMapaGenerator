# Visor catastral · KML y Excel

Aplicación Next.js para consultar parcelas del **Catastro español** por referencia catastral,
verlas sobre ortofoto PNOA y exportarlas a **KML**, **Excel (.xlsx)** y **GeoJSON**.

## Funcionalidades

- Pega referencias (una por línea, o separadas por comas / punto y coma) o importa un
  `.xlsx`, `.csv` o `.txt`. Se aceptan referencias de 14 o 20 caracteres, con o sin espacios.
- Consultas en cola con un máximo de **4 peticiones simultáneas**, progreso en la barra
  superior, botón para detener y reintento individual de las que fallen.
- Mapa Leaflet con ortofoto PNOA, mapa base IGN, OpenStreetMap y la capa WMS del parcelario
  catastral; etiquetas que siempre caen dentro de la parcela.
- Exportación:
  - **KML**: un Placemark por parcela con sus polígonos (incluidos huecos interiores), el punto
    de etiqueta, la superficie y un enlace a la Sede Electrónica.
  - **Excel**: referencia, estado, superficie calculada (ha) y catastral (m²), centroide, punto
    de etiqueta, nº de recintos y huecos, enlace a la ficha y errores.
  - **GeoJSON**: `FeatureCollection` RFC 7946.

## API

```
GET /api/catastro?refcat=50900A00100001[&format=json|geojson|kml]
```

Proxy de servidor al WFS INSPIRE del Catastro (`ovc.catastro.meh.es/INSPIRE/wfsCP.aspx`,
`STOREDQUERIE_ID=GetParcel`, `srsname=EPSG::4326`). Así se evita el CORS. La respuesta incluye la
geometría en `[lon, lat]`, la superficie geodésica en hectáreas, el centroide y el punto de etiqueta.

| Código | Significado                                   |
| ------ | --------------------------------------------- |
| 200    | Parcela encontrada                            |
| 400    | Referencia mal formada                        |
| 404    | El Catastro no encuentra la parcela           |
| 502/504| Error o tiempo de espera del servicio externo |

### Detalles del parseo GML

- **Orden de ejes**: el GML 3.2 en EPSG:4326 llega como *lat lon*, pero KML y GeoJSON exigen
  *lon, lat*. No se asume el orden: se comprueba numéricamente contra los rangos de España
  (latitud 27–44, longitud −19–5) y se rechaza cualquier geometría que quede fuera.
- **Coordenadas proyectadas** (ETRS89/WGS84/ED50 UTM 28–31, REGCAN95, Web Mercator): se
  reproyectan con `proj4`.
- Soporta `Polygon`, `PolygonPatch`, `Surface`, `MultiSurface` y anillos `interior`. Los anillos
  se reorientan según RFC 7946.
- Superficie con `@turf/area`. Etiqueta con `polylabel` (polo de inaccesibilidad del recinto
  mayor, garantizado dentro aunque la parcela sea cóncava o tenga huecos) y `@turf/point-on-feature`
  como respaldo.

## Desarrollo

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # compilación de producción
npm run lint
```

Despliegue: listo para Vercel sin configuración adicional (no requiere variables de entorno).

## Estructura

```
src/
  app/api/catastro/route.ts   Route Handler (proxy WFS + formatos)
  lib/catastro.ts             Cliente del WFS (servidor)
  lib/gml.ts                  Parser GML, ejes, reproyección, área y etiqueta
  lib/refcat.ts               Normalización de referencias
  lib/kml.ts                  Generador KML
  lib/excel.ts                Exportación/importación Excel (ExcelJS bajo demanda)
  lib/queue.ts                Cola con concurrencia limitada
  components/CatastroApp.tsx  Interfaz principal
  components/ParcelMap.tsx    Mapa Leaflet (solo cliente)
```

Datos: © Dirección General del Catastro. Ortofoto: PNOA © SCNE / IGN.
