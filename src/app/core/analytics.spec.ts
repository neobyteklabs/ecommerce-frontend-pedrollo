import { TestBed } from '@angular/core/testing';
import { DOCUMENT } from '@angular/core';
import { Analytics, cleanConfig, contactEvent } from './analytics';

describe('Medición (F14)', () => {
  it('solo acepta identificadores con la forma que da Google', () => {
    expect(cleanConfig({ ga4Id: 'G-ABC123XYZ9', adsId: 'AW-1234567890', adsCompraLabel: 'AbC_dEf-123' })).toEqual({ ga4Id: 'G-ABC123XYZ9', adsId: 'AW-1234567890', adsCompraLabel: 'AbC_dEf-123' });
    expect(cleanConfig({ ga4Id: '"><script>', adsId: 'UA-1', adsCompraLabel: 'a b' })).toEqual({ ga4Id: null, adsId: null, adsCompraLabel: null });
    expect(cleanConfig(null)).toEqual({ ga4Id: null, adsId: null, adsCompraLabel: null });
  });

  it('distingue WhatsApp y teléfono de cualquier otro enlace', () => {
    expect(contactEvent('https://wa.me/525610631274?text=Hola')).toBe('contacto_whatsapp');
    expect(contactEvent('tel:+525610631274')).toBe('contacto_telefono');
    expect(contactEvent('/terminos')).toBeNull(); expect(contactEvent('https://ejemplo.com/wa.me/')).toBeNull(); expect(contactEvent(null)).toBeNull();
  });

  it('sin identificadores no carga nada ni manda eventos', async () => {
    const a = TestBed.inject(Analytics), doc = TestBed.inject(DOCUMENT);
    await a.start(async () => ({ ga4Id: '', adsId: null }));
    a.addToCart({ id: 'cpm-620', model: 'CPm 620', price: 100 });
    expect(doc.head.querySelector('script[src*="googletagmanager"]')).toBeNull();
    expect((doc.defaultView as unknown as { dataLayer?: unknown[] }).dataLayer).toBeUndefined();
  });

  it('con identificadores carga la etiqueta y cuenta la compra una sola vez por pedido', async () => {
    const a = TestBed.inject(Analytics), doc = TestBed.inject(DOCUMENT), w = doc.defaultView as unknown as { dataLayer: ArrayLike<unknown>[] };
    await a.start(async () => ({ ga4Id: 'G-ABC123XYZ9', adsId: 'AW-1234567890', adsCompraLabel: 'compra_1' }));
    expect(doc.head.querySelector('script[src*="googletagmanager"]')?.getAttribute('src')).toContain('id=G-ABC123XYZ9');
    a.purchase('F-1', 250.5, [{ id: 'cpm-620', model: 'CPm 620', price: 250.5, quantity: 1 }]);
    a.purchase('F-1', 250.5, [{ id: 'cpm-620', model: 'CPm 620', price: 250.5, quantity: 1 }]);
    const eventos = w.dataLayer.map(x => Array.from(x)).filter(x => x[0] === 'event');
    expect(eventos.filter(x => x[1] === 'purchase').length).toBe(1);
    expect(eventos.find(x => x[1] === 'purchase')![2]).toMatchObject({ transaction_id: 'F-1', value: 250.5, currency: 'MXN' });
    expect(eventos.find(x => x[1] === 'conversion')![2]).toMatchObject({ send_to: 'AW-1234567890/compra_1', value: 250.5 });
    doc.head.querySelector('script[src*="googletagmanager"]')?.remove(); doc.defaultView?.localStorage.removeItem('bsv.medido.F-1');
  });
});
