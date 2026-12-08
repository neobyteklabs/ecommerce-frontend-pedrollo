import { journeyOrigin, journeyPath } from './journey';

describe('journeyPath', () => {
  it('quita consulta, ancla y diagonal final', () => {
    expect(journeyPath('/buscar?q=bomba+1hp')).toBe('/buscar');
    expect(journeyPath('/producto/CPm-620/#curvas')).toBe('/producto/cpm-620');
    expect(journeyPath('/')).toBe('/');
  });
  it('no deja pasar folios de pedido ni de seguimiento', () => {
    expect(journeyPath('/pedido/f44cb209-3028-47c0-a62b-52cdecbe19a0/gracias')).toBe('/pedido/…/gracias');
    expect(journeyPath('/seguimiento/PED-000004')).toBe('/seguimiento/…');
    expect(journeyPath('/cuenta/pedidos/abc')).toBe('/cuenta/pedidos/…');
  });
  it('lo que no es una sección de la tienda cuenta como no encontrada', () => {
    expect(journeyPath('/wp-admin/setup.php')).toBe('/404');
    expect(journeyPath('/producto/' + 'a'.repeat(120))).toBe('/404');
    expect(journeyPath('/blog/guia-de-precios-2027')).toBe('/blog/guia-de-precios-2027');
  });
});

describe('journeyOrigin', () => {
  it('prefiere la campaña del enlace', () => {
    expect(journeyOrigin('https://www.linkedin.com/feed', '?utm_source=LinkedIn&utm_campaign=guias_2027', 'pedrollobombas.com')).toBe('linkedin / guias_2027');
    expect(journeyOrigin('', '?gclid=abc', 'pedrollobombas.com')).toBe('google ads');
  });
  it('si no hay campaña da el sitio que lo mandó, sin la dirección completa', () => {
    expect(journeyOrigin('https://www.google.com/search?q=bomba+pedrollo', '', 'pedrollobombas.com')).toBe('google.com');
  });
  it('el propio sitio o nada es «directo»', () => {
    expect(journeyOrigin('https://www.pedrollobombas.com/carrito', '', 'pedrollobombas.com')).toBe('directo');
    expect(journeyOrigin('', '', 'pedrollobombas.com')).toBe('directo');
  });
});
