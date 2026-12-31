// Card back options. The matching artwork is in style.css, keyed by these ids.
export const PATTERNS = ['flowers', 'beach', 'lattice', 'stripes', 'dots', 'diamonds', 'waves', 'plain'];
export const COLORS = ['blue', 'red', 'purple', 'pink', 'orange', 'black'];

export const DEFAULT_BACK = { pattern: 'lattice', color: 'blue' };

/** `back` with any missing or unknown part replaced by its default. */
export const cleanBack = (back) => ({
  pattern: PATTERNS.includes(back?.pattern) ? back.pattern : DEFAULT_BACK.pattern,
  color: COLORS.includes(back?.color) ? back.color : DEFAULT_BACK.color,
});
