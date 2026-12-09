/**
 * El texto de los artículos del blog. Se escribe en el portal con una forma sencilla de Markdown y aquí se convierte en una
 * ESTRUCTURA (no en HTML): la plantilla pinta cada pieza como texto, así que nada de lo que escriba quien redacta puede volverse
 * código en la página. Lo que se admite: títulos (## y ###), párrafos, listas (- y 1.), citas (>), **negritas**, *cursivas* y
 * [enlaces](destino). Los enlaces solo pueden ir a la propia tienda (/producto/…) o a un sitio https.
 * Imágenes: hasta MAX_IMAGES por artículo, en su propio renglón, y solo las que la tienda ya sirve (/media/…): `![texto](/media/…)`
 * o, para que el clic lleve a un producto, `[![texto](/media/…)](/producto/…)`. No se sube nada: el blog reutiliza las fotos del catálogo.
 */
export type Inline = { t: 'text' | 'strong' | 'em'; text: string } | { t: 'link'; text: string; href: string; externo: boolean };
export type Block =
  | { t: 'h2' | 'h3' | 'p' | 'quote'; inline: Inline[] }
  | { t: 'ul' | 'ol'; items: Inline[][] }
  | { t: 'img'; src: string; alt: string; href: string | null };

export const MAX_IMAGES = 2;
const IMG = /^(?:!\[([^\]]*)\]\(([^)\s]+)\)|\[!\[([^\]]*)\]\(([^)\s]+)\)\]\(([^)\s]+)\))$/;
/** Una imagen propia de la tienda, o null. */
export const safeImage = (raw: string): string | null => /^\/media\/[A-Za-z0-9._~\/%-]+\.(?:jpe?g|png|webp|avif)$/i.test(raw.trim()) && !raw.includes('..') ? raw.trim() : null;

const INLINE = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

/** Un destino admitido, o null: ruta de la tienda que empieza con una sola diagonal, o dirección https completa. */
export function safeHref(raw: string): { href: string; externo: boolean } | null {
  const h = raw.trim();
  if (/^\/(?!\/)[^\s<>"'\\]*$/.test(h)) { return { href: h, externo: false }; }
  if (/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?:[/?#][^\s<>"'\\]*)?$/i.test(h)) { return { href: h, externo: true }; }
  return null;
}

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of src.matchAll(INLINE)) {
    if (m.index > last) { out.push({ t: 'text', text: src.slice(last, m.index) }); }
    if (m[1] != null) { out.push({ t: 'strong', text: m[1] }); }
    else if (m[2] != null) { out.push({ t: 'em', text: m[2] }); }
    else { const d = safeHref(m[4]); out.push(d ? { t: 'link', text: m[3], ...d } : { t: 'text', text: m[3] }); }
    last = m.index + m[0].length;
  }
  if (last < src.length) { out.push({ t: 'text', text: src.slice(last) }); }
  return out;
}

export function parseMarkdown(src: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { t: 'ul' | 'ol'; items: Inline[][] } | null = null;
  let images = 0;
  const flush = () => {
    if (para.length) { blocks.push({ t: 'p', inline: parseInline(para.join(' ')) }); para = []; }
    if (list) { blocks.push(list); list = null; }
  };
  for (const raw of (src ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    let m: RegExpMatchArray | null;
    if (!line) { flush(); }
    else if ((m = line.match(IMG))) {
      flush();
      const src = safeImage(m[2] ?? m[4]); const dest = m[5] ? safeHref(m[5]) : null;
      // La que no es de la tienda, o la que pasa del tope, no se pinta: ni imagen rota ni el renglón crudo.
      if (src && images < MAX_IMAGES) { images++; blocks.push({ t: 'img', src, alt: (m[1] ?? m[3]).trim(), href: dest && !dest.externo ? dest.href : null }); }
    }
    else if ((m = line.match(/^(#{1,3})\s+(.+)$/))) { flush(); blocks.push({ t: m[1].length >= 3 ? 'h3' : 'h2', inline: parseInline(m[2]) }); }
    else if ((m = line.match(/^>\s?(.+)$/))) { flush(); blocks.push({ t: 'quote', inline: parseInline(m[1]) }); }
    else if ((m = line.match(/^(?:[-*]|(\d+)[.)])\s+(.+)$/))) {
      const t = m[1] ? 'ol' : 'ul';
      if (para.length || (list && list.t !== t)) { flush(); }
      list ??= { t, items: [] };
      list.items.push(parseInline(m[2]));
    }
    else { if (list) { flush(); } para.push(line); }
  }
  flush();
  return blocks;
}

/** El texto llano de un artículo (para la descripción y los datos estructurados). */
export const plainText = (blocks: Block[]): string => blocks.map(b => b.t === 'img' ? '' : 'items' in b ? b.items.map(i => i.map(x => x.text).join('')).join('. ') : b.inline.map(x => x.text).join('')).join(' ');
/** Minutos de lectura a 200 palabras por minuto; nunca menos de uno. */
export const readingMinutes = (text: string): number => Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / 200));

/**
 * Un artículo puede escribirse también en HTML: lo es cuando el texto EMPIEZA con una etiqueta. La tienda no lo pinta tal cual:
 * pasa por el saneador de Angular ([innerHTML]), que conserva estructura, clases, enlaces e imágenes y quita lo que ejecuta código
 * (script, iframe, formularios, atributos on…, estilos en línea, direcciones javascript:).
 */
export const isHtmlBody = (src: string | null | undefined): boolean => /^\s*<[a-zA-Z]/.test(src ?? '');
/** Texto llano de un cuerpo en HTML (lectura, descripción): sin etiquetas ni el contenido de script/style. */
export const htmlText = (src: string): string => src.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
/** La primera imagen propia de la tienda en un cuerpo HTML, o null. */
export const htmlFirstImage = (src: string): string | null => { for (const m of src.matchAll(/<img\b[^>]*?\ssrc\s*=\s*["']([^"']+)["']/gi)) { const i = safeImage(m[1]); if (i) { return i; } } return null; };

/** Una portada que manda el back-office: imagen propia de la tienda (/media/…) o, con CDN, su dirección https. Cualquier otra cosa, null. */
export const coverImage = (raw: string | null | undefined): string | null => {
  const v = (raw ?? '').trim();
  return safeImage(v) ?? (/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/[A-Za-z0-9._~\/%-]+\.(?:jpe?g|png|webp|avif)$/i.test(v) && !v.includes('..') ? v : null);
};
