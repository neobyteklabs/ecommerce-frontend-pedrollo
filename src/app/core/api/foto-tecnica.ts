/**
 * La foto técnica del catálogo como respaldo (5-dic). La tarjeta y la ficha pintan, en orden: la imagen de tienda que sube el portal, la foto
 * oficial de la serie que trae la tienda y, si no hay ninguna, la foto del catálogo (`imageKey` de la API). Sin este tercer paso, 217 de 915
 * productos publicados salían con el recuadro vacío aunque el catálogo sí tenía su foto: accesorios, Pump Master, Combipress, C-BOX…
 *
 * La sirve el back-office en `GET /api/tienda/v1/foto-tecnica/{imageKey}` (pública un día); el navegador la pide a su propio origen y
 * `server.ts` la reenvía con la llave de la tienda.
 */
export const FOTO_TECNICA_PATH = '/api/tienda/v1/foto-tecnica/';
/** Lo único que puede ser una key de foto del catálogo (la misma regla del back-office). */
export const FOTO_TECNICA_KEY = /^catalogo\/img\/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*\.(?:png|jpe?g|webp)$/;

/** La dirección de la foto técnica de una `imageKey`, o `null` si no hay key o no es de imagen. */
export const fotoTecnicaUrl = (imageKey: string | null | undefined): string | null =>
  imageKey && FOTO_TECNICA_KEY.test(imageKey) ? FOTO_TECNICA_PATH + imageKey : null;

/** Tamaño máximo que se reenvía (las fotos del catálogo pesan mucho menos). */
export const FOTO_TECNICA_MAX_BYTES = 8 * 1024 * 1024;

export interface FotoRes { status(code: number): FotoRes; setHeader(name: string, value: string): unknown; send(body?: Uint8Array | string): unknown }

/** El manejador de `GET /api/tienda/v1/foto-tecnica/**` del servidor de la tienda. `fetchFn` se inyecta para probarlo sin red. */
export function fotoTecnicaHandler(backofficeUrl: string, storeKey: string, fetchFn: typeof fetch = fetch) {
  return async (path: string, res: FotoRes): Promise<void> => {
    const key = path.startsWith(FOTO_TECNICA_PATH) ? path.slice(FOTO_TECNICA_PATH.length) : '';
    // Lo pide un <img>: los errores van sin cuerpo y nunca se cachean.
    const fail = (code: number) => { res.status(code).setHeader('Cache-Control', 'no-store'); res.send(); };
    if (!FOTO_TECNICA_KEY.test(key)) return fail(404);
    if (!backofficeUrl || !storeKey) return fail(502);
    try {
      const up = await fetchFn(`${backofficeUrl}${FOTO_TECNICA_PATH}${key}`, { headers: { 'X-Store-Key': storeKey, Accept: 'image/*' }, signal: AbortSignal.timeout(15000) });
      const type = up.headers.get('content-type') ?? '';
      if (!up.ok) return fail(up.status === 404 ? 404 : 502);
      const body = new Uint8Array(await up.arrayBuffer());
      if (!type.startsWith('image/') || body.length > FOTO_TECNICA_MAX_BYTES) return fail(502);
      res.status(200).setHeader('Content-Type', type);
      res.setHeader('Cache-Control', up.headers.get('cache-control') ?? 'public, max-age=86400');
      res.send(body);
    } catch { fail(502); }
  };
}
