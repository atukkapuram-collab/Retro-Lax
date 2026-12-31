/**
 * Tiny 3×5 bitmap font drawn with fillRect, so text stays crisp at 320×180 without a font file.
 * Each glyph is 5 rows of 3 cells ('#' = on). Text is upper-cased.
 */
const GLYPHS: Record<string, string> = {
  A: '.#. #.# ### #.# #.#',
  B: '##. #.# ##. #.# ##.',
  C: '.## #.. #.. #.. .##',
  D: '##. #.# #.# #.# ##.',
  E: '### #.. ##. #.. ###',
  F: '### #.. ##. #.. #..',
  G: '.## #.. #.# #.# .##',
  H: '#.# #.# ### #.# #.#',
  I: '### .#. .#. .#. ###',
  J: '..# ..# ..# #.# .#.',
  K: '#.# #.# ##. #.# #.#',
  L: '#.. #.. #.. #.. ###',
  M: '#.# ### ### #.# #.#',
  N: '##. #.# #.# #.# #.#',
  O: '.#. #.# #.# #.# .#.',
  P: '##. #.# ##. #.. #..',
  Q: '.#. #.# #.# ##. .##',
  R: '##. #.# ##. #.# #.#',
  S: '.## #.. .#. ..# ##.',
  T: '### .#. .#. .#. .#.',
  U: '#.# #.# #.# #.# ###',
  V: '#.# #.# #.# #.# .#.',
  W: '#.# #.# ### ### #.#',
  X: '#.# #.# .#. #.# #.#',
  Y: '#.# #.# .#. .#. .#.',
  Z: '### ..# .#. #.. ###',
  '0': '### #.# #.# #.# ###',
  '1': '.#. ##. .#. .#. ###',
  '2': '##. ..# .#. #.. ###',
  '3': '##. ..# .#. ..# ##.',
  '4': '#.# #.# ### ..# ..#',
  '5': '### #.. ##. ..# ##.',
  '6': '.## #.. ### #.# ###',
  '7': '### ..# .#. .#. .#.',
  '8': '### #.# ### #.# ###',
  '9': '### #.# ### ..# ##.',
  '!': '.#. .#. .#. ... .#.',
  '.': '... ... ... ... .#.',
  ',': '... ... ... .#. #..',
  ':': '... .#. ... .#. ...',
  '-': '... ... ### ... ...',
  '+': '... .#. ### .#. ...',
  '%': '#.. ..# .#. #.. ..#',
  '/': '..# ..# .#. #.. #..',
  '?': '##. ..# .#. ... .#.',
  "'": '.#. .#. ... ... ...',
  '`': '#.. .#. ... ... ...',
  '(': '.#. #.. #.. #.. .#.',
  ')': '.#. ..# ..# ..# .#.',
  '=': '... ### ... ### ...',
  '>': '#.. .#. ..# .#. #..',
  '<': '..# .#. #.. .#. ..#',
  ' ': '... ... ... ... ...',
};

const cache = new Map<string, [number, number][]>();

function cells(ch: string): [number, number][] {
  const hit = cache.get(ch);
  if (hit) return hit;
  const src = GLYPHS[ch] ?? GLYPHS['?'];
  const out: [number, number][] = [];
  src.split(' ').forEach((row, y) => {
    for (let x = 0; x < 3; x++) if (row[x] === '#') out.push([x, y]);
  });
  cache.set(ch, out);
  return out;
}

export const GLYPH_H = 5;

export function textWidth(text: string, scale = 1): number {
  return text.length === 0 ? 0 : (text.length * 4 - 1) * scale;
}

export interface TextOptions {
  scale?: number;
  align?: 'left' | 'center' | 'right';
  shadow?: string | null;
}

export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, o: TextOptions = {}): void {
  const s = o.scale ?? 1;
  const t = text.toUpperCase();
  const w = textWidth(t, s);
  let left = Math.round(x);
  if (o.align === 'center') left = Math.round(x - w / 2);
  else if (o.align === 'right') left = Math.round(x - w);
  const top = Math.round(y);
  const pass = (dx: number, dy: number, c: string) => {
    ctx.fillStyle = c;
    for (let i = 0; i < t.length; i++) {
      const ox = left + i * 4 * s + dx;
      for (const [cx, cy] of cells(t[i])) ctx.fillRect(ox + cx * s, top + cy * s + dy, s, s);
    }
  };
  if (o.shadow !== null) pass(s, s, o.shadow ?? '#000');
  pass(0, 0, color);
}
