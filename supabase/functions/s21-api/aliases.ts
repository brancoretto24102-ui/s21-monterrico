import type {Row} from './domain.ts';

const normalize = (value: string) =>
  value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
const pieces = (value: unknown) => String(value ?? '').trim().split(/\s+/).filter(Boolean);
const particles = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san', 'santa']);

export function suggestAlias(surnames: unknown, names: unknown): string {
  return [...pieces(surnames), ...pieces(names)].join(' ');
}

export function proposeAlias(p: Row) {
  const old = String(p.alias ?? '');
  const names = pieces(p.names);
  const surnames = pieces(p.surnames);
  const result = (state: string, proposed = '') => ({state, proposed});
  if (!names.length || !surnames.length || !old.trim()) return result('review');

  // The official field can prove an order for the same surname tokens.
  // Import history alone cannot prove the order in which they are used.
  const official = pieces(p.full_name);
  const same = (a: string[], b: string[]) => normalize(a.join(' ')) === normalize(b.join(' '));
  const officialLast = official.slice(0, -names.length);
  const surnameOrders = [surnames];
  if (same(official.slice(-names.length), names) &&
      same([...officialLast].sort(), [...surnames].sort()) && !same(officialLast, surnames)) {
    surnameOrders.push(officialLast);
  }
  const nameOptions = names.flatMap((_, i) => [names.slice(0, i + 1)]).filter(x => !particles.has(normalize(x.at(-1)!)));
  const lastOptions = surnameOrders.flatMap(order => order.flatMap((_, i) =>
    order.slice(i).map((_, j) => order.slice(i, i + j + 1))))
    .filter(x => !particles.has(normalize(x.at(-1)!)) &&
      !surnameOrders.some(order => {
        const start = order.findIndex((_, i) => same(order.slice(i, i + x.length), x));
        return start > 0 && particles.has(normalize(order[start - 1]));
      }));
  const oldWords = pieces(old);
  const direct = new Set<string>();
  let standardized = false;
  for (const first of nameOptions) {
    for (const last of lastOptions) {
      if (same(oldWords, [...last, ...first])) standardized = true;
      if (same(oldWords, [...first, ...last])) {
        direct.add([...oldWords.slice(first.length), ...oldWords.slice(0, first.length)].join(' '));
      }
    }
  }
  if (standardized && direct.size === 0) return result('unchanged', old);
  if (!standardized && direct.size === 1) return result('automatic', [...direct][0]);
  return result('review');
}
