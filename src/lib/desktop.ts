"use client";

/** ¿Se está ejecutando dentro de la app de escritorio (Tauri)? */
export const isDesktop = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/**
 * En la app de escritorio, cada descarga terminada (KML, Excel) llega desde
 * Rust con la ruta donde se ha guardado (o null si falló). Devuelve la función
 * que deja de escuchar.
 */
export function onDesktopDownload(cb: (path: string | null) => void): () => void {
  if (!isDesktop()) return () => {};
  let disposed = false;
  let unlisten: (() => void) | undefined;
  void import("@tauri-apps/api/event").then(async ({ listen }) => {
    const off = await listen<[string | null, boolean]>("descarga", ({ payload: [path, ok] }) =>
      cb(ok ? path : null),
    );
    if (disposed) off();
    else unlisten = off;
  });
  return () => {
    disposed = true;
    unlisten?.();
  };
}

/** Abre el Explorador con el archivo seleccionado. */
export async function revealInFolder(path: string): Promise<void> {
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("plugin:opener|reveal_item_in_dir", { paths: [path] });
}

/**
 * En la app de escritorio, cerrar la ventana no dispara `beforeunload`: se
 * intercepta el cierre y se pregunta con un diálogo nativo si hay trabajo sin
 * exportar. Devuelve la función que deshace el registro.
 */
export function guardDesktopClose(shouldWarn: () => boolean): () => void {
  if (!isDesktop()) return () => {};
  let disposed = false;
  let unlisten: (() => void) | undefined;

  void (async () => {
    const [{ getCurrentWindow }, { ask }] = await Promise.all([
      import("@tauri-apps/api/window"),
      import("@tauri-apps/plugin-dialog"),
    ]);
    const off = await getCurrentWindow().onCloseRequested(async (event) => {
      if (!shouldWarn()) return;
      const leave = await ask(
        "Las parcelas de la tabla se perderán si no las has descargado en Excel o KML.",
        {
          title: "¿Salir del Visor catastral?",
          kind: "warning",
          okLabel: "Salir",
          cancelLabel: "Cancelar",
        },
      );
      if (!leave) event.preventDefault();
    });
    if (disposed) off();
    else unlisten = off;
  })();

  return () => {
    disposed = true;
    unlisten?.();
  };
}
