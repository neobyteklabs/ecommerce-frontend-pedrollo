/**
 * robots.txt y sitemap.xml de la tienda. Los arma el servidor (no son archivos fijos) por dos razones:
 *  - solo el dominio canónico debe indexarse: la URL provisional y cualquier otro nombre responden «Disallow: /»;
 *  - el mapa sale del catálogo publicado (API de tienda), así que no se desactualiza al publicar o retirar productos.
 */
export const isCanonicalHost = (host: string | undefined, canonical: string): boolean => {
  const h = (host ?? '').toLowerCase().replace(/:\d+$/, '');
  return h === canonical || h === 'www.' + canonical;
};

export function robotsTxt(host: string | undefined, canonical: string): string {
  if (!isCanonicalHost(host, canonical)) return 'User-agent: *\nDisallow: /\n';
  // Lo personal o sin contenido propio no se rastrea; la API y los endpoints internos, tampoco.
  return ['User-agent: *', 'Disallow: /api/', 'Disallow: /__', 'Disallow: /carrito', 'Disallow: /checkout', 'Disallow: /cuenta', 'Disallow: /login',
    'Disallow: /pedido/', 'Disallow: /seguimiento/', 'Disallow: /buscar', '', `Sitemap: https://${canonical}/sitemap.xml`, ''].join('\n');
}

export interface SitemapProduct { slug: string; familySlug?: string | null; seriesSlug?: string | null }
export interface SitemapPage { content: SitemapProduct[]; totalPages: number }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SEGMENT = /^[a-z0-9][a-z0-9._-]*$/i;

/**
 * Las rutas indexables: páginas fijas, familias, series y productos publicados. `fetchPage` trae una página del listado de la tienda.
 * `existe` dice si la tienda tiene página para esa familia o serie: un producto con la familia mal capturada en el catálogo no debe
 * anunciar a los buscadores una categoría que responde 404.
 */
export async function sitemapPaths(fetchPage: (page: number) => Promise<SitemapPage>, maxPages = 50,
                                   existe: { familia?: (slug: string) => boolean; serie?: (slug: string) => boolean } = {},
                                   articulos: string[] = []): Promise<string[]> {
  const fijas = ['/', '/catalogo', '/contacto', '/terminos', '/privacidad'];
  const familias = new Set<string>(), series = new Set<string>(), productos = new Set<string>();
  for (let page = 0, total = 1; page < total && page < maxPages; page++) {
    const r = await fetchPage(page);
    total = r.totalPages;
    for (const p of r.content) {
      if (SEGMENT.test(p.slug)) productos.add(p.slug);
      if (p.familySlug && SEGMENT.test(p.familySlug) && (existe.familia?.(p.familySlug) ?? true)) familias.add(p.familySlug);
      if (p.seriesSlug && SEGMENT.test(p.seriesSlug) && (existe.serie?.(p.seriesSlug) ?? true)) series.add(p.seriesSlug);
    }
  }
  return [...fijas, ...[...familias].sort().map(f => '/categoria/' + f), ...[...series].sort().map(s => '/serie/' + s), ...[...productos].sort().map(p => '/producto/' + p),
    // El blog solo se anuncia cuando tiene algo publicado: una lista vacía no es contenido.
    ...(articulos.length ? ['/blog', ...articulos.filter(s => SEGMENT.test(s)).sort().map(s => '/blog/' + s)] : [])];
}

export function sitemapXml(origin: string, paths: string[]): string {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + paths.map(p => `  <url><loc>${esc(origin + p)}</loc></url>`).join('\n') + '\n</urlset>\n';
}

/**
 * A dónde mandar a quien entra por `www.<canónico>`: la misma ruta en el dominio sin `www`. `null` si no toca redirigir
 * (ya está en el canónico, o es otro nombre —la URL provisional, localhost— que no se toca). Un solo nombre evita que la
 * tienda exista dos veces para los buscadores y para quien comparte un enlace.
 */
export function wwwRedirect(host: string | undefined, canonical: string, url: string): string | null {
  const h = (host ?? '').toLowerCase().replace(/:\d+$/, '');
  if (h !== 'www.' + canonical.toLowerCase()) { return null; }
  // `url` es la ruta con su consulta. Solo se acepta una ruta local: `//otro.sitio` no puede colarse como destino.
  return 'https://' + canonical.toLowerCase() + (url.startsWith('/') && !url.startsWith('//') ? url : '/');
}
