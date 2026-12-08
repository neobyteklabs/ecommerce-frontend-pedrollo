/**
 * Recorrido de la visita: por qué página entró alguien, por cuáles pasó y en cuál se fue. La tienda avisa de cada cambio de página
 * y el back-office guarda solo los últimos recorridos y un contador por página. No viaja quién es el visitante: el identificador
 * es un valor al azar que dura lo que la pestaña, y las direcciones se mandan sin consulta (sin lo que buscó ni folios).
 */
const KEY = 'bsv_recorrido';
const PREV = 'bsv_recorrido_previa';

/** Rutas que identifican a una persona o un pedido: se registran sin el folio. */
const SIN_FOLIO: [RegExp, string][] = [
  [/^\/pedido\/[^/]+\/(gracias|transferencia)$/, '/pedido/…/$1'],
  [/^\/seguimiento\/[^/]+$/, '/seguimiento/…'],
  [/^\/cuenta\/pedidos\/[^/]+$/, '/cuenta/pedidos/…'],
];
/** Lo que el recorrido acepta: las secciones reales de la tienda. Cualquier otra dirección cuenta como «no encontrada». */
const CONOCIDAS = /^\/(?:$|(?:categoria|producto|serie|blog)\/[a-z0-9][a-z0-9._-]{0,80}$|(?:buscar|carrito|login|checkout|checkout\/confirmando|seguimiento|cuenta|cuenta\/pedidos|terminos|privacidad|contacto|catalogo|blog)$|pedido\/…\/(?:gracias|transferencia)$|seguimiento\/…$|cuenta\/pedidos\/…$)/;

/** La dirección como se registra: sin consulta ni ancla, sin folios, y `/404` si no es una sección de la tienda. */
export function journeyPath(url: string): string {
  let p = (url.split(/[?#]/)[0] || '/').toLowerCase();
  if (p.length > 1 && p.endsWith('/')) { p = p.slice(0, -1); }
  for (const [re, to] of SIN_FOLIO) { if (re.test(p)) { p = p.replace(re, to); break; } }
  return CONOCIDAS.test(p) ? p : '/404';
}

/** De dónde llegó: la campaña si el enlace la trae, si no el sitio que lo mandó, y «directo» si escribió la dirección o no se sabe. */
export function journeyOrigin(referrer: string, search: string, ownHost: string): string {
  const q = new URLSearchParams(search);
  const limpio = (s: string | null) => (s ?? '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40);
  const fuente = limpio(q.get('utm_source')), campana = limpio(q.get('utm_campaign'));
  if (fuente) { return campana ? `${fuente} / ${campana}` : fuente; }
  if (q.has('gclid')) { return 'google ads'; }
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, '');
    if (host && host !== ownHost.toLowerCase().replace(/^www\./, '')) { return host.slice(0, 60); }
  } catch { /* sin referente */ }
  return 'directo';
}

export function newJourneyId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

/** Arranca el registro. Devuelve la función a la que se le avisa de cada navegación. Solo en el navegador. */
export function startJourney(doc: Document): (url: string) => void {
  const win = doc.defaultView;
  if (!win) { return () => undefined; }
  let store: Storage | null = null;
  try { store = win.sessionStorage; } catch { /* almacenamiento bloqueado: el recorrido dura lo que la página */ }
  const read = (k: string) => { try { return store?.getItem(k) ?? null; } catch { return null; } };
  const write = (k: string, v: string) => { try { store?.setItem(k, v); } catch { /* sin almacenamiento */ } };
  let id = read(KEY);
  const nueva = !id || !/^[a-f0-9]{32}$/.test(id);
  if (nueva) { id = newJourneyId(); write(KEY, id); }
  let previa = nueva ? null : read(PREV);
  const origen = journeyOrigin(doc.referrer, win.location.search, win.location.hostname);
  return (url: string) => {
    const ruta = journeyPath(url);
    if (ruta === previa) { return; }
    const body = JSON.stringify({ s: id, ruta, previa, origen });
    previa = ruta; write(PREV, ruta);
    win.fetch('/__paso', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Tienda': '1' }, body }).catch(() => undefined);
  };
}
