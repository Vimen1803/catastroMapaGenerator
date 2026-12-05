declare module "polylabel" {
  /** Polo de inaccesibilidad: el punto interior más alejado del borde. */
  export default function polylabel(
    polygon: number[][][],
    precision?: number,
    debug?: boolean,
  ): [number, number] & { distance: number };
}
