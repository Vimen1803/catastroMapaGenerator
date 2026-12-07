// Sin ventana de consola en la versión final.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::webview::DownloadEvent;
use tauri::{Emitter, Manager, Url, WebviewUrl, WebviewWindowBuilder};

const APP_NAME: &str = "Visor catastral";
/// Instalador oficial de Microsoft Edge WebView2 (Evergreen bootstrapper).
const WEBVIEW2_URL: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

/// Enlaces externos (Cómo llegar, Ficha del Catastro, My Maps…) en el navegador
/// del sistema, sin salir del visor ni disparar el aviso de `beforeunload`.
const INIT_SCRIPT: &str = r#"
(() => {
  const external = (href) => {
    try {
      const u = new URL(href, location.href);
      return /^https?:$/.test(u.protocol) && u.origin !== location.origin ? u.href : null;
    } catch { return null; }
  };
  const openExternal = (url) =>
    window.__TAURI_INTERNALS__.invoke("plugin:opener|open_url", { url });
  document.addEventListener("click", (e) => {
    const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
    if (!a || a.hasAttribute("download") || e.defaultPrevented) return;
    const url = external(a.href);
    if (url) { e.preventDefault(); openExternal(url); }
  }, true);
  const open = window.open;
  window.open = (href, ...rest) => {
    const url = href ? external(String(href)) : null;
    if (url) { openExternal(url); return null; }
    return open.call(window, href, ...rest);
  };
})();
"#;

/// Solo se navega dentro de la propia app; lo demás se abre fuera.
fn is_internal(url: &Url) -> bool {
    matches!(url.scheme(), "tauri" | "blob" | "data" | "about")
        || url.host_str() == Some("tauri.localhost")
        || (cfg!(debug_assertions) && url.host_str() == Some("localhost"))
}

#[cfg(windows)]
fn ask_install_webview2() {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        MessageBoxW, IDYES, MB_ICONWARNING, MB_YESNO,
    };
    let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let text = wide(
        "Para funcionar, el Visor catastral necesita Microsoft Edge WebView2, \
         que viene con Windows 11 y con Windows 10 actualizado.\n\n\
         ¿Quieres abrir la página de descarga de Microsoft para instalarlo?",
    );
    let caption = wide(APP_NAME);
    let answer = unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            text.as_ptr(),
            caption.as_ptr(),
            MB_YESNO | MB_ICONWARNING,
        )
    };
    if answer == IDYES {
        let _ = tauri_plugin_opener::open_url(WEBVIEW2_URL, None::<&str>);
    }
}

fn main() {
    #[cfg(windows)]
    if tauri::webview_version().is_err() {
        ask_install_webview2();
        return;
    }

    tauri::Builder::default()
        // Una sola ventana: si se abre otra vez, se enfoca la existente.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("visor/".into()))
                .title(APP_NAME)
                .inner_size(1360.0, 860.0)
                .min_inner_size(960.0, 620.0)
                .center()
                // Portable: la caché de WebView2 va a la carpeta temporal, no a %LOCALAPPDATA%.
                .data_directory(std::env::temp_dir().join("visor-catastral"))
                .initialization_script(INIT_SCRIPT)
                // Descargas (KML, Excel) a la carpeta Descargas, sin la ventanita de
                // WebView2: al terminar se avisa a la página con la ruta del archivo
                // para que muestre «Guardado en…».
                .on_download(|webview, event| {
                    if let DownloadEvent::Finished { path, success, .. } = event {
                        let path = path.map(|p| p.to_string_lossy().into_owned());
                        let _ = webview.emit("descarga", (path, success));
                    }
                    true
                })
                .on_navigation(move |url| {
                    if is_internal(url) {
                        return true;
                    }
                    if matches!(url.scheme(), "http" | "https" | "mailto") {
                        use tauri_plugin_opener::OpenerExt;
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    false
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error al iniciar el Visor catastral");
}
