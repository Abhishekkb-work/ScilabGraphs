// Scilab's JSON nests arrays unpredictably and sends infinity and NaN as text. These put both right.
export const flat = (v: any): any[] => (Array.isArray(v) ? v.flat(Infinity) : v === null || v === undefined ? [] : [v]);
export const num = (v: any): number => (typeof v === 'number' ? v : v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : NaN);
export const size = (n: number) => (n < 1000 ? `${n} B` : n < 1e6 ? `${(n / 1e3).toFixed(1)} KB` : `${(n / 1e6).toFixed(1)} MB`);
