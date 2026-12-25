// The sums and wording, kept apart from the page so they can be tested.
// An item is [kind, ticker, name, price, worth, change today]; kind is c (coin), s (company), e (fund) or m (metal).
export const id = (i) => `${i[0]}-${i[1]}`;

export function worth(n) {
  for (const [v, k] of [[1e12, 'tn'], [1e9, 'bn'], [1e6, 'm']]) if (n >= v * 0.9995) return '$' + trim(n / v) + k;
  return '$' + Math.round(n).toLocaleString('en-GB');
}
const trim = (n) => (n >= 100 ? Math.round(n).toString() : n >= 10 ? n.toFixed(1) : n.toFixed(2));

export function price(n) {
  if (n >= 1e9) return worth(n);
  if (n >= 1000) return '$' + Math.round(n).toLocaleString('en-GB');
  if (n >= 1) return '$' + n.toFixed(2);
  const places = Math.min(12, 2 - Math.floor(Math.log10(n)));
  return '$' + n.toFixed(places);
}

export function times(n) {
  if (n >= 100) return Math.round(n).toLocaleString('en-GB');
  if (n >= 10) return String(Math.round(n));
  return String(+n.toFixed(n >= 2 ? 1 : 2));
}

export const unit = (i) => (i[0] === 'c' ? `one ${i[1]}` : i[0] === 'm' ? `an ounce of ${i[2].toLowerCase()}` : `one ${i[0] === 'e' ? i[1] : i[2]} share`);

/** What one of A would cost if A were worth as much as B */
export function swap(a, b) {
  const by = b[4] / a[4];
  return { by, price: a[3] * by };
}

/** The bigger one, counted in the smaller one. Ties count as the same size. */
export function ratio(a, b) {
  const [big, small] = a[4] >= b[4] ? [a, b] : [b, a];
  const n = big[4] / small[4];
  if (n < 1.05) return `${a[2]} and ${b[2]} are about the same size.`;
  return `${big[2]} is ${times(n)} times the size of ${small[2]}.`;
}
