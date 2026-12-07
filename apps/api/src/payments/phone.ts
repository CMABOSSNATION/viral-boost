/** Accepts +256…/256…/07…; returns 07XXXXXXXX or null. Kept in its own file so every payment flow shares one rule. */
export function normalizeUgPhone(input: string): string | null {
  let d = input.replace(/[\s\-().]/g, '');
  if (d.startsWith('+256')) d = '0' + d.slice(4); else if (d.startsWith('256')) d = '0' + d.slice(3);
  return /^07\d{8}$/.test(d) ? d : null;
}

export const maskPhone = (p: string) => p.slice(0, 4) + '***' + p.slice(-3);
