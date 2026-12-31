export as namespace StickySweep;

export type Edge = "left" | "right" | "top" | "bottom";
export interface Options {
  /** Omit for the document viewport. A selector matches the nearest ancestor. */
  root?: string | Element;
  edge?: Edge;
  /** Expected distance from the specified edge, in CSS pixels. */
  gap?: number;
  tolerance?: number;
  /** Positive distances from the scroll origin, including in RTL. */
  from?: number;
  to?: number;
  samples?: number;
  frames?: number;
}
export interface Point {
  requested: number;
  actual: number;
  gap: number;
  match: boolean;
}
export interface Trace {
  version: 1;
  edge: Edge;
  gap: number;
  tolerance: number;
  from: number;
  to: number;
  initialRange: number;
  position: string;
  inset: string;
  restored: boolean;
  points: Point[];
  spans: { from: number; to: number; count: number }[];
  firstMiss: Point | null;
  chain: { tag: string; depth: number; overflow: string; travel: number }[];
  issues: string[];
  status: "held" | "missed" | "partial" | "inconclusive";
}
export function sweep(target: Element, options?: Options): Promise<Trace>;
export function assertPinned(trace: Trace): Trace;
