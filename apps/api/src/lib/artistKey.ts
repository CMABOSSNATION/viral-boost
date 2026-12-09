/** Public artist address: a readable name plus the first 8 characters of the artist's id, e.g. "jose-kampala-3f9a1c2b". Only the last 8 characters decide who it is; the name is for people and search engines. */
export const slugify = (s: string): string => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'artist';
export const artistKey = (name: string, userId: string): string => `${slugify(name)}-${userId.replace(/-/g, '').slice(0, 8)}`;
/** The 8-character id prefix from an artist key, or null if it is not shaped like one. */
export const artistPrefix = (key: string): string | null => { const m = /-([0-9a-f]{8})$/.exec(key); return m ? m[1] : null; };
