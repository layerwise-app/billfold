import type { FontKey, PaperId } from '~/billfold.config';

/**
 * A laid-out invoice: pages of positioned drawing operations in PDF points,
 * with y measured from the top of the page. The preview renders them as SVG,
 * print uses the same SVG, and the PDF worker draws the same operations.
 */
export type Op =
  | {
      t: 'text';
      x: number;
      /** Baseline. */
      y: number;
      text: string;
      font: FontKey;
      size: number;
      color: string;
      /** Extra space after each character, in points. */
      ls?: number;
      field?: string;
    }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; w: number }
  | {
      t: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      fill?: string;
      stroke?: string;
      sw?: number;
      field?: string;
    }
  | { t: 'image'; x: number; y: number; w: number; h: number; href: string; field?: string };

export interface FieldBox {
  field: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SheetPage {
  width: number;
  height: number;
  ops: Op[];
  fields: FieldBox[];
}

export interface Sheet {
  paper: PaperId;
  pages: SheetPage[];
  /** For PDF metadata. */
  meta: { title: string; author: string; subject: string; lang: string; keywords: string[] };
}
