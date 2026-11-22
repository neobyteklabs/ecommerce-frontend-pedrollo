import { Component, inject, input, computed, signal, afterNextRender, effect, PLATFORM_ID, ElementRef, viewChild, DestroyRef } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { CartService } from '../../core/cart';
import { ProductService, mxn } from '../../core/products';
import { StorefrontApi, OrderAddress, OrderBuyer, OrderConflict, OrderCreated, CardPaymentRequest } from '../../core/api/storefront-api';
import { loadAddress, saveAddress } from '../../core/address';
import { BRAND } from '../../core/brand';
import { Icon, Stepper, Alert } from '../../shared/ui';
import { PayProgress } from './pay-progress';
import { rememberPayUrl } from './pay-url';
import { Analytics } from '../../core/analytics';
import type { Stripe, StripeElements } from '@stripe/stripe-js';

const ESTADOS = ['Aguascalientes', 'Baja California', 'Baja California Sur', 'Campeche', 'Chiapas', 'Chihuahua', 'Ciudad de México', 'Coahuila', 'Colima', 'Durango', 'Estado de México', 'Guanajuato', 'Guerrero', 'Hidalgo', 'Jalisco', 'Michoacán', 'Morelos', 'Nayarit', 'Nuevo León', 'Oaxaca', 'Puebla', 'Querétaro', 'Quintana Roo', 'San Luis Potosí', 'Sinaloa', 'Sonora', 'Tabasco', 'Tamaulipas', 'Tlaxcala', 'Veracruz', 'Yucatán', 'Zacatecas'];
type Form = OrderBuyer & OrderAddress;
const EMPTY: Form = { nombre: '', correo: '', telefono: '', empresa: '', cp: '', calle: '', numeroExt: '', numeroInt: '', colonia: '', municipio: '', estado: 'Ciudad de México', referencias: '' };

/** Checkout real (bala 5): invitado (sin cuenta hasta OIDC), datos y entrega → revisión, cupón y pago con Stripe Payment
 *  Element (o modo simulado si la tienda no tiene llave) → `/checkout/confirmando`. El pedido se crea con `precioEsperado`
 *  por línea: si el backend responde 409 PRECIO_CAMBIO, el carrito aplica los precios nuevos y avisa (Manuel: avisar y actualizar). */
@Component({
  selector: 'bsv-checkout', imports: [RouterLink, FormsModule, Icon, Stepper, Alert, PayProgress],
  host: { class: 'container section block', style: 'padding-top:16px', 'data-page': 'Checkout' },
  template: `
  <bsv-stepper [steps]="['Datos y entrega', 'Revisión y pago', 'Confirmación']" [current]="step()" />
  @if (!cart.canCheckout()) {
    <div class="empty" data-component="EmptyState/Checkout"><h1 style="font-size:var(--text-2xl)">No hay artículos para pagar</h1><p>Las líneas sin existencia se cotizan con un asesor; agrega al carrito algo con existencia para continuar.</p><a class="btn btn-primary" routerLink="/carrito">Ir al carrito</a></div>
  } @else {
  <div class="checkout-layout">
    <div>
      @if (step() === 1) {
        <h1 style="font-size:var(--text-2xl)">Datos y entrega</h1>
        <form class="stack" (submit)="next($event)" novalidate data-component="CheckoutForm">
          <div class="card card-sm"><h3 style="margin:0 0 12px">Tus datos</h3>
            <div class="grid md-grid-2">
              <div class="field" [class.has-error]="err('nombre')"><label for="f-nombre">Nombre completo *</label><input id="f-nombre" class="input" name="nombre" [(ngModel)]="f.nombre" autocomplete="name" maxlength="200" /><span class="error-msg">Escribe tu nombre.</span></div>
              <div class="field"><label for="f-empresa">Empresa <span class="muted" style="font-weight:400">(opcional)</span></label><input id="f-empresa" class="input" name="empresa" [(ngModel)]="f.empresa" autocomplete="organization" maxlength="200" /></div>
              <div class="field" [class.has-error]="err('correo')"><label for="f-correo">Correo *</label><input id="f-correo" class="input" name="correo" type="email" [(ngModel)]="f.correo" autocomplete="email" maxlength="200" /><span class="hint">Aquí te avisamos del pedido y de su seguimiento</span><span class="error-msg">Escribe un correo válido.</span></div>
              <div class="field" [class.has-error]="err('telefono')"><label for="f-tel">Teléfono *</label><input id="f-tel" class="input" name="telefono" type="tel" inputmode="tel" [(ngModel)]="f.telefono" autocomplete="tel" maxlength="50" /><span class="hint">Para la paquetería</span><span class="error-msg">Escribe un teléfono de 10 dígitos.</span></div>
            </div></div>
          <div class="card card-sm"><h3 style="margin:0 0 12px">Entrega</h3>
            <div class="grid md-grid-2">
              <div class="field" [class.has-error]="err('cp')"><label for="f-cp">Código postal *</label><input id="f-cp" class="input" name="cp" inputmode="numeric" maxlength="5" [(ngModel)]="f.cp" autocomplete="postal-code" /><span class="hint">Define de qué CEDIS sale y los días de entrega</span><span class="error-msg">5 dígitos.</span></div>
              <div class="field" [class.has-error]="err('estado')"><label for="f-edo">Estado *</label><select id="f-edo" class="select" name="estado" [(ngModel)]="f.estado">@for (e of estados; track e) { <option [value]="e">{{ e }}</option> }</select></div>
              <div class="field" style="grid-column:1/-1" [class.has-error]="err('calle')"><label for="f-calle">Calle *</label><input id="f-calle" class="input" name="calle" [(ngModel)]="f.calle" autocomplete="address-line1" maxlength="200" /><span class="error-msg">Escribe la calle.</span></div>
              <div class="field" [class.has-error]="err('numeroExt')"><label for="f-next">Número exterior *</label><input id="f-next" class="input" name="numeroExt" [(ngModel)]="f.numeroExt" maxlength="20" /><span class="error-msg">Obligatorio.</span></div>
              <div class="field"><label for="f-nint">Número interior</label><input id="f-nint" class="input" name="numeroInt" [(ngModel)]="f.numeroInt" maxlength="20" /></div>
              <div class="field" [class.has-error]="err('colonia')"><label for="f-col">Colonia *</label><input id="f-col" class="input" name="colonia" [(ngModel)]="f.colonia" autocomplete="address-level3" maxlength="120" /><span class="error-msg">Escribe la colonia.</span></div>
              <div class="field" [class.has-error]="err('municipio')"><label for="f-mun">Municipio / alcaldía *</label><input id="f-mun" class="input" name="municipio" [(ngModel)]="f.municipio" autocomplete="address-level2" maxlength="120" /><span class="error-msg">Escribe el municipio.</span></div>
              <div class="field" style="grid-column:1/-1"><label for="f-ref">Referencias <span class="muted" style="font-weight:400">(opcional)</span></label><input id="f-ref" class="input" name="referencias" [(ngModel)]="f.referencias" placeholder="Portón negro, entre Av. Gustavo Baz y calle 5" maxlength="300" /></div>
            </div></div>
          <p class="small muted" style="margin:0">¿Necesitas factura? La pides después desde el seguimiento de tu pedido, con tu número de pedido y tu correo.</p>
          <div class="between" style="flex-wrap:wrap"><a class="btn btn-ghost" routerLink="/carrito"><bsv-icon name="arrowLeft" style="--icon:20px" /> Carrito</a><button class="btn btn-primary btn-lg" type="submit">Revisar y pagar <bsv-icon name="arrowRight" style="--icon:20px" /></button></div>
        </form>
      } @else {
        <h1 style="font-size:var(--text-2xl)">Revisión y pago</h1>
        <div class="stack">
          @if (cart.priceChanged(); as pc) { <bsv-alert kind="warning" title="Cambió el precio de {{ cart.view(pc).model }}" data-component="Alert/PrecioCambio">Lo tenías a {{ mxn(pc.changedFrom!) }} y hoy es {{ mxn(cart.unitPrice(pc)!) }}. El total ya refleja los precios actuales; revísalo antes de pagar.<div class="actions"><button class="btn btn-secondary btn-sm" type="button" (click)="cart.acknowledgePrices()">Entendido</button></div></bsv-alert> }
          @if (error(); as e) { <bsv-alert kind="danger" [title]="e.title" data-component="Alert/Checkout">{{ e.detail }}</bsv-alert> }
          <div class="card card-sm" data-component="ReviewLines"><h3 style="margin:0 0 8px">Artículos</h3>
            @for (l of cart.checkoutLines(); track l.id) {
              @let s = cart.shippingOf(l);
              <div class="between small" style="padding:8px 0;border-bottom:1px solid var(--color-border);align-items:flex-start;gap:12px">
                <div><span class="model">{{ cart.view(l).model }}</span> × {{ l.qty }}
                  @if (s?.parcial) { <div class="muted">{{ s!.disponible }} salen de CEDIS en {{ s!.dias }} días · {{ l.qty - s!.disponible }} sobre pedido, un asesor confirma la fecha</div> }
                  @else if (s?.dias != null) { <div class="muted">Sale de CEDIS · entrega estimada {{ s!.dias }} días</div> }
                </div>
                <span class="num">{{ mxn(cart.unitPrice(l)! * l.qty) }}</span>
              </div> }
            <div class="between small" style="padding:8px 0"><span>Entrega a</span><span style="text-align:right">{{ f.calle }} {{ f.numeroExt }}{{ f.numeroInt ? ' int. ' + f.numeroInt : '' }}, {{ f.colonia }}<br />{{ f.cp }} {{ f.municipio }}, {{ f.estado }} · <a routerLink="/checkout" [queryParams]="{ step: 1 }">cambiar</a></span></div>
          </div>
          <form class="card card-sm" (submit)="$event.preventDefault(); applyCoupon()" data-component="Coupon"><h3 style="margin:0 0 8px">Cupones</h3>
            <div class="row" style="gap:8px;align-items:flex-end;flex-wrap:wrap"><label class="label" style="flex:1;min-width:200px">Código<input class="input mono" name="cupon" [(ngModel)]="couponInput" maxlength="40" autocapitalize="characters" /></label><button class="btn btn-secondary" type="submit" [class.is-loading]="couponLoading()">Aplicar</button></div>
            @if (cart.couponItems().length) {
              <ul data-testid="cupones-aplicados" style="list-style:none;margin:10px 0 0;padding:0;display:grid;gap:6px">
                @for (c of cart.couponItems(); track c.codigo) {
                  <li class="between small" style="gap:8px;align-items:center"><span style="color:var(--color-success,green)"><span class="mono">{{ c.codigo }}</span> aplicado: −{{ mxn(c.descuento) }}</span><button type="button" class="btn-link small" style="min-height:44px" [attr.aria-label]="'Quitar el cupón ' + c.codigo" (click)="removeCoupon(c.codigo)">Quitar</button></li>
                }
              </ul>
              <p class="xs muted" style="margin:6px 0 0">¿Tienes otro? Escríbelo arriba: se suman en el orden en que los pongas.</p>
            }
            @if (cart.couponNotice(); as n) { <p class="small" role="status" data-testid="cupon-aviso" style="margin:8px 0 0;color:var(--color-danger,#b00020)">{{ n }}</p> }
          </form>
          <div class="card card-sm" data-component="Payment"><h3 style="margin:0 0 8px">Pago con tarjeta</h3>
            <div class="row small muted" style="margin-bottom:12px"><bsv-icon name="lock" style="--icon:16px" /> @if (order()?.pago?.modo === 'stripe') { Procesado por Stripe con 3D Secure. } @else { Pago seguro con {{ pasarela }}. } Nunca vemos el número completo de tu tarjeta.</div>
            @if (order(); as o) {
              @if (o.pago.modo === 'mercadopago') {
                <p class="small" style="margin:0 0 12px" data-component="MercadoPagoRedirect">Te llevamos a Mercado Pago para completar el pago con tarjeta. Tu pedido <strong>{{ o.numero }}</strong> queda apartado 30 minutos.</p>
                <a class="btn btn-primary btn-lg btn-block" [href]="o.pago.urlPago" [class.is-loading]="redirecting()">Pagar {{ mxn(o.total) }} con Mercado Pago</a>
              }
              @if (o.pago.modo === 'mercadopago-tarjeta') {
                <div class="pay-overlay" data-component="MercadoPagoCard"><div id="mpCardBrick" #mpEl></div>@if (paying()) { <div class="pay-shield"><bsv-pay-progress /></div> }</div>
                @if (!mpReady()) { <div class="btn btn-secondary is-loading btn-block" style="margin-top:16px"></div> }
                <p class="xs muted" style="margin:10px 0 0">Tu pedido <strong>{{ o.numero }}</strong> queda apartado 30 minutos mientras pagas.</p>
              }
              @if (o.pago.modo === 'stripe') { <div class="pay-overlay"><div #paymentEl data-component="StripePaymentElement"></div>@if (paying()) { <div class="pay-shield"><bsv-pay-progress /></div> }</div>
                @if (stripeReady()) { <button class="btn btn-primary btn-lg btn-block" style="margin-top:16px" type="button" [class.is-loading]="paying()" [disabled]="paying()" (click)="confirmStripe()">{{ paying() ? 'Procesando pago…' : 'Pagar ' + mxn(o.total) }}</button> }
                @else { <div class="btn btn-secondary is-loading btn-block" style="margin-top:16px"></div> } }
            } @else {
              @if (cart.missingForMinimum() > 0) {
                <div class="notice" data-testid="compra-minima" style="margin:0 0 12px;padding:12px 14px;border:1px solid var(--warn-border, #f0c36d);background:var(--warn-bg, #fff8e6);border-radius:10px">
                  <strong>La compra mínima en línea es de {{ mxn(cart.minPurchase()!) }} en productos.</strong>
                  <div class="small" style="margin-top:4px">Tu pedido suma {{ mxn(cart.totalWithCoupon()) }}: te faltan {{ mxn(cart.missingForMinimum()) }}. <a routerLink="/catalogo">Agrega productos</a> o escríbenos desde <a routerLink="/contacto">Contacto</a> y te cotizamos con gusto.</div>
                </div>
              }
              <p class="small muted" style="margin:0 0 12px">Al continuar apartamos tu mercancía 30 minutos mientras pagas.</p>
              <button class="btn btn-primary btn-lg btn-block" type="button" [class.is-loading]="creating()" [disabled]="creating() || cart.missingForMinimum() > 0" (click)="createOrder()">Continuar al pago · {{ mxn(total()) }}</button>
            }
            @if (order()?.pago?.modo === 'stripe') { <p class="xs muted" style="margin:12px 0 0">Tu banco puede pedirte confirmar la compra en su app (3D Secure). No se hace ningún cargo hasta que confirmes.</p> }
            @else { <p class="xs muted" style="margin:12px 0 0">No se hace ningún cargo hasta que confirmes el pago.</p> }
          </div>
          <div class="between" style="flex-wrap:wrap"><a class="btn btn-ghost" routerLink="/checkout" [queryParams]="{ step: 1 }"><bsv-icon name="arrowLeft" style="--icon:20px" /> Datos</a>@if (transferOk()) { <button class="btn btn-ghost" type="button" data-component="TransferButton" [disabled]="creating() || paying() || cart.missingForMinimum() > 0" (click)="payByTransfer()">Prefiero pagar por transferencia</button> } @else { <a class="btn btn-ghost" href="https://wa.me/525610631274">Prefiero pagar por transferencia con un asesor</a> }</div>
        </div>
      }
    </div>
    <aside class="card summary" data-component="OrderSummary"><h3>Tu pedido</h3>
      @for (l of cart.checkoutLines(); track l.id) { <div class="between small" style="padding:8px 0;border-bottom:1px solid var(--color-border)"><span><span class="model">{{ cart.view(l).model }}</span> × {{ l.qty }}</span><span class="num">{{ mxn(cart.unitPrice(l)! * l.qty) }}</span></div> }
      <div class="lines" style="margin-top:12px"><span>Subtotal (sin IVA)</span><span class="num">{{ mxn(cart.base()) }}</span>
        @for (c of cart.couponItems(); track c.codigo) { <span>Cupón {{ c.codigo }}</span><span class="num">−{{ mxn(c.descuento) }}</span> }
        <span>IVA 16 %</span><span class="num">{{ mxn(cart.ivaWithCoupon()) }}</span><span>Envío</span><span class="num">{{ cart.shippingResult() ? (cart.shipping() == null ? 'Por confirmar' : cart.shipping() ? mxn(cart.shipping()!) : 'Gratis') : 'Según CP' }}</span><span class="total">Total</span><span class="total num">{{ mxn(total()) }}</span></div>
      @if (cart.hasQuoteOnly()) { <p class="xs muted" style="margin:12px 0 0">Las líneas sin existencia no entran a este pedido: cotízalas desde el carrito.</p> }
    </aside>
  </div>
  }`,
})
export class Checkout {
  step = input(1, { transform: (v: unknown) => Number(v) || 1 });
  cart = inject(CartService); products = inject(ProductService); private api = inject(StorefrontApi); private router = inject(Router); private analytics = inject(Analytics);
  private browser = isPlatformBrowser(inject(PLATFORM_ID));
  paymentEl = viewChild<ElementRef<HTMLDivElement>>('paymentEl');
  mpEl = viewChild<ElementRef<HTMLDivElement>>('mpEl'); mpReady = signal(false); private unmountMp: (() => void) | null = null; private mpMounting = false;
  estados = ESTADOS; mxn = mxn;
  f: Form = this.loadForm();
  submitted = signal(false); couponInput = ''; couponLoading = signal(false);
  creating = signal(false); paying = signal(false); stripeReady = signal(false);
  redirecting = signal(false); pasarela = inject(BRAND).vendedor.pasarela;
  /** Sale de la tienda hacia la pasarela (aparte para poder sustituirlo en pruebas). */
  goTo(url: string) { location.assign(url); }
  order = signal<OrderCreated | null>(null);
  error = signal<{ title: string; detail: string } | null>(null);
  total = computed(() => this.cart.totalWithCoupon() + (this.cart.shipping() ?? 0));
  private stripe: Stripe | null = null; private elements: StripeElements | null = null;

  constructor() {
    afterNextRender(() => {
      // Pago por transferencia: solo se ofrece si la tienda lo configuró en el portal. Si la consulta falla, queda el enlace a WhatsApp.
      this.api.transferAvailability().then(a => this.transferOk.set(a.disponible)).catch(() => this.transferOk.set(false));
      // Medición (F14): quien llega al pago con carrito; una vez por visita a esta página.
      if (this.step() === 1 && this.cart.checkoutLines().length) { this.analytics.beginCheckout(this.cart.checkoutLines().map(l => ({ id: l.id, model: l.id, price: l.priceAtAdd, quantity: l.qty })), this.cart.totalWithCoupon()); }
      if (this.step() === 2) {
        if (!this.valid()) { this.router.navigate(['/checkout'], { queryParams: { step: 1 } }); return; }
        if (this.f.cp && this.cart.cp() !== this.f.cp) this.cart.cp.set(this.f.cp);
        if (!this.cart.shippingResult() && this.cart.cp()) this.cart.resolveShipping();
        if (this.cart.couponCodes().length) this.cart.revalidateCoupons();
      }
    });
    // Bala 13: monta el formulario de tarjeta de Mercado Pago en cuanto existe su contenedor y el pedido es de ese modo.
    effect(() => { const el = this.mpEl(); const o = this.order(); if (el && o?.pago.modo === 'mercadopago-tarjeta' && !this.unmountMp && !this.mpMounting) void this.mountMercadoPago(o); });
    inject(DestroyRef).onDestroy(() => this.unmountMp?.());
    // Monta el Payment Element en cuanto existe el contenedor y hay pedido en modo Stripe.
    effect(() => { const el = this.paymentEl(); const o = this.order(); if (el && o?.pago.modo === 'stripe' && o.pago.clientSecret && !this.elements) this.mountStripe(el.nativeElement, o.pago.clientSecret); });
  }

  err(k: keyof Form) { return this.submitted() && !this.ok(k); }
  private ok(k: keyof Form): boolean {
    const v = (this.f[k] ?? '').toString().trim();
    switch (k) {
      case 'correo': return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
      case 'telefono': return v.replace(/\D/g, '').length >= 10;
      case 'cp': return /^\d{5}$/.test(v);
      case 'empresa': case 'numeroInt': case 'referencias': return true;
      default: return v.length > 0;
    }
  }
  private valid() { return (Object.keys(EMPTY) as (keyof Form)[]).every(k => this.ok(k)); }
  next(e: Event) {
    e.preventDefault(); this.submitted.set(true);
    if (!this.valid()) return;
    this.saveForm(); this.cart.cp.set(this.f.cp.trim()); this.cart.resolveShipping();
    this.router.navigate(['/checkout'], { queryParams: { step: 2 } });
  }
  /** Suma el cupón escrito a los ya aplicados; si entra, el campo queda libre para el siguiente. */
  async applyCoupon() { this.couponLoading.set(true); try { if (await this.cart.applyCoupon(this.couponInput)) this.couponInput = ''; } finally { this.couponLoading.set(false); } }
  async removeCoupon(code: string) { this.couponLoading.set(true); try { await this.cart.removeCoupon(code); } finally { this.couponLoading.set(false); } }

  transferOk = signal(false);
  /**
   * Pagar por transferencia: crea el pedido si todavía no existe, lo cambia a transferencia (48 h de apartado) y lleva a la página con los datos
   * bancarios. El carrito se vacía aquí: la mercancía ya está apartada a nombre de ese pedido.
   */
  async payByTransfer() {
    this.error.set(null); this.creating.set(true);
    try {
      const correo = this.f.correo.trim();
      let folio = this.order()?.folio;
      if (!folio) {
        const o = await this.api.createOrder({ comprador: this.buyer(), entrega: this.address(), lineas: this.cart.checkoutLines().map(l => ({ slug: l.id, cantidad: l.qty, precioEsperado: this.cart.unitPrice(l)! })), ...(this.cart.couponItems().length ? { cupones: this.cart.couponItems().map(c => c.codigo) } : {}) });
        this.remember(o.folio); saveAddress(this.address()); folio = o.folio;
      }
      await this.api.chooseTransfer(folio, correo);
      this.cart.clear(); if (this.browser) { sessionStorage.removeItem('bsv.checkout'); sessionStorage.removeItem('bsv.pago.' + folio); }
      this.router.navigate(['/pedido', folio, 'transferencia'], { queryParams: { c: correo } });
    } catch (e) {
      const err = e as HttpErrorResponse;
      if (err.status === 503) { this.transferOk.set(false); this.error.set({ title: 'El pago por transferencia no está disponible ahora', detail: 'Paga con tarjeta o escríbenos por WhatsApp.' }); }
      else { this.handle(e); }
    } finally { this.creating.set(false); }
  }

  /** Crea el pedido (snapshot + reserva 30 min). Con Stripe, el pago se confirma en el Payment Element; simulado, va directo a confirmar. */
  async createOrder() {
    this.error.set(null); this.creating.set(true);
    try {
      const body = { comprador: this.buyer(), entrega: this.address(), lineas: this.cart.checkoutLines().map(l => ({ slug: l.id, cantidad: l.qty, precioEsperado: this.cart.unitPrice(l)! })), ...(this.cart.couponItems().length ? { cupones: this.cart.couponItems().map(c => c.codigo) } : {}) };
      const o = await this.api.createOrder(body);
      this.remember(o.folio); saveAddress(this.address());   // F14: la próxima cotización o compra la prellena
      // Bala 13: con Mercado Pago el comprador paga en su checkout y regresa a `/checkout/confirmando`. La URL se recuerda en esta pestaña
      // por si vuelve sin pagar; si la redirección no ocurre, queda el botón «Pagar con Mercado Pago».
      if (o.pago.modo === 'mercadopago' && o.pago.urlPago) { rememberPayUrl(o.folio, o.pago.urlPago); this.order.set(o); this.redirecting.set(true); this.goTo(o.pago.urlPago); return; }
      if (o.pago.modo === 'mercadopago-tarjeta') { this.order.set(o); return; }   // el formulario de tarjeta se monta en esta misma pantalla
      if (o.pago.modo === 'simulado' || !o.pago.clientSecret) { this.router.navigate(['/checkout/confirmando'], { queryParams: { folio: o.folio, c: this.f.correo.trim() } }); return; }
      this.order.set(o);
    } catch (e) { this.handle(e); } finally { this.creating.set(false); }
  }
  private async mountMercadoPago(o: OrderCreated) {
    this.mpMounting = true;
    try {
      const { mpPublicKey } = await (await fetch('/__config')).json() as { mpPublicKey?: string };
      if (!mpPublicKey) throw new Error('sin clave pública');
      const { mountCardBrick } = await import('./mercadopago');
      this.unmountMp = await mountCardBrick({ containerId: 'mpCardBrick', publicKey: mpPublicKey, amount: o.total, email: this.f.correo.trim().toLowerCase(),
        onReady: () => this.mpReady.set(true), onError: () => { /* el formulario muestra sus propios errores de captura */ }, onSubmit: card => this.payWithCard(o, card) });
    } catch { this.error.set({ title: 'No pudimos cargar el pago', detail: 'Recarga la página o escríbenos por WhatsApp para pagar por transferencia.' }); }
    finally { this.mpMounting = false; }
  }
  /** Manda el token de la tarjeta al backend. Aprobado o en proceso → `/checkout/confirmando`; rechazado → mensaje y el formulario sigue ahí. */
  async payWithCard(o: OrderCreated, card: CardPaymentRequest): Promise<boolean> {
    this.paying.set(true); this.error.set(null);
    try {
      const r = await this.api.payOrder(o.folio, card);
      if (r.pago === 'rechazado') { const { rejectionMessage } = await import('./mercadopago'); this.error.set(rejectionMessage(r.detalle)); return false; }
      this.router.navigate(['/checkout/confirmando'], { queryParams: { folio: o.folio, c: this.f.correo.trim() } });
      return true;
    } catch (e) {
      const st = (e as HttpErrorResponse).status;
      this.error.set(st === 409 ? { title: 'Tu pedido ya no está apartado', detail: 'Pasaron los 30 minutos o el pedido se canceló. No se hizo ningún cargo. Vuelve al carrito para crearlo de nuevo.' }
        : st === 429 ? { title: 'Demasiados intentos', detail: 'Espera un minuto y vuelve a intentar.' }
        : { title: 'No pudimos procesar el pago', detail: 'No se hizo ningún cargo. Intenta de nuevo en un momento o escríbenos por WhatsApp.' });
      return false;
    }
    finally { this.paying.set(false); }
  }
  private async mountStripe(host: HTMLElement, clientSecret: string) {
    try {
      const { stripePublishableKey } = await (await fetch('/__config')).json() as { stripePublishableKey: string };
      const { loadStripe } = await import('@stripe/stripe-js');
      this.stripe = await loadStripe(stripePublishableKey, { locale: 'es-419' });
      if (!this.stripe) throw new Error('stripe');
      this.elements = this.stripe.elements({ clientSecret, appearance: { theme: 'stripe', variables: { colorPrimary: '#0b2b55', borderRadius: '8px', fontFamily: 'inherit' } } });
      const pe = this.elements.create('payment', { layout: 'tabs' });
      pe.mount(host); pe.on('ready', () => this.stripeReady.set(true));
    } catch { this.error.set({ title: 'No pudimos cargar el pago', detail: 'Recarga la página o escríbenos por WhatsApp para pagar por transferencia.' }); }
  }
  /** Confirma en Stripe. Sin 3DS termina aquí; con 3DS, Stripe redirige a `return_url` y `/checkout/confirmando` cierra el pedido. */
  async confirmStripe() {
    const o = this.order(); if (!this.stripe || !this.elements || !o) return;
    this.paying.set(true); this.error.set(null);
    const returnUrl = `${location.origin}/checkout/confirmando?folio=${encodeURIComponent(o.folio)}&c=${encodeURIComponent(this.f.correo.trim())}`;
    const { error } = await this.stripe.confirmPayment({ elements: this.elements, confirmParams: { return_url: returnUrl }, redirect: 'if_required' });
    if (error) { this.paying.set(false); this.error.set({ title: error.type === 'card_error' ? 'Tu banco rechazó el pago' : 'No se pudo procesar el pago', detail: error.message ?? 'Prueba otra tarjeta o llama a tu banco para autorizar la compra en línea.' }); return; }
    this.router.navigate(['/checkout/confirmando'], { queryParams: { folio: o.folio, c: this.f.correo.trim() } });
  }
  private handle(e: unknown) {
    const err = e as HttpErrorResponse; const body = (err.error ?? {}) as OrderConflict & { message?: string };
    if (err.status === 409 && body.code === 'PRECIO_CAMBIO') { this.cart.applyPriceChanges(body.lineas ?? []); this.error.set({ title: 'Cambió el precio de un artículo', detail: 'Actualizamos el total con los precios de hoy. Revísalo y vuelve a continuar al pago.' }); return; }
    if (err.status === 409 && body.code === 'SIN_EXISTENCIA') { this.cart.shippingResult.set(null); this.error.set({ title: 'Ya no hay existencia suficiente', detail: 'Alguien apartó esa mercancía hace un momento. Ajusta la cantidad en el carrito o pide cotización de esa línea.' }); return; }
    if (err.status === 400 && body.code === 'COMPRA_MINIMA') { this.error.set({ title: 'Tu pedido no alcanza la compra mínima en línea', detail: body.message || 'Agrega productos o pide una cotización.' }); return; }
    if (err.status === 429) { this.error.set({ title: 'Demasiados intentos', detail: 'Espera un minuto y vuelve a intentar.' }); return; }
    this.error.set({ title: 'No pudimos crear el pedido', detail: body.message || 'Revisa tu conexión e intenta de nuevo. Si el problema sigue, escríbenos por WhatsApp.' });
  }
  private buyer(): OrderBuyer { return { nombre: this.f.nombre.trim(), correo: this.f.correo.trim().toLowerCase(), telefono: this.f.telefono.trim(), ...(this.f.empresa?.trim() ? { empresa: this.f.empresa.trim() } : {}) }; }
  private address(): OrderAddress { return { cp: this.f.cp.trim(), calle: this.f.calle.trim(), numeroExt: this.f.numeroExt.trim(), ...(this.f.numeroInt?.trim() ? { numeroInt: this.f.numeroInt.trim() } : {}), colonia: this.f.colonia.trim(), municipio: this.f.municipio.trim(), estado: this.f.estado, ...(this.f.referencias?.trim() ? { referencias: this.f.referencias.trim() } : {}) }; }
  private loadForm(): Form { if (!this.browser) return { ...EMPTY }; try { return { ...EMPTY, ...(loadAddress() ?? {}), ...(JSON.parse(sessionStorage.getItem('bsv.checkout') || '{}') as Partial<Form>), ...(sessionStorage.getItem('bsv.cp') && !JSON.parse(sessionStorage.getItem('bsv.checkout') || '{}').cp ? { cp: sessionStorage.getItem('bsv.cp')! } : {}) }; } catch { return { ...EMPTY }; } }
  private saveForm() { if (this.browser) sessionStorage.setItem('bsv.checkout', JSON.stringify(this.f)); }
  private remember(folio: string) { if (this.browser) sessionStorage.setItem('bsv.pedido', JSON.stringify({ folio, contacto: this.f.correo.trim() })); }
}
