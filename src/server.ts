import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';
import { isMediaKeyPath, mediaHandler } from './media-proxy';
import { legacyAnswer } from './legacy-redirects';
import { LookupGuard } from './lookup-guard';
import { feedItems, feedXml, FeedPage } from './merchant-feed';
import { imageFor } from './app/core/images';
import { SERIES, familyBySlug } from './app/core/catalog';
import { FOTO_TECNICA_PATH, fotoTecnicaHandler } from './app/core/api/foto-tecnica';
import { robotsTxt, sitemapPaths, sitemapXml, SitemapPage, wwwRedirect } from './sitemap';
import { buyerOf, clearedCookie, looksLikeSession, readSessionCookie, sessionCookie } from './account-proxy';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

/**
 * La llave de tienda vive SOLO en este proceso (bala 1b del backend). El navegador llama a su
 * propio origen (/api/tienda/...) y aquí se reenvía al back-office con X-Store-Key. Sin las dos
 * variables el servidor no arranca: un proxy sin llave respondería 404 a todo con el log limpio.
 */
const BACKOFFICE_URL = (process.env['BACKOFFICE_URL'] ?? '').replace(/\/$/, '');
const STORE_KEY = process.env['STORE_KEY'] ?? '';
/** Null si la configuración está completa. No se lanza al cargar el módulo: el prerender de `ng build` importa este
 *  archivo para extraer rutas y no necesita el back-office. Se lanza solo al arrancar como proceso (abajo). */
const CONFIG_ERROR = !BACKOFFICE_URL || !STORE_KEY ? 'Faltan BACKOFFICE_URL y/o STORE_KEY (ver README «Arranque»).' : null;
if (CONFIG_ERROR) {
  console.error([
    '',
    '================================================================================',
    ' Tienda sin configurar: faltan BACKOFFICE_URL y/o STORE_KEY en el entorno del servidor.',
    ' La API de tienda responderá 503 hasta que existan.',
    '',
    '   export BACKOFFICE_URL=http://localhost:8082',
    '   export STORE_KEY=<APP_STORE_KEY_PEDROLLO del back-office>',
    '',
    ' Nunca en un archivo versionado ni en el bundle del navegador. Ver README «Arranque».',
    '================================================================================',
    '',
  ].join('\n'));
}

/**
 * robots.txt y sitemap.xml (ver sitemap.ts). `CANONICAL_HOST` es el único dominio que se deja indexar; cualquier otro nombre por el
 * que se sirva la tienda (la URL provisional, la IP, el del balanceador) responde «Disallow: /». El mapa se guarda una hora en memoria.
 */
const CANONICAL_HOST = (process.env['CANONICAL_HOST'] ?? 'pedrollobombas.com').toLowerCase();
// `www` no es otra tienda: redirige (permanente) a la misma ruta sin `www`. Va antes de todo lo demás. 308 para lo que no es
// lectura, para que un POST no se convierta en GET por el camino.
app.use((req, res, next) => {
  const to = wwwRedirect(req.headers.host, CANONICAL_HOST, req.originalUrl);
  if (!to) { next(); return; }
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.redirect(req.method === 'GET' || req.method === 'HEAD' ? 301 : 308, to);
});
// Direcciones del WordPress anterior (ver legacy-redirects.ts): los PDF de listas de precios → su categoría (301); lo demás, 410.
app.use((req, res, next) => {
  const legacy = legacyAnswer(req.path);
  if (!legacy) { next(); return; }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  if ('redirect' in legacy) { res.redirect(301, legacy.redirect); return; }
  res.status(410).end();
});
app.get('/robots.txt', (req, res) => { res.type('text/plain').setHeader('Cache-Control', 'public, max-age=3600'); res.send(robotsTxt(req.headers.host, CANONICAL_HOST)); });
/** Una página del listado publicado (100 productos): de aquí salen el sitemap y el catálogo de Merchant Center. */
const listingPage = async (n: number): Promise<SitemapPage & FeedPage> => {
  const up = await fetch(`${BACKOFFICE_URL}/api/tienda/v1/productos?size=100&page=${n}`, { headers: { 'X-Store-Key': STORE_KEY, Accept: 'application/json' } });
  if (!up.ok) throw new Error('listado ' + up.status);
  return await up.json() as SitemapPage & FeedPage;
};
/** Los artículos publicados del blog, para el sitemap. Si el back-office no responde, el mapa sale sin blog en vez de fallar. */
const articleSlugs = async (): Promise<string[]> => {
  try {
    const up = await fetch(`${BACKOFFICE_URL}/api/tienda/v1/articulos`, { headers: { 'X-Store-Key': STORE_KEY, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    const body = up.ok ? await up.json() as { slug?: unknown }[] : [];
    return Array.isArray(body) ? body.map(a => a.slug).filter((s): s is string => typeof s === 'string') : [];
  } catch { return []; }
};
/** Catálogo para Google Merchant Center (ver merchant-feed.ts): lo comprable hoy, con precio y foto. Una hora en memoria, como el sitemap. */
let feedCache: { at: number; xml: string } | null = null;
app.get('/feed/google.xml', async (_req, res) => {
  try {
    if (!feedCache || Date.now() - feedCache.at > 3_600_000) {
      const origin = 'https://' + CANONICAL_HOST;
      feedCache = { at: Date.now(), xml: feedXml(origin, await feedItems(origin, listingPage, slug => imageFor('catalog-' + slug))) };
    }
    res.type('application/xml').setHeader('Cache-Control', 'public, max-age=3600'); res.send(feedCache.xml);
  } catch { res.status(503).setHeader('Cache-Control', 'no-store').setHeader('Retry-After', '300'); res.end(); }
});
let sitemapCache: { at: number; xml: string } | null = null;
app.get('/sitemap.xml', async (_req, res) => {
  try {
    if (!sitemapCache || Date.now() - sitemapCache.at > 3_600_000) {
      const page = listingPage;
      sitemapCache = { at: Date.now(), xml: sitemapXml('https://' + CANONICAL_HOST, await sitemapPaths(page, 50, { familia: f => !!familyBySlug(f), serie: x => !!SERIES[x] }, await articleSlugs())) };
    }
    res.type('application/xml').setHeader('Cache-Control', 'public, max-age=3600'); res.send(sitemapCache.xml);
  } catch { res.status(503).setHeader('Cache-Control', 'no-store').setHeader('Retry-After', '300'); res.end(); }
});

/** Bala 11, C0: las imágenes de tienda y los banners que sube el portal (ver media-proxy.ts). Solo GET; cualquier otro método, 405. */
const media = mediaHandler(BACKOFFICE_URL);
app.all('/media/{*splat}', (req, res, next) => {
  // Solo las keys del back-office pasan por el proxy. Lo demás de /media son los archivos propios de la tienda (public/media: fotos de
  // catálogo, heroes de serie, fichas PDF) y los sirve express.static más abajo; sin este `next()` todos daban 404 fuera de `ng serve`.
  if (!isMediaKeyPath(req.path)) return next();
  const out = {
    status: (c: number) => { res.status(c); return out; },
    setHeader: (n: string, v: string) => res.setHeader(n, v),
    send: (b?: Uint8Array | string) => res.send(typeof b === 'string' || b === undefined ? b : Buffer.from(b)),
  };
  return media(req, out);
});

/**
 * Bala 9 · cuenta del comprador (ver account-proxy.ts). Van ANTES del proxy genérico: son las únicas rutas que tocan la cookie
 * de sesión. El navegador recibe quién es; la sesión firmada no sale de este servidor.
 */
const secureOf = (req: express.Request) => req.secure || req.headers['x-forwarded-proto']?.toString().split(',')[0]?.trim() === 'https';
const backoffice = (path: string, init: RequestInit & { session?: string | null } = {}) => {
  const headers: Record<string, string> = { 'X-Store-Key': STORE_KEY, Accept: 'application/json', ...(init.headers as Record<string, string> ?? {}) };
  if (init.session) headers['X-Buyer-Session'] = init.session;
  return fetch(`${BACKOFFICE_URL}/api/tienda/v1/cuenta${path}`, { ...init, headers, signal: AbortSignal.timeout(8000) });
};
const noStore = (res: express.Response) => res.setHeader('Cache-Control', 'no-store');
const sinSesion = (res: express.Response, req: express.Request) => { res.setHeader('Set-Cookie', clearedCookie(secureOf(req))); res.status(401).json({ code: 'UNAUTHORIZED', message: 'Entra con tu cuenta.', timestamp: new Date().toISOString() }); };
const cuentaCaida = (res: express.Response) => res.status(503).json({ code: 'CATALOG_UNAVAILABLE', message: 'La tienda no pudo consultar el back-office.', timestamp: new Date().toISOString() });

app.post('/__cuenta/entrar', express.json({ limit: '16kb' }), async (req, res) => {
  noStore(res);
  if (req.header('X-Tienda') !== '1') { res.status(403).json({ code: 'FORBIDDEN', message: 'Petición no permitida.', timestamp: new Date().toISOString() }); return; }
  if (CONFIG_ERROR) { res.status(503).json({ code: 'STORE_NOT_CONFIGURED', message: CONFIG_ERROR, timestamp: new Date().toISOString() }); return; }
  if (limited(req, 'entrar', 12)) { res.status(429).json({ code: 'TOO_MANY_REQUESTS', message: 'Demasiados intentos. Espera un minuto.', timestamp: new Date().toISOString() }); return; }
  const credential = typeof req.body?.credential === 'string' ? req.body.credential : '';
  try {
    const up = await backoffice('/sesion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential }) });
    const body = await up.json().catch(() => null) as { sesion?: string } | null;
    const comprador = up.ok ? buyerOf(body) : null;
    if (!comprador || !looksLikeSession(body?.sesion)) { res.status(up.status === 404 ? 404 : 401).json({ code: 'UNAUTHORIZED', message: 'No pudimos verificar tu cuenta de Google. Inténtalo de nuevo.', timestamp: new Date().toISOString() }); return; }
    res.setHeader('Set-Cookie', sessionCookie(body!.sesion!, secureOf(req)));
    res.json({ comprador });
  } catch { cuentaCaida(res); }
});
app.get('/__cuenta/yo', async (req, res) => {
  noStore(res);
  const session = readSessionCookie(req.headers.cookie);
  // Sin cookie no es un error: es un visitante. 200 con `comprador: null`, para no llenar la consola de 401 en cada visita.
  if (!session || CONFIG_ERROR) { res.json({ comprador: null }); return; }
  try {
    const up = await backoffice('', { session });
    const body = await up.json().catch(() => null) as { sesion?: string } | null;
    const comprador = up.ok ? buyerOf(body) : null;
    if (!comprador) { if (up.status >= 500) { cuentaCaida(res); } else { sinSesion(res, req); } return; }
    if (looksLikeSession(body?.sesion)) res.setHeader('Set-Cookie', sessionCookie(body!.sesion!, secureOf(req)));
    res.json({ comprador });
  } catch { cuentaCaida(res); }
});
app.get('/__cuenta/pedidos', async (req, res) => {
  noStore(res);
  const session = readSessionCookie(req.headers.cookie);
  if (!session || CONFIG_ERROR) { res.status(401).json({ code: 'UNAUTHORIZED', message: 'Entra con tu cuenta.', timestamp: new Date().toISOString() }); return; }
  try {
    const up = await backoffice('/pedidos', { session });
    if (up.status === 401 || up.status === 404) { sinSesion(res, req); return; }
    if (!up.ok) { cuentaCaida(res); return; }
    res.json(await up.json());
  } catch { cuentaCaida(res); }
});
app.post('/__cuenta/salir', (req, res) => {
  noStore(res);
  if (req.header('X-Tienda') !== '1') { res.status(403).json({ code: 'FORBIDDEN', message: 'Petición no permitida.', timestamp: new Date().toISOString() }); return; }
  res.setHeader('Set-Cookie', clearedCookie(secureOf(req))); res.status(204).end();
});
/**
 * Presencia (sección «Actividad» del portal): el navegador avisa «sigo aquí» y este servidor lo pasa al back-office con la llave
 * de tienda. Si el visitante tiene cuenta lo decide ESTE servidor por la cookie de sesión, no el navegador. Siempre 204: la
 * presencia nunca le falla a la página. El límite por IP es amplio a propósito: una oficina entera sale por la misma IP.
 */
/**
 * De dónde late el visitante, APROXIMADO (mapa de «Actividad»). Lo dice el borde (CloudFront) por la dirección de red: es una
 * ciudad, no un domicilio, y el navegador no opina. Sin esas cabeceras —en local, o si el borde no las reenvía— no hay lugar y el
 * latido cuenta igual. El back-office redondea las coordenadas y no guarda nada.
 */
function viewerPlace(req: express.Request): { lat?: number; lon?: number; pais?: string; ciudad?: string } {
  const h = (n: string) => { const x = req.header(n); if (!x) { return undefined; } try { return decodeURIComponent(x).slice(0, 60); } catch { return x.slice(0, 60); } };
  const lat = Number(req.header('cloudfront-viewer-latitude')), lon = Number(req.header('cloudfront-viewer-longitude'));
  if (!req.header('cloudfront-viewer-latitude') || !Number.isFinite(lat) || !Number.isFinite(lon)) { return {}; }
  return { lat, lon, pais: h('cloudfront-viewer-country-name') ?? h('cloudfront-viewer-country'), ciudad: h('cloudfront-viewer-city') };
}
app.post('/__latido', express.json({ limit: '1kb' }), (req, res) => {
  noStore(res);
  res.status(204).end();
  const v = typeof req.body?.v === 'string' ? req.body.v : '';
  if (CONFIG_ERROR || req.header('X-Tienda') !== '1' || !/^[a-f0-9]{32}$/.test(v) || limited(req, 'latido', 600)) { return; }
  fetch(`${BACKOFFICE_URL}/api/tienda/v1/presencia`, {
    method: 'POST', headers: { 'X-Store-Key': STORE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitante: v, conCuenta: !!readSessionCookie(req.headers.cookie), ...viewerPlace(req) }), signal: AbortSignal.timeout(4000),
  }).catch(() => undefined);
});
/** Un paso del recorrido de la visita (ver core/journey.ts). Igual que el latido: siempre 204 y nunca le falla a la tienda. */
const RUTA_RE = /^\/[a-z0-9._\/…-]{0,120}$/;
app.post('/__paso', express.json({ limit: '1kb' }), (req, res) => {
  noStore(res);
  res.status(204).end();
  const b = req.body ?? {};
  const previa = b.previa == null ? null : b.previa;
  if (CONFIG_ERROR || req.header('X-Tienda') !== '1' || typeof b.s !== 'string' || !/^[a-f0-9]{32}$/.test(b.s) || typeof b.ruta !== 'string' || !RUTA_RE.test(b.ruta)
    || (previa !== null && (typeof previa !== 'string' || !RUTA_RE.test(previa))) || limited(req, 'paso', 120)) { return; }
  // De dónde es la visita, aproximado y como texto (ciudad, país): lo mismo que usa «Actividad», sin coordenadas.
  const p = viewerPlace(req); const lugar = [p.ciudad, p.pais].filter(Boolean).join(', ') || null;
  const origen = typeof b.origen === 'string' ? b.origen.toLowerCase().replace(/[^a-z0-9._ \/-]/g, '').slice(0, 90) : '';
  fetch(`${BACKOFFICE_URL}/api/tienda/v1/recorrido`, {
    method: 'POST', headers: { 'X-Store-Key': STORE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sesion: b.s, ruta: b.ruta, previa, origen: origen || 'directo', lugar }), signal: AbortSignal.timeout(4000),
  }).catch(() => undefined);
});
/** El identificador de cliente de Google de la tienda (público). Se pregunta al back-office y se recuerda 5 minutos; null = la tienda no tiene cuentas. */
let googleClientId: { value: string | null; at: number } | null = null;
async function googleClientIdNow(): Promise<string | null> {
  if (CONFIG_ERROR) { return null; }
  if (googleClientId && Date.now() - googleClientId.at < 5 * 60_000) { return googleClientId.value; }
  try {
    const up = await backoffice('/config');
    const body = up.ok ? await up.json().catch(() => null) as { googleClientId?: string } | null : null;
    if (up.ok || up.status === 404) { googleClientId = { value: typeof body?.googleClientId === 'string' ? body.googleClientId : null, at: Date.now() }; return googleClientId.value; }
  } catch { /* se reintenta en la siguiente petición */ }
  return googleClientId?.value ?? null;
}

/** La foto técnica del catálogo (respaldo de la tarjeta, ver foto-tecnica.ts): binaria y cacheable, así que no pasa por el proxy de JSON de abajo. */
const fotoTecnica = fotoTecnicaHandler(BACKOFFICE_URL, STORE_KEY);
app.get(FOTO_TECNICA_PATH + '{*key}', (req, res) => {
  const out = { status: (c: number) => { res.status(c); return out; }, setHeader: (n: string, v: string) => res.setHeader(n, v), send: (b?: Uint8Array | string) => res.send(typeof b === 'string' || b === undefined ? b : Buffer.from(b)) };
  return fotoTecnica(req.path, out);
});
/** Proxy GET hacia la API de tienda (ficha, listados, pedido y seguimiento por folio + contacto, PDF). Devuelve estado, Content-Type y cuerpo tal cual. */
const FILE_BY_TOKEN_RE = /^\/api\/tienda\/v1\/(facturas\/constancia|pagos\/comprobante)\/[0-9a-f]{64}$/;
app.get('/api/tienda/{*splat}', async (req, res) => {
  if (CONFIG_ERROR) {
    res.status(503).json({ code: 'STORE_NOT_CONFIGURED', message: CONFIG_ERROR, timestamp: new Date().toISOString() });
    return;
  }
  const lookup = LOOKUP_RE.test(req.path);
  if (lookup && guard.blocked(clientIp(req))) { res.status(429).json({ code: 'TOO_MANY_REQUESTS', message: 'Demasiados intentos fallidos. Espera 15 minutos o escríbenos por WhatsApp.', timestamp: new Date().toISOString() }); return; }
  if (lookup && limited(req, 'seguimiento')) {
    res.status(429).json({ code: 'TOO_MANY_REQUESTS', message: 'Demasiados intentos. Espera un minuto.', timestamp: new Date().toISOString() });
    return;
  }
  try {
    const upstream = await fetch(`${BACKOFFICE_URL}${req.originalUrl}`, {
      // Los archivos que se abren con el token de un correo (constancia fiscal, comprobante de transferencia) no terminan en .pdf y pueden ser
      // PDF o imagen: con `Accept: application/json` el back-office respondería 406.
      headers: { 'X-Store-Key': STORE_KEY, Accept: req.path.endsWith('.pdf') ? 'application/pdf' : FILE_BY_TOKEN_RE.test(req.path) ? '*/*' : 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (lookup && upstream.status === 404) { guard.miss(clientIp(req)); }
    res.status(upstream.status);
    const type = upstream.headers.get('content-type');
    if (type) res.setHeader('Content-Type', type);
    const disp = upstream.headers.get('content-disposition');
    if (disp) res.setHeader('Content-Disposition', disp);
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(await upstream.arrayBuffer()));
  } catch {
    res.status(503).json({ code: 'CATALOG_UNAVAILABLE', message: 'La tienda no pudo consultar el back-office.', timestamp: new Date().toISOString() });
  }
});
/** Las escrituras de la tienda (balas 4 y 5) de la tienda (bala 4): envío por CP y cotización. Se reenvía el cuerpo tal cual (bytes) y la
 *  cabecera Idempotency-Key; cualquier otro POST sigue siendo 405. */
const WRITABLE = new Set(['/api/tienda/v1/carrito/envio', '/api/tienda/v1/cotizaciones', '/api/tienda/v1/carrito/cupon', '/api/tienda/v1/pedidos']);
/** Bala 5: confirmar el pago de un pedido (idempotente). Limpieza pre-bala 6: aceptar la cotización desde la tienda (idempotente; la segunda
 *  llave va en `?contacto=`, que viaja en `originalUrl`). */
const WRITABLE_RE = [/^\/api\/tienda\/v1\/pedidos\/[A-Za-z0-9-]{1,64}\/confirmar$/,
  // Bala 13: cobrar el pedido con la tarjeta tokenizada por el formulario de Mercado Pago (el cuerpo trae el token, nunca la tarjeta).
  /^\/api\/tienda\/v1\/pedidos\/[A-Za-z0-9-]{1,64}\/pagar$/, /^\/api\/tienda\/v1\/seguimiento\/[A-Za-z0-9-]{1,64}\/aceptar$/,
  // Bala 7: la solicitud de factura también escribe (y comparte el límite de «seguimiento»).
  /^\/api\/tienda\/v1\/seguimiento\/[A-Za-z0-9-]{1,64}\/factura$/,
  // Pago por transferencia: elegirla sobre un pedido pendiente y subir el comprobante (la segunda llave va en `?contacto=`).
  /^\/api\/tienda\/v1\/pedidos\/[A-Za-z0-9-]{1,64}\/transferencia$/, /^\/api\/tienda\/v1\/pedidos\/[A-Za-z0-9-]{1,64}\/transferencia\/comprobante$/];
const isWritable = (path: string) => WRITABLE.has(path) || WRITABLE_RE.some(re => re.test(path));

/** Límite por IP, en memoria (bala 5): crear pedidos y consultar seguimiento no deben servir para enumerar folios ni
 *  para martillar al back-office. 30 peticiones por minuto por IP y ruta; detrás de CloudFront llega X-Forwarded-For. */
const RATE: Record<string, { n: number; until: number }> = {};
function clientIp(req: express.Request): string { return (req.headers['x-forwarded-for']?.toString().split(',')[0] ?? req.ip ?? 'ip').trim(); }
/** Lo que se abre con folio (+ contacto): ahí un 404 es un intento fallido de ver un pedido o una cotización. */
const LOOKUP_RE = /^\/api\/tienda\/v1\/(seguimiento|pedidos)\/[^/]+/;
const guard = new LookupGuard();
setInterval(() => guard.sweep(), 60_000).unref();
function limited(req: express.Request, bucket: string, max = 30): boolean {
  const ip = clientIp(req);
  const k = `${bucket}:${ip}`; const now = Date.now(); const e = RATE[k];
  if (!e || e.until < now) { RATE[k] = { n: 1, until: now + 60_000 }; return false; }
  e.n++; return e.n > max;
}
setInterval(() => { const now = Date.now(); for (const k of Object.keys(RATE)) if (RATE[k].until < now) delete RATE[k]; }, 60_000).unref();

/** Config pública del navegador (bala 5): la llave publicable de Stripe NO es secreta; vacía = la tienda cobra en modo simulado. */
const STRIPE_PUBLISHABLE_KEY = process.env['STRIPE_PUBLISHABLE_KEY'] ?? '';
/** Bala 13: la clave pública de Mercado Pago (`MP_PUBLIC_KEY`) tampoco es secreta; la usa el formulario de tarjeta en el navegador. */
const MP_PUBLIC_KEY = process.env['MP_PUBLIC_KEY'] ?? '';
/** Medición (F14): identificadores públicos de Google Analytics 4 y Google Ads. Vacíos = la tienda no carga nada de Google. */
const GA4_ID = process.env['GA4_ID'] ?? '', GOOGLE_ADS_ID = process.env['GOOGLE_ADS_ID'] ?? '', GOOGLE_ADS_COMPRA = process.env['GOOGLE_ADS_COMPRA'] ?? '';
app.get('/__config', async (_req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json({ stripePublishableKey: STRIPE_PUBLISHABLE_KEY, mpPublicKey: MP_PUBLIC_KEY, googleClientId: await googleClientIdNow(), ga4Id: GA4_ID, adsId: GOOGLE_ADS_ID, adsCompraLabel: GOOGLE_ADS_COMPRA }); });
/** Las dos escrituras que pueden traer un archivo en base64: la solicitud de factura (constancia de situación fiscal, PDF de hasta 4 MB ≈ 5.4 MB)
 *  y el comprobante de una transferencia (PDF o imagen de hasta 8 MB ≈ 10.7 MB). */
const INVOICE_RE = /^\/api\/tienda\/v1\/seguimiento\/[^/]+\/factura$/;
const PROOF_RE = /^\/api\/tienda\/v1\/pedidos\/[^/]+\/transferencia\/comprobante$/;
const rawSmall = express.raw({ type: 'application/json', limit: '64kb' });
const rawInvoice = express.raw({ type: 'application/json', limit: '6mb' });
const rawProof = express.raw({ type: 'application/json', limit: '12mb' });
/** Un cuerpo más grande que el tope responde 413 en JSON (el formulario lo traduce); sin esto caía al manejador de errores con una página HTML. */
const tooLarge: express.ErrorRequestHandler = (err, _req, res, next) => {
  if ((err as { type?: string }).type !== 'entity.too.large') { next(err); return; }
  res.status(413).json({ code: 'PAYLOAD_TOO_LARGE', message: 'El archivo es demasiado grande.', timestamp: new Date().toISOString() });
};
const rawBody: express.RequestHandler = (req, res, next) => (PROOF_RE.test(req.path) ? rawProof : INVOICE_RE.test(req.path) ? rawInvoice : rawSmall)(req, res, next);
app.post('/api/tienda/{*splat}', rawBody, tooLarge, async (req: express.Request, res: express.Response) => {
  if (!isWritable(req.path)) {
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', message: 'La API de tienda es de solo lectura.', timestamp: new Date().toISOString() });
    return;
  }
  if (CONFIG_ERROR) {
    res.status(503).json({ code: 'STORE_NOT_CONFIGURED', message: CONFIG_ERROR, timestamp: new Date().toISOString() });
    return;
  }
  const lookup = LOOKUP_RE.test(req.path);
  if (lookup && guard.blocked(clientIp(req))) { res.status(429).json({ code: 'TOO_MANY_REQUESTS', message: 'Demasiados intentos fallidos. Espera 15 minutos o escríbenos por WhatsApp.', timestamp: new Date().toISOString() }); return; }
  if ((req.path === '/api/tienda/v1/pedidos' && limited(req, 'pedidos')) || (req.path.endsWith('/pagar') && limited(req, 'pagar', 12)) || (req.path.startsWith('/api/tienda/v1/seguimiento/') && limited(req, 'seguimiento')) || (/\/transferencia(\/comprobante)?$/.test(req.path) && limited(req, 'transferencia', 20))) {
    res.status(429).json({ code: 'TOO_MANY_REQUESTS', message: 'Demasiados intentos. Espera un minuto.', timestamp: new Date().toISOString() });
    return;
  }
  try {
    const headers: Record<string, string> = { 'X-Store-Key': STORE_KEY, Accept: 'application/json', 'Content-Type': 'application/json' };
    const idem = req.header('Idempotency-Key'); if (idem) headers['Idempotency-Key'] = idem;
    const upstream = await fetch(`${BACKOFFICE_URL}${req.originalUrl}`, { method: 'POST', headers, body: new Uint8Array(req.body as Buffer), signal: AbortSignal.timeout(INVOICE_RE.test(req.path) || PROOF_RE.test(req.path) ? 30000 : 8000) });
    if (lookup && upstream.status === 404) { guard.miss(clientIp(req)); }
    res.status(upstream.status);
    const type = upstream.headers.get('content-type');
    if (type) res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(await upstream.arrayBuffer()));
  } catch {
    res.status(503).json({ code: 'CATALOG_UNAVAILABLE', message: 'La tienda no pudo consultar el back-office.', timestamp: new Date().toISOString() });
  }
});
app.all('/api/tienda/{*splat}', (_req, res) => {
  res.status(405).json({ code: 'METHOD_NOT_ALLOWED', message: 'La API de tienda es de solo lectura.', timestamp: new Date().toISOString() });
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/** Un archivo de /media que no existe es un 404, no una página: sin esto caía al render de Angular y respondía con una redirección al inicio. */
app.use('/media', (_req, res) => { res.status(404).setHeader('Cache-Control', 'no-store'); res.end(); });

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  if (CONFIG_ERROR) {
    throw new Error('Arranque abortado: ' + CONFIG_ERROR);
  }
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
