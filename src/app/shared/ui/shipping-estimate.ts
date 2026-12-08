import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ShippingResponse, StorefrontApi } from '../../core/api/storefront-api';
import { CartService } from '../../core/cart';
import { mxn } from '../../core/products';

/**
 * Lo que la ficha le dice al comprador sobre su envío, a partir de la MISMA respuesta que usa el carrito. Nada se promete de más:
 * sin costo capturado se dice «se confirma», y si desde su zona no hay de dónde surtir se le manda a cotizar.
 */
export function shippingMessage(r: ShippingResponse, slug: string): { ok: boolean; text: string } {
  const l = r.lineas.find(x => x.slug === slug);
  if (!r.zona) { return { ok: false, text: 'Todavía no tenemos tarifa para ese código postal. Un asesor te confirma envío y entrega.' }; }
  if (!l || l.estado !== 'carrito') { return { ok: false, text: `Para ${r.zonaNombre ?? 'tu zona'} lo surtimos sobre pedido: cotízalo y te confirmamos entrega.` }; }
  const costo = l.costoEnvio == null ? 'costo de envío por confirmar antes de pagar' : l.costoEnvio === 0 ? 'envío gratis' : `envío ${mxn(l.costoEnvio)}`;
  const dias = l.dias == null ? '' : l.dias <= 1 ? ' · llega en 1 día hábil' : ` · llega en ${l.dias} días hábiles`;
  const parcial = l.parcial ? ` · hay ${l.disponible} de ${l.solicitado} para entrega inmediata` : '';
  return { ok: true, text: `A ${r.zonaNombre ?? 'tu zona'}: ${costo}${dias}${parcial}.` };
}

/**
 * «¿Cuánto cuesta y cuándo llega?» en la ficha, junto al botón de compra. Comparte el código postal con el carrito: quien lo
 * escribe aquí ya no lo teclea allá, y quien ya lo dio ve su respuesta al abrir la ficha.
 */
@Component({
  selector: 'bsv-shipping-estimate',
  imports: [FormsModule],
  template: `
  <form class="envio-ficha" (submit)="$event.preventDefault(); calcular()" data-component="EnvioFicha">
    <label class="label" for="cp-ficha">Calcula tu envío</label>
    <div class="row" style="gap:8px">
      <input id="cp-ficha" class="input" name="cp" inputmode="numeric" maxlength="5" placeholder="Código postal" autocomplete="postal-code" [ngModel]="cart.cp()" (ngModelChange)="cart.cp.set($event); resultado.set(null)" style="flex:1;min-width:0" />
      <button class="btn btn-ghost" type="submit" [disabled]="cargando()">{{ cargando() ? 'Calculando…' : 'Calcular' }}</button>
    </div>
    @if (resultado(); as r) { <p class="small" [class.muted]="!r.ok" style="margin:8px 0 0" role="status" data-testid="envio-ficha-resultado">{{ r.text }}</p> }
    @else if (error()) { <p class="small" style="margin:8px 0 0;color:var(--color-danger)" role="alert">{{ error() }}</p> }
  </form>`,
})
export class ShippingEstimate {
  slug = input.required<string>();
  qty = input(1);
  cart = inject(CartService);
  private api = inject(StorefrontApi);
  resultado = signal<{ ok: boolean; text: string } | null>(null); error = signal<string | null>(null); cargando = signal(false);

  constructor() {
    // Con un código postal ya dado (en el carrito o en otra ficha) la respuesta sale sola; al cambiar de producto o de cantidad se recalcula.
    effect(() => { this.slug(); this.qty(); if (/^\d{5}$/.test(untracked(() => this.cart.cp()).trim())) { untracked(() => void this.calcular()); } });
  }

  async calcular() {
    const cp = this.cart.cp().trim();
    if (!/^\d{5}$/.test(cp)) { this.resultado.set(null); this.error.set('Escribe un código postal de 5 dígitos.'); return; }
    this.error.set(null); this.cargando.set(true);
    const slug = this.slug();
    try { const r = await this.api.shipping(cp, [{ slug, cantidad: Math.max(1, this.qty()) }]); if (slug === this.slug()) { this.resultado.set(shippingMessage(r, slug)); } }
    catch { this.resultado.set(null); this.error.set('No pudimos calcular el envío. Intenta de nuevo.'); }
    finally { this.cargando.set(false); }
  }
}
