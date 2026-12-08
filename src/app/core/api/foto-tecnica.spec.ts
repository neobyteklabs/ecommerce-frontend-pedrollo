import { describe, expect, it } from 'vitest';
import { fotoTecnicaHandler, fotoTecnicaUrl } from './foto-tecnica';

const png = new Uint8Array([137, 80, 78, 71]);
function res() {
  const r = { code: 0, headers: {} as Record<string, string>, body: undefined as Uint8Array | string | undefined,
    status(c: number) { r.code = c; return r; }, setHeader(n: string, v: string) { r.headers[n] = v; }, send(b?: Uint8Array | string) { r.body = b; } };
  return r;
}

describe('foto técnica del catálogo (respaldo de la tarjeta)', () => {
  it('arma la dirección solo para keys de imagen del catálogo', () => {
    expect(fotoTecnicaUrl('catalogo/img/pedrollo-tfn.png')).toBe('/api/tienda/v1/foto-tecnica/catalogo/img/pedrollo-tfn.png');
    expect(fotoTecnicaUrl('catalogo/img/19379/1792178282059.jpg')).toBe('/api/tienda/v1/foto-tecnica/catalogo/img/19379/1792178282059.jpg');
    for (const k of [null, undefined, '', 'catalogo/fichas/x.pdf', 'catalogo/img/../secreto.png', '/catalogo/img/x.png', 'catalogo/img/x.png?y=1', 'otro/img/x.png']) expect(fotoTecnicaUrl(k)).toBeNull();
  });

  it('reenvía la imagen con la llave de la tienda y respeta la caché del back-office', async () => {
    let pedido: { url: string; key: string | null } | null = null;
    const h = fotoTecnicaHandler('http://bo', 'llave', (async (url: string, init: RequestInit) => {
      pedido = { url, key: new Headers(init.headers).get('X-Store-Key') };
      return new Response(png, { status: 200, headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } });
    }) as unknown as typeof fetch);
    const r = res(); await h('/api/tienda/v1/foto-tecnica/catalogo/img/pedrollo-tfn.png', r);
    expect(pedido).toEqual({ url: 'http://bo/api/tienda/v1/foto-tecnica/catalogo/img/pedrollo-tfn.png', key: 'llave' });
    expect(r.code).toBe(200); expect(r.headers['Content-Type']).toBe('image/png'); expect(r.headers['Cache-Control']).toBe('public, max-age=86400');
    expect(Array.from(r.body as Uint8Array)).toEqual(Array.from(png));
  });

  it('una key inválida no llega al back-office; un 404, un error o algo que no es imagen salen sin caché', async () => {
    let llamadas = 0;
    const con = (status: number, type = 'application/json') => fotoTecnicaHandler('http://bo', 'llave', (async () => { llamadas++; return new Response('{}', { status, headers: { 'content-type': type } }); }) as unknown as typeof fetch);
    let r = res(); await con(200)('/api/tienda/v1/foto-tecnica/catalogo/fichas/x.pdf', r); expect(r.code).toBe(404); expect(llamadas).toBe(0);
    r = res(); await con(404)('/api/tienda/v1/foto-tecnica/catalogo/img/no.png', r); expect(r.code).toBe(404); expect(r.headers['Cache-Control']).toBe('no-store');
    r = res(); await con(503)('/api/tienda/v1/foto-tecnica/catalogo/img/a.png', r); expect(r.code).toBe(502);
    r = res(); await con(200)('/api/tienda/v1/foto-tecnica/catalogo/img/a.png', r); expect(r.code).toBe(502); expect(r.body).toBeUndefined();
    r = res(); await fotoTecnicaHandler('http://bo', 'llave', (async () => { throw new Error('red'); }) as unknown as typeof fetch)('/api/tienda/v1/foto-tecnica/catalogo/img/a.png', r); expect(r.code).toBe(502);
  });
});
