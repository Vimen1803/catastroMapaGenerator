/**
 * Prepara lo que empaqueta la app de escritorio:
 *  1. `next build` con DESKTOP_BUILD=1 (salida standalone) en la raíz del proyecto.
 *  2. Copia .next/standalone + .next/static + public a desktop/server
 *     (resolviendo enlaces simbólicos para que la carpeta sea portable).
 *  3. Genera desktop/icon.png (512 px) a partir de src/app/icon.svg.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(desktopDir, "..");
const out = path.join(desktopDir, "server");

console.log("› next build (standalone)…");
const build = spawnSync("npm", ["run", "build"], {
  cwd: root,
  stdio: "inherit",
  shell: true,
  env: { ...process.env, DESKTOP_BUILD: "1", NEXT_TELEMETRY_DISABLED: "1" },
});
if (build.status !== 0) process.exit(build.status ?? 1);

const standalone = path.join(root, ".next", "standalone");
if (!existsSync(path.join(standalone, "server.js"))) {
  console.error("No se ha generado .next/standalone/server.js");
  process.exit(1);
}

console.log("› Copiando servidor a desktop/server…");
rmSync(out, { recursive: true, force: true });
const copy = (from, to) => cpSync(from, to, { recursive: true, dereference: true });
copy(standalone, out);
copy(path.join(root, ".next", "static"), path.join(out, ".next", "static"));
copy(path.join(root, "public"), path.join(out, "public"));
// Variables de entorno locales: nunca dentro del ejecutable.
for (const f of [".env", ".env.production", ".env.local"]) rmSync(path.join(out, f), { force: true });
// sharp solo lo usa el optimizador de imágenes, desactivado en escritorio.
for (const dir of ["sharp", "@img"]) rmSync(path.join(out, "node_modules", dir), { recursive: true, force: true });

console.log("› Generando icono…");
const require = createRequire(path.join(root, "package.json"));
const sharp = require("sharp");
await sharp(path.join(root, "src", "app", "icon.svg"), { density: 300 })
  .resize(512, 512)
  .png()
  .toFile(path.join(desktopDir, "icon.png"));

console.log("✓ Servidor listo en desktop/server");
