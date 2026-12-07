"use client";

import { useEffect, useState } from "react";

/**
 * Aviso para instalar el mapa compartido en la pantalla de inicio del móvil.
 *
 * - Android (Chrome, Samsung Internet, Edge): el navegador lanza
 *   `beforeinstallprompt` si la página tiene manifiesto; se guarda y el botón
 *   «Instalar» abre el diálogo del sistema.
 * - iPhone y iPad: no hay diálogo; se explica cómo hacerlo desde Compartir.
 *
 * No sale en el ordenador, ya instalado (modo app), ni durante una semana
 * después de cerrarlo.
 *
 * El manifiesto solo se pone fuera de Apple: en Android la app instalada abre
 * `/mapa` (su start_url) y recupera el último mapa visto (ver lastMap). En el
 * iPhone, sin manifiesto, el icono guarda la dirección completa, con las
 * parcelas, y la app instalada tiene almacenamiento propio, así que no podría
 * recuperarlo.
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const MANIFEST = "/mapa.webmanifest";
const DISMISSED_KEY = "mapa:instalar-cerrado";
const SNOOZE_MS = 7 * 24 * 3600 * 1000;

const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const isPhone = () => window.matchMedia("(pointer: coarse)").matches;

function snoozed(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(DISMISSED_KEY) ?? 0) < SNOOZE_MS;
  } catch {
    return false;
  }
}

/** Pone el manifiesto (fuera de Apple) para que el navegador ofrezca instalar. */
function useManifest() {
  useEffect(() => {
    if ("__TAURI_INTERNALS__" in window || isApple()) return;
    if (document.querySelector('link[rel="manifest"]')) return;
    const link = document.createElement("link");
    link.rel = "manifest";
    link.href = MANIFEST;
    document.head.appendChild(link);
    return () => link.remove();
  }, []);
}

type Mode = { kind: "prompt"; event: InstallPromptEvent } | { kind: "apple" } | null;

export default function InstallBanner() {
  const [mode, setMode] = useState<Mode>(null);
  useManifest();

  useEffect(() => {
    if (!isPhone() || isStandalone() || snoozed()) return;
    if (isApple()) {
      // Tras un momento, para que primero se vea el mapa.
      const t = window.setTimeout(() => setMode({ kind: "apple" }), 1500);
      return () => window.clearTimeout(t);
    }
    const onPrompt = (e: Event) => {
      e.preventDefault(); // sin la mini barra del navegador: sale nuestro aviso
      if (snoozed()) return; // cerrado en esta misma visita
      setMode({ kind: "prompt", event: e as InstallPromptEvent });
    };
    const onInstalled = () => setMode(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!mode) return null;

  const close = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    } catch {
      /* sin almacenamiento: solo se cierra ahora */
    }
    setMode(null);
  };

  const install = async () => {
    if (mode.kind !== "prompt") return;
    await mode.event.prompt();
    const { outcome } = await mode.event.userChoice;
    if (outcome === "accepted") setMode(null);
    else close();
  };

  return (
    <div
      role="region"
      aria-label="Instalar el mapa"
      className="flex shrink-0 items-center gap-3 border-b border-green-200 bg-green-50 px-3 py-2.5 text-green-950"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/mapa-192.png" alt="" width={36} height={36} className="size-9 shrink-0" />
      <div className="min-w-0 flex-1 text-[13px] leading-snug">
        <p className="font-semibold">Ten este mapa en tu pantalla de inicio</p>
        {mode.kind === "apple" ? (
          <p className="text-green-900/90">
            Pulsa{" "}
            <svg
              viewBox="0 0 24 24"
              aria-label="Compartir"
              role="img"
              className="inline size-4 -translate-y-px fill-none stroke-current stroke-2 align-middle"
            >
              <path
                d="M12 3v12m0-12L8 7m4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>{" "}
            y elige <b>Añadir a pantalla de inicio</b>.
          </p>
        ) : (
          <p className="text-green-900/90">Se abrirá como una app, sin buscar el enlace.</p>
        )}
      </div>
      {mode.kind === "prompt" && (
        <button
          type="button"
          onClick={() => void install()}
          className="shrink-0 rounded-md bg-accent px-3.5 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
        >
          Instalar
        </button>
      )}
      <button
        type="button"
        onClick={close}
        aria-label="Ahora no"
        title="Ahora no"
        className="-mr-1 shrink-0 px-1.5 text-2xl leading-none text-green-900/50 hover:text-green-950"
      >
        ×
      </button>
    </div>
  );
}
