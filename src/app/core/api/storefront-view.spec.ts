import { describe, expect, it } from 'vitest';
import { cardFromSummary, productFromApi } from './storefront-view';
import { StorefrontProductSummary } from './storefront-api';
import { PRODUCTS } from '../products';
import { StorefrontProduct } from './storefront-api';

/** 11-nov: un producto publicado que el manifiesto local no conoce tiene ficha igual (antes: «Producto no encontrado»). */
describe('productFromApi', () => {
  const api = {
    slug: 'mc-40-65-4', catalogProductId: 20998, model: 'MC 40/65-4', family: 'SUMERGIBLES PARA DRENAJE', subtype: 'MC SUMERGIBLES BICANAL', series: 'MC',
    supplier: { id: 9, slug: 'pedrollo' }, price: null, availability: null, attributes: { hp: '5.5', voltaje: '220/440' }, sectionNote: null, description: null,
    imageKey: null, fichaKey: null, imagenes: [], documentos: [],
  } as unknown as StorefrontProduct;

  it('el caso reportado no está en el manifiesto local', () => {
    expect(PRODUCTS.find(p => p.id === 'mc-40-65-4')).toBeUndefined();
  });

  it('arma la ficha con serie, familia y datos de la lista, sin darlos por validados', () => {
    const p = productFromApi(api);
    expect(p.id).toBe('mc-40-65-4'); expect(p.model).toBe('MC 40/65-4');
    expect(p.serie).toBe('mc'); expect(p.family).toBe('sumergibles-para-drenaje'); expect(p.name).toContain('Serie MC');
    expect(p.hp).toBe(5.5); expect(p.voltages).toEqual(['220', '440']);
    expect(p.validated).toBe(false); expect(p.catalogIsSeriesPhoto).toBe(true); expect(p.enCrm).toBe(true);
  });

  it('5-dic: sin foto de serie en la tienda, la ficha y la tarjeta usan la foto del catálogo; con foto de serie, gana la de la tienda', () => {
    const tfn = { ...api, slug: 'tfn-1', model: 'TFN 1', family: 'ACCESORIOS', series: 'TFN', imageKey: 'catalogo/img/pedrollo-tfn.png' } as unknown as StorefrontProduct;
    expect(productFromApi(tfn).catalog).toBe('/api/tienda/v1/foto-tecnica/catalogo/img/pedrollo-tfn.png');
    expect(productFromApi({ ...tfn, imageKey: null } as unknown as StorefrontProduct).catalog).toBeNull();
    const fila = { slug: 'tfn-1', model: 'TFN 1', family: 'ACCESORIOS', familySlug: 'accesorios', series: 'TFN', seriesSlug: 'tfn', price: null, availability: null, hp: null, phase: null, voltage: null, imageKey: 'catalogo/img/pedrollo-tfn.png', imagen: null } as unknown as StorefrontProductSummary;
    expect(cardFromSummary(fila).catalog).toBe('/api/tienda/v1/foto-tecnica/catalogo/img/pedrollo-tfn.png');
    const conSerie = cardFromSummary({ ...fila, series: 'MC', seriesSlug: 'mc' } as unknown as StorefrontProductSummary).catalog;
    expect(conSerie).toBeTruthy(); expect(conSerie).not.toContain('foto-tecnica');
  });

  it('tolera un producto sin serie ni atributos', () => {
    const p = productFromApi({ ...api, series: null, attributes: {} } as unknown as StorefrontProduct);
    expect(p.serie).toBe(''); expect(p.hp).toBeNull(); expect(p.voltages).toEqual([]);
  });
});
