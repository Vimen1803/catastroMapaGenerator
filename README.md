# Visor catastral · KML y Excel

Aplicación Next.js para consultar parcelas del **Catastro español** por referencia catastral,
verlas sobre satélite y exportarlas a **KML** (Google My Maps) y **Excel (.xlsx)**.

- **Web** (https://catastrogenerator.vercel.app/): la *landing* de descarga (`src/app/page.tsx`) y
  el **mapa compartido** (`/mapa`, `src/app/mapa/page.tsx`).
- **App de escritorio** (Windows, un solo `.exe` portable hecho con Tauri): el visor completo en
  `/visor`. Se descarga desde la landing con `releases/latest/download/VisorCatastral.exe`: sube
  siempre el ejecutable con ese nombre y actualiza versión y tamaño en `src/lib/release.ts`.

El visor usa la extensión `.desktop.tsx`: `next.config.ts` solo la incluye en `pageExtensions` con
`DESKTOP_BUILD=1` o en `next dev`, así que el build de Vercel no lo contiene. El mapa compartido
(`/mapa`) sí está en la web: tiene que existir antes de publicar una versión del `.exe` que genere
enlaces a él.

## Funcionalidades

- **Flujo acumulativo**: sube un Excel (.xlsx) guardado previamente (se detectan automáticamente la
  columna de Referencia Catastral y las opcionales Nombre, Cultivo, Notas y Color) y/o pega
  referencias a mano (líneas, comas o espacios). Todo se suma a la tabla activa sin duplicados y el
  mapa vuela automáticamente a la primera parcela cargada del lote.
- **Solo la referencia catastral**: al cargarla, el visor obtiene del Catastro (servicio
  `Consulta_DNPRC`) el municipio, la provincia, el paraje, el polígono y la parcela, la clase, el
  uso, los cultivos o aprovechamientos con su superficie e intensidad, y las construcciones; el
  código postal de las rústicas, que el Catastro no da, sale de la dirección más cercana según
  CartoCiudad (IGN). El nombre se rellena como «PARAJE (Pol. X - Parc. Y)» (en urbana, la
  dirección) y el cultivo con los del Catastro, sin pisar lo que ya hubiera escrito o importado.
  Todo aparece en la tarjeta de la parcela al pulsarla en el mapa (`src/lib/parcelInfo.ts`,
  `src/components/ParcelCard.tsx`) y se añade al Excel y a los datos del KML.
- **Tabla editable**: estado (Cargada, Cargando, Pendiente, Error), Nombre (vacío = usa la
  referencia), Cultivo, Notas, color del polígono y eliminar fila. Al pulsar una fila el mapa vuela
  hasta la parcela.
- Consultas en cola con un máximo de **4 peticiones simultáneas** y progreso discreto en la barra.
- **Mapa** (react-leaflet, cargado con `ssr: false`): satélite Esri World Imagery u OpenStreetMap,
  interruptor de etiquetas permanentes con el nombre de cada parcela y popup con todos los datos, un
  botón **Cómo llegar** (ruta en Google Maps hasta un punto interior de la parcela) y otro
  **Compartir**, que abre «Compartir mapa» con esa parcela ya marcada.
- **Ayuda integrada**: el enlace «¿Cómo subir a Google Maps?» de la cabecera explica paso a paso,
  con capturas reales, la importación en Google My Maps (`src/assets/help/`).
- **Descargar KML** (`parcelas_catastro.kml`) para Google My Maps, con dos carpetas:
  - *Ubicaciones de Parcelas*: un pin por parcela, del mismo color, en el centro de la parcela
    (su punto de etiqueta). En la app de Google Maps los polígonos no tienen punto al que ir y su
    «Cómo llegar» no hace nada; el del pin sí traza la ruta. Esta carpeta va primero en el KML, y
    My Maps la importa como la capa de arriba: al tocar un pin que está encima de su parcela, la
    app da prioridad a la capa de arriba y abre la ficha del pin, no la del recinto.
  - *Polígonos de Parcelas*: polígonos con su color, nombre y datos (ExtendedData). En My Maps,
    el nombre encima de cada recinto se pone con **Establecer etiquetas → nombre** en esta capa.
    Cada recinto lleva un hueco redondo alrededor de su pin (hasta 30 m de radio y el 75 % de la
    distancia al borde; sin hueco si no caben 6 m, `src/lib/pin.ts`): el pin de My Maps es
    pequeño y no se puede agrandar desde el KML, así que un toque que no lo acierta cae en el
    hueco y no abre la ficha del recinto. La punta del pin va algo al sur del centro para que el
    dibujo quede dentro del círculo. My Maps mide el área sin el hueco: la superficie real está
    en el dato «Superficie (ha)».
  - La descripción del pin es «Cómo llegar: enlace», y la del recinto, «Para llegar, toca el pin
    del centro de la parcela. Ubicación: enlace». El enlace abre ese punto como lugar de Google
    Maps, con sus botones Cómo llegar, Guardar, Cerca, Enviar al teléfono y Compartir. Va como
    texto plano porque My Maps no respeta los `<a>`: solo enlaza las URL.
- **Compartir mapa**: un enlace `https://catastrogenerator.vercel.app/mapa#…` para mandar por
  WhatsApp o correo (`src/components/ShareModal.tsx`). Quien lo abre ve las parcelas sobre el
  satélite, con su nombre y color, y al tocar **cualquier punto** de una sale una ficha con el botón
  **Cómo llegar** (ruta en Google Maps), los datos de la parcela pedidos en ese momento al Catastro
  (los mismos que en el visor) y un botón **Compartir** (menú del móvil o copiar el enlace); también
  tiene la lista de parcelas y **Mi ubicación**, con la distancia a cada parcela
  (`src/components/SharedMap.tsx`). No hace falta cuenta.
  - En el diálogo se puede elegir una parcela: el enlace la abre marcada, con su ficha abierta y el
    zoom puesto en ella. Va tras los datos como `.REFERENCIA`, sin comprimir, y la página la cambia
    en la dirección al tocar otra parcela: compartir desde la ficha comparte la que está abierta.
  - **Instalar en el móvil** (`src/components/InstallBanner.tsx`): en el móvil sale un aviso para
    ponerlo en la pantalla de inicio. En Android usa el diálogo del navegador (`beforeinstallprompt`,
    manifiesto `public/mapa.webmanifest`, que solo se pone fuera de Apple); la app instalada abre
    `/mapa` y muestra el último mapa visto, guardado en `localStorage`. En el iPhone explica el paso
    de Compartir → «Añadir a pantalla de inicio»; sin manifiesto, el icono guarda el enlace entero.
    No sale en el ordenador, ya instalado, ni en una semana tras cerrarlo.
  - Todo va en el fragmento del enlace (lo que sigue a `#`), que el navegador no envía al servidor:
    no hay base de datos. Lleva un título opcional y, por parcela, la referencia, el color y el
    nombre (no el cultivo ni las notas), comprimidos con `deflate-raw` y en base64url
    (`src/lib/share.ts`); 7 parcelas ocupan unos 150 caracteres. La página pide la forma de cada
    parcela al WFS del Catastro, como el visor.
  - Desde `next dev` el enlace apunta al servidor local, para probarlo.
- **Descargar Excel** (`parcelas_actualizadas.xlsx`): Referencia Catastral, Nombre, Cultivo, Notas,
  Color, Municipio, Provincia, Código postal, Paraje, Polígono, Parcela, Uso, Superficie_ha,
  Latitud_Centroide, Longitud_Centroide y Estado; listo para volver a subirse.

## Consulta al Catastro

El visor consulta directamente desde el navegador el WFS INSPIRE del Catastro
(`ovc.catastro.meh.es/INSPIRE/wfsCP.aspx`, `STOREDQUERIE_ID=GetParcel`, `srsname=EPSG::4326`), que
responde con `Access-Control-Allow-Origin: *`; no hace falta proxy ni servidor (`src/lib/catastro.ts`).
El GML se convierte a GeoJSON en `[lon, lat]` con superficie geodésica en hectáreas, centroide y
punto de etiqueta.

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

`src-tauri/` empaqueta el visor con [Tauri](https://tauri.app/) en **un solo `.exe` portable, sin
instalador**: doble clic y se abre. No lleva Chromium dentro: usa Microsoft Edge WebView2, que viene
con Windows 11 y Windows 10 actualizado (si falta, la app lo avisa y ofrece la página de descarga de
Microsoft). Tampoco hay servidor: `DESKTOP_BUILD=1` exporta el sitio como estático (`out/`) y Tauri lo
incrusta en el ejecutable.

- Los enlaces externos (Cómo llegar, Ficha del Catastro, My Maps, WhatsApp) se abren en el navegador
  del sistema, y los `mailto:` en el programa de correo.
- El KML y el Excel se guardan en Descargas. Al terminar, un aviso verde dice el nombre del archivo
  (con «(1)», «(2)»… si ya existía) y tiene un botón **Mostrar en la carpeta**. Rust avisa a la
  página con el evento `descarga` desde `on_download` (`src-tauri/src/main.rs`,
  `src/components/DownloadToast.tsx`).
- Al cerrar con parcelas en la tabla pide confirmación con un diálogo nativo (`src/lib/desktop.ts`).
- La caché de WebView2 va a la carpeta temporal, no a `%LOCALAPPDATA%`.

Requisitos para compilar: [Rust](https://rustup.rs/) y Visual Studio Build Tools con «Desarrollo
para el escritorio con C++».

```bash
npm install
npm run desktop:dev    # ventana de la app sobre next dev
npm run desktop        # → src-tauri/target/release/visor-catastral.exe (~4,5 MB)
```

El ejecutable no está firmado: la primera vez Windows SmartScreen pide «Más información → Ejecutar
de todas formas».

## Estructura

```
src-tauri/                    App de escritorio (Tauri: main.rs, tauri.conf.json, iconos)
src/
  app/page.tsx                Landing de descarga (única página de la web)
  app/visor/page.desktop.tsx  Visor (solo escritorio y next dev)
  app/mapa/page.tsx           Mapa compartido por enlace (web)
  lib/release.ts              Versión, tamaño y enlace del .exe de la última release
  lib/desktop.ts              Integración con Tauri (confirmar cierre)
  lib/catastro.ts             Cliente del WFS (navegador)
  lib/gml.ts                  Parser GML, ejes, reproyección, área y etiqueta
  lib/refcat.ts               Normalización de referencias
  lib/kml.ts                  Generador KML
  lib/pin.ts                  Pin y hueco alrededor del pin en el KML
  lib/share.ts                Enlace del mapa compartido (codificar y leer)
  lib/tiles.ts                Capas base (satélite y mapa)
  lib/excel.ts                Exportación/importación Excel (ExcelJS bajo demanda)
  lib/colors.ts               Paleta y conversión de colores a KML
  lib/queue.ts                Cola con concurrencia limitada
  components/CatastroApp.tsx  Interfaz principal (estado, cola, exportaciones)
  components/ParcelTable.tsx  Tabla editable
  components/HelpModal.tsx    Modal de ayuda para Google My Maps
  components/ParcelMap.tsx    Mapa Leaflet (solo cliente)
  components/ShareModal.tsx   Diálogo «Compartir mapa»
  components/SharedMap.tsx    Mapa compartido para el móvil (solo cliente)
  components/InstallBanner.tsx Aviso «Instalar en la pantalla de inicio» del mapa compartido
public/mapa.webmanifest       Manifiesto de la app del mapa compartido (iconos en public/icons/)
```

Datos: © Dirección General del Catastro. Imágenes satélite: © Esri, Maxar, Earthstar Geographics.
