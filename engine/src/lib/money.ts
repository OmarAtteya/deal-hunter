/** All prices are integer piasters (1 EGP = 100 piasters). */

/** "EGP 12,499.00" | "12.499 جنيه" | "١٢٬٤٩٩ ج.م" -> 1249900. Returns null if no number. */
export function parsePrice(raw: string | null | undefined): number | null {
  if (!raw) return null;
  // Arabic-Indic digits -> Latin, Arabic thousands/decimal separators -> , .
  let s = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/٬/g, ',')
    .replace(/٫/g, '.');
  const m = s.match(/\d[\d.,\s]*/);
  if (!m) return null;
  s = m[0].replace(/\s/g, '');
  // Decide decimal separator: last . or , followed by exactly 1–2 digits at the end
  const dec = s.match(/[.,](\d{1,2})$/);
  let whole = s;
  let frac = '0';
  if (dec) {
    whole = s.slice(0, dec.index);
    frac = dec[1]!.padEnd(2, '0');
  }
  whole = whole.replace(/[.,]/g, '');
  if (!whole) return null;
  return Number(whole) * 100 + Number(frac);
}

const nf = new Intl.NumberFormat('en-EG', { maximumFractionDigits: 0 });
/** 1249900 -> "12,499" */
export const egp = (piasters: number) => nf.format(Math.round(piasters / 100));

export const pct = (from: number, to: number) => (from > 0 ? Math.round(((from - to) / from) * 100) : 0);
