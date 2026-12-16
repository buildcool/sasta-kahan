// Small helpers for reading bits of HTML without a DOM (the background checker has none).

/** A <meta> tag's content, whichever order its attributes are in ("Levi's" keeps its apostrophe). */
export function metaContent(html: string, property: string): string | undefined {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attr = (name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
    const p = attr('property') ?? attr('name');
    if ((p?.[1] ?? p?.[2])?.toLowerCase() !== property) continue;
    const c = attr('content');
    const v = (c?.[1] ?? c?.[2])?.trim();
    if (v) return v;
  }
  return undefined;
}

/** HTML entities in text taken from a page; &amp; last so "&amp;lt;" stays "&lt;". */
export function decodeEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');
}
