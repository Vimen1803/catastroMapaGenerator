/**
 * electron-builder excluye siempre las carpetas node_modules de extraResources.
 * El servidor Next autónomo las necesita, así que se copian tras empaquetar
 * (afterPack se ejecuta antes de generar el .exe portable).
 */
const fs = require("node:fs");
const path = require("node:path");

exports.default = async function afterPack(context) {
  const from = path.join(__dirname, "..", "server", "node_modules");
  const to = path.join(context.appOutDir, "resources", "server", "node_modules");
  if (!fs.existsSync(from)) throw new Error(`Falta ${from}: ejecuta antes "npm run server".`);
  fs.cpSync(from, to, { recursive: true, dereference: true });
  if (!fs.existsSync(path.join(to, "next", "package.json"))) {
    throw new Error("No se copió next en resources/server/node_modules");
  }
  console.log("  • node_modules del servidor copiado a resources/server");
};
