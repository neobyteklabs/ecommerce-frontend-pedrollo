import { shippingMessage } from './shipping-estimate';
import { ShippingResponse } from '../../core/api/storefront-api';

const base = (over: Partial<ShippingResponse['lineas'][0]> = {}, zona: string | null = 'cdmx'): ShippingResponse => ({
  zona, zonaNombre: zona ? 'Ciudad de México' : null, costoEnvio: null, costoPorConfirmar: false,
  lineas: [{ slug: 'cpm-620', estado: 'carrito', parcial: false, cedis: 'cdmx', dias: 2, costoEnvio: 0, solicitado: 1, disponible: 1, ...over }],
});

describe('shippingMessage', () => {
  it('dice gratis y los días cuando el envío cuesta cero', () => {
    expect(shippingMessage(base(), 'cpm-620')).toEqual({ ok: true, text: 'A Ciudad de México: envío gratis · llega en 2 días hábiles.' });
  });
  it('da el costo con formato de moneda', () => {
    expect(shippingMessage(base({ costoEnvio: 250, dias: 1 }), 'cpm-620').text).toBe('A Ciudad de México: envío $250.00 · llega en 1 día hábil.');
  });
  it('nunca llama gratis a un costo sin capturar', () => {
    const m = shippingMessage(base({ costoEnvio: null }), 'cpm-620');
    expect(m.text).toContain('por confirmar'); expect(m.text).not.toContain('gratis');
  });
  it('avisa cuando solo hay una parte', () => {
    expect(shippingMessage(base({ parcial: true, solicitado: 8, disponible: 5 }), 'cpm-620').text).toContain('hay 5 de 8');
  });
  it('manda a cotizar si la zona no surte o el código postal no tiene tarifa', () => {
    expect(shippingMessage(base({ estado: 'cotizar' }), 'cpm-620').ok).toBe(false);
    expect(shippingMessage(base({}, null), 'cpm-620')).toEqual({ ok: false, text: 'Todavía no tenemos tarifa para ese código postal. Un asesor te confirma envío y entrega.' });
  });
});
