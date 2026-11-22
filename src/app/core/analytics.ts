import { DOCUMENT, Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/** Lo que el servidor publica en `/__config` para medir: vacío = la tienda no carga nada de Google. */
export interface AnalyticsConfig { ga4Id?: string | null; adsId?: string | null; adsCompraLabel?: string | null }
export interface AnalyticsItem { id: string; model: string; price?: number | null; quantity?: number }

type Gtag = (...args: unknown[]) => void;
const ID_GA4 = /^G-[A-Z0-9]{4,20}$/, ID_ADS = /^AW-\d{6,15}$/, LABEL = /^[A-Za-z0-9_-]{4,40}$/;

/** Los identificadores, solo si tienen la forma que da Google: un valor mal pegado en la configuración no llega a la página. */
export function cleanConfig(c: AnalyticsConfig | null | undefined): Required<AnalyticsConfig> {
  const ok = (v: string | null | undefined, re: RegExp) => (v && re.test(v.trim()) ? v.trim() : null);
  return { ga4Id: ok(c?.ga4Id, ID_GA4), adsId: ok(c?.adsId, ID_ADS), adsCompraLabel: ok(c?.adsCompraLabel, LABEL) };
}

/** El evento de contacto que corresponde a un enlace: WhatsApp o teléfono; `null` para cualquier otro. */
export function contactEvent(href: string | null | undefined): 'contacto_whatsapp' | 'contacto_telefono' | null {
  if (!href) { return null; }
  if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(href)) { return 'contacto_whatsapp'; }
  return /^tel:/i.test(href) ? 'contacto_telefono' : null;
}

const item = (i: AnalyticsItem) => ({ item_id: i.id, item_name: `Pedrollo ${i.model}`, item_brand: 'Pedrollo', ...(i.price != null ? { price: i.price } : {}), quantity: i.quantity ?? 1 });
const value = (items: AnalyticsItem[]) => Math.round(items.reduce((s, i) => s + (i.price ?? 0) * (i.quantity ?? 1), 0) * 100) / 100;

/**
 * Medición de la tienda (F14 del plan de noviembre): Google Analytics 4 y la etiqueta de Google Ads.
 *
 * Apagada por omisión: sin `GA4_ID` ni `GOOGLE_ADS_ID` en el servidor no se carga ningún script ni se manda nada. Con ellos,
 * registra los eventos estándar de comercio (agregar al carrito, iniciar pago, compra con su valor) y los contactos por WhatsApp
 * y teléfono. No se envían correos, teléfonos ni direcciones: solo modelos, cantidades e importes.
 */
@Injectable({ providedIn: 'root' })
export class Analytics {
  private doc = inject(DOCUMENT); private browser = isPlatformBrowser(inject(PLATFORM_ID));
  private gtag: Gtag | null = null; private cfg = cleanConfig(null); private started = false;

  /** Una vez, al arrancar la página en el navegador. */
  async start(load: () => Promise<AnalyticsConfig> = async () => (await fetch('/__config')).json()) {
    if (!this.browser || this.started) { return; }
    this.started = true;
    try { this.cfg = cleanConfig(await load()); } catch { return; }
    const first = this.cfg.ga4Id ?? this.cfg.adsId;
    if (!first) { return; }
    const w = this.doc.defaultView as unknown as { dataLayer?: unknown[]; gtag?: Gtag };
    w.dataLayer = w.dataLayer ?? [];
    // gtag espera el objeto `arguments`, no un arreglo: por eso la función clásica.
    const gtag: Gtag = function () { w.dataLayer!.push(arguments); } as Gtag;   // eslint-disable-line prefer-rest-params
    w.gtag = gtag; this.gtag = gtag;
    const s = this.doc.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(first); this.doc.head.appendChild(s);
    gtag('js', new Date());
    if (this.cfg.ga4Id) { gtag('config', this.cfg.ga4Id); }
    if (this.cfg.adsId) { gtag('config', this.cfg.adsId); }
    this.doc.addEventListener('click', e => {
      const a = (e.target as Element | null)?.closest?.('a[href]'); const ev = contactEvent(a?.getAttribute('href'));
      if (ev) { gtag('event', ev, { pagina: this.doc.location?.pathname ?? '' }); }
    }, { capture: true, passive: true });
  }

  addToCart(i: AnalyticsItem) { this.gtag?.('event', 'add_to_cart', { currency: 'MXN', value: value([i]), items: [item(i)] }); }
  beginCheckout(items: AnalyticsItem[], total: number) { this.gtag?.('event', 'begin_checkout', { currency: 'MXN', value: total, items: items.map(item) }); }

  /** La compra se cuenta una vez por pedido: recargar la página de gracias no la duplica. */
  purchase(folio: string, total: number, items: AnalyticsItem[]) {
    if (!this.gtag || !folio) { return; }
    const key = 'bsv.medido.' + folio;
    try { if (this.doc.defaultView?.localStorage.getItem(key)) { return; } this.doc.defaultView?.localStorage.setItem(key, '1'); } catch { /* sin almacenamiento: se manda igual; Google descarta el transaction_id repetido */ }
    this.gtag('event', 'purchase', { transaction_id: folio, currency: 'MXN', value: total, items: items.map(item) });
    if (this.cfg.adsId && this.cfg.adsCompraLabel) { this.gtag('event', 'conversion', { send_to: `${this.cfg.adsId}/${this.cfg.adsCompraLabel}`, transaction_id: folio, currency: 'MXN', value: total }); }
  }
}
