/**
 * Exporta el visor como archivos estáticos (out/) para la app de escritorio.
 * Tauri lo ejecuta antes de compilar (`beforeBuildCommand`).
 */
import { spawnSync } from "node:child_process";

const { status } = spawnSync("npx", ["next", "build"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, DESKTOP_BUILD: "1", NEXT_TELEMETRY_DISABLED: "1" },
});
process.exit(status ?? 1);
