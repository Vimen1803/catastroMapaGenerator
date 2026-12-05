# Visor catastral · KML y Excel

Aplicación Next.js para consultar parcelas del **Catastro español** por referencia catastral,
verlas sobre satélite y exportarlas a **KML** (Google My Maps) y **Excel (.xlsx)**.

- **Web** (https://catastrogenerator.vercel.app/): solo la *landing* de descarga (`src/app/page.tsx`).
- **App de escritorio** (Windows, portable): el visor completo en `/visor` y el proxy `/api/catastro`.
  Se descarga desde la landing; el enlace apunta al ZIP de la última release
  (`src/lib/release.ts`, actualízalo al publicar otra versión).

El visor y la API usan las extensiones `.desktop.tsx` / `.desktop.ts`: `next.config.ts` solo las
incluye en `pageExtensions` con `DESKTOP_BUILD=1` o en `next dev`, así que el build de Vercel no los
contiene.

## Funcionalidades

- **Flujo acumulativo**: sube un Excel (.xlsx) guardado previamente (se detectan automáticamente la
  columna de Referencia Catastral y las opcionales Nombre, Cultivo, Notas y Color) y/o pega
  referencias a mano (líneas, comas o espacios). Todo se suma a la tabla activa sin duplicados y el
  mapa vuela automáticamente a la primera parcela cargada del lote.
- **Tabla editable**: estado (Cargada, Cargando, Pendiente, Error), Nombre (vacío = usa la
  referencia), Cultivo, Notas, color del polígono y eliminar fila. Al pulsar una fila el mapa vuela
  hasta la parcela.
- Consultas en cola con un máximo de **4 peticiones simultáneas** y progreso discreto en la barra.
- **Mapa** (react-leaflet, cargado con `ssr: false`): satélite Esri World Imagery u OpenStreetMap,
  interruptor de etiquetas permanentes con el nombre de cada parcela y popup con todos los datos y
  un botón **Cómo llegar** (ruta en Google Maps hasta un punto interior de la parcela). El mismo
  enlace va en la descripción de cada parcela del KML; My Maps lo muestra como enlace pulsable.
- **Ayuda integrada**: el enlace «¿Cómo subir a Google Maps?» de la cabecera explica paso a paso,
  con capturas reales, la importación en Google My Maps (`src/assets/help/`).
- **Descargar KML** (`parcelas_catastro.kml`) para Google My Maps, con dos carpetas:
  - *Polígonos de Parcelas*: polígonos con su color, nombre y metadatos en la descripción.
  - *Etiquetas de Parcelas*: un punto por parcela con icono invisible (`scale 0`), para Google
    Earth y otros visores KML. My Maps ignora ese tamaño y pinta un círculo, así que allí es mejor
    poner **Establecer etiquetas → nombre** en la capa *Polígonos de Parcelas* y desmarcar esta.
- **Descargar Excel** (`parcelas_actualizadas.xlsx`): Referencia Catastral, Nombre, Cultivo, Notas,
  Color, Superficie_ha, Latitud_Centroide, Longitud_Centroide y Estado; listo para volver a subirse.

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
npm run dev      # landing en http://localhost:3000 y visor en http://localhost:3000/visor
npm run build    # compilación de producción
npm run lint
```

Despliegue: listo para Vercel sin configuración adicional (no requiere variables de entorno). El
build web solo genera la landing.

### Sin conexión

Si se pierde internet, una franja bajo la cabecera lo avisa y reintenta cada 5 s (o al pulsar
**Reintentar ahora**). La conexión se confirma con una petición real al Catastro y a las teselas,
no solo con `navigator.onLine`. Al volver, las consultas que fallaron por la red se repiten solas y
el mapa recarga sus teselas.

## App de escritorio portable (Windows)

`desktop/` empaqueta la misma app con Electron en un **ZIP portable, sin instalador**: se
descomprime en cualquier carpeta o pendrive y se abre `Visor catastral.exe`. Dentro va el servidor
Next autónomo (`output: "standalone"`), que arranca en un puerto libre de `127.0.0.1` y hace de
proxy al Catastro; la ventana abre `/visor`. La caché de Chromium va a la carpeta temporal, no a
`%APPDATA%`.

```bash
npm install            # en la raíz
npm --prefix desktop install
npm run desktop        # → desktop/release/VisorCatastral-<versión>-portable-win-x64.zip
```

Se eligió ZIP y no el `.exe` de un solo archivo (`portable` de electron-builder) porque este
descomprime ~390 MB en la carpeta temporal en cada arranque: 50 s frente a 2-4 s desde la carpeta.
El ejecutable no está firmado: la primera vez Windows SmartScreen pide «Más información → Ejecutar
de todas formas» (lo explica `desktop/LEEME.txt`, incluido en el ZIP).

## Estructura

```
src/
  app/page.tsx                Landing de descarga (única página de la web)
  app/visor/page.desktop.tsx  Visor (solo escritorio y next dev)
  app/api/catastro/route.desktop.ts  Route Handler: proxy WFS + formatos (ídem)
  lib/release.ts              Versión y enlace del ZIP de la última release
  lib/catastro.ts             Cliente del WFS (servidor)
  lib/gml.ts                  Parser GML, ejes, reproyección, área y etiqueta
  lib/refcat.ts               Normalización de referencias
  lib/kml.ts                  Generador KML
  lib/excel.ts                Exportación/importación Excel (ExcelJS bajo demanda)
  lib/colors.ts               Paleta y conversión de colores a KML
  lib/queue.ts                Cola con concurrencia limitada
  components/CatastroApp.tsx  Interfaz principal (estado, cola, exportaciones)
  components/ParcelTable.tsx  Tabla editable
  components/HelpModal.tsx    Modal de ayuda para Google My Maps
  components/ParcelMap.tsx    Mapa Leaflet (solo cliente)
```

Datos: © Dirección General del Catastro. Imágenes satélite: © Esri, Maxar, Earthstar Geographics.
