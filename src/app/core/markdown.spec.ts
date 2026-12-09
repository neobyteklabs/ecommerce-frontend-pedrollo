import { parseInline, parseMarkdown, plainText, readingMinutes, safeHref } from './markdown';

describe('markdown del blog', () => {
  it('separa títulos, párrafos, listas y citas', () => {
    const b = parseMarkdown('## Título\n\nUn párrafo\nen dos líneas.\n\n- uno\n- dos\n\n1. primero\n2. segundo\n\n> una cita\n\n### Sub');
    expect(b.map(x => x.t)).toEqual(['h2', 'p', 'ul', 'ol', 'quote', 'h3']);
    expect(plainText([b[1]])).toBe('Un párrafo en dos líneas.');
    expect(b[2].t === 'ul' && b[2].items.length).toBe(2);
  });
  it('un # suelto no crea un segundo h1: baja a h2', () => {
    expect(parseMarkdown('# Grande')[0].t).toBe('h2');
  });
  it('reconoce negritas, cursivas y enlaces', () => {
    expect(parseInline('La **CPm 620** es *centrífuga*: [verla](/producto/cpm-620).')).toEqual([
      { t: 'text', text: 'La ' }, { t: 'strong', text: 'CPm 620' }, { t: 'text', text: ' es ' }, { t: 'em', text: 'centrífuga' }, { t: 'text', text: ': ' },
      { t: 'link', text: 'verla', href: '/producto/cpm-620', externo: false }, { t: 'text', text: '.' }]);
  });
  it('un enlace con destino no admitido queda como texto', () => {
    for (const malo of ['javascript:alert(1)', 'http://sin-cifrar.mx', '//otro.sitio', 'data:text/html,x']) { expect(safeHref(malo)).toBeNull(); }
    expect(parseInline('[clic](javascript:alert(1))')[0]).toEqual({ t: 'text', text: 'clic' });
    expect(safeHref('https://www.pedrollo.com/es/cp')).toEqual({ href: 'https://www.pedrollo.com/es/cp', externo: true });
  });
  it('el HTML escrito a mano es texto, no etiquetas', () => {
    const b = parseMarkdown('<script>alert(1)</script>');
    expect(b).toEqual([{ t: 'p', inline: [{ t: 'text', text: '<script>alert(1)</script>' }] }]);
  });
  it('calcula la lectura', () => {
    expect(readingMinutes('una dos tres')).toBe(1);
    expect(readingMinutes(Array(600).fill('palabra').join(' '))).toBe(3);
  });
});

import { MAX_IMAGES, safeImage } from './markdown';
describe('imágenes del artículo', () => {
  it('admite solo imágenes de la tienda, con o sin enlace al producto', () => {
    const b = parseMarkdown('![PK](/media/catalogo/pk.jpg)\n\n[![CP](/media/catalogo/cp.webp)](/producto/cpm-620)');
    expect(b).toEqual([{ t: 'img', src: '/media/catalogo/pk.jpg', alt: 'PK', href: null }, { t: 'img', src: '/media/catalogo/cp.webp', alt: 'CP', href: '/producto/cpm-620' }]);
  });
  it('descarta las ajenas, las peligrosas y las que pasan del tope', () => {
    expect(parseMarkdown('![x](https://otro.com/a.jpg)')).toEqual([]);
    expect(safeImage('/media/../secreto.jpg')).toBeNull();
    expect(safeImage('javascript:alert(1)')).toBeNull();
    const muchas = parseMarkdown(Array(4).fill('![a](/media/a.jpg)').join('\n\n'));
    expect(muchas.length).toBe(MAX_IMAGES);
  });
});

import { htmlFirstImage, htmlText, isHtmlBody } from './markdown';
describe('cuerpo en HTML', () => {
  it('lo es solo si empieza con una etiqueta', () => {
    expect(isHtmlBody('  <h2>Hola</h2>')).toBe(true);
    expect(isHtmlBody('## Hola <b>x</b>')).toBe(false);
    expect(isHtmlBody('< 3 m de altura')).toBe(false);
  });
  it('saca texto llano e imagen propia', () => {
    expect(htmlText('<h2>Uno</h2><script>alert(1)</script><p>dos&nbsp;tres</p>')).toBe('Uno dos tres');
    expect(htmlFirstImage('<img src="https://x.com/a.jpg"><img alt="a" src="/media/a.jpg">')).toBe('/media/a.jpg');
  });
});

import { coverImage } from './markdown';
describe('portada del artículo', () => {
  it('acepta la imagen de la tienda o su dirección https del CDN, y nada más', () => {
    expect(coverImage('/media/pedrollo/banner/0123456789abcdef.webp')).toBe('/media/pedrollo/banner/0123456789abcdef.webp');
    expect(coverImage('https://cdn.pedrollobombas.com/pedrollo/banner/0123456789abcdef.png')).toBe('https://cdn.pedrollobombas.com/pedrollo/banner/0123456789abcdef.png');
    expect(coverImage('javascript:alert(1)')).toBeNull();
    expect(coverImage('http://otro.com/a.jpg')).toBeNull();
    expect(coverImage(null)).toBeNull();
  });
});
