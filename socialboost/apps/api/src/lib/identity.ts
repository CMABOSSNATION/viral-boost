/** One person, one account: identity keys used to refuse duplicate sign-ups. */

/** Lower-case email with the tricks people use to make many accounts from one inbox removed:
 *  "+tag" aliases (name+1@x.com) and, for Gmail, dots (n.a.me@gmail.com). */
export function canonicalEmail(raw: string): string {
  const [localRaw, domainRaw = ''] = raw.trim().toLowerCase().split('@');
  const domain = domainRaw === 'googlemail.com' ? 'gmail.com' : domainRaw;
  let local = localRaw.split('+')[0];
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return `${local}@${domain}`;
}

/** Digits only; Uganda numbers written 07xxxxxxxx or +2567xxxxxxxx both become 2567xxxxxxxx. */
export function phoneKey(raw: string, country = 'UG'): string | null {
  let d = raw.replace(/[^0-9]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (country === 'UG' && d.startsWith('0') && d.length === 10) d = '256' + d.slice(1);
  return d.length >= 8 && d.length <= 15 ? d : null;
}
