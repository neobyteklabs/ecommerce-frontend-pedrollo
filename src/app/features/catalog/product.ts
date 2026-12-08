import { Component, inject, input, computed, signal, effect, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { ProductService, availLabel, mxn, specLine, cutsVisible } from '../../core/products';
import { seriesBySlug } from '../../core/resources';
import { CartService } from '../../core/cart';
import { ToastService } from '../../core/toast';
import { BRAND } from '../../core/brand';
import { SERIES, familyBySlug } from '../../core/catalog';
import { Icon, ImgSlot, ProductCard, Price, Qty, Alert, QuoteForm, PdfModal, ShippingEstimate } from '../../shared/ui';
import { Reveal } from '../../shared/directives/motion';
import { SpecRow, readableDescription, specSummary, specsFromDescription } from '../../core/specs';
import { Seo, productJsonLd } from '../../core/seo';
import { POLITICA } from '../../core/legal';
import { Analytics } from '../../core/analytics';
import { StorefrontApi, GallerySection, StoreDocument } from '../../core/api/storefront-api';
import { cardFromProduct, cardFromSummary, productFromApi } from '../../core/api/storefront-view';
import { fotoTecnicaUrl } from '../../core/api/foto-tecnica';

/** «850 KB», «1.2 MB»: el peso de un PDF para el comprador. */
export function pesoLegible(bytes: number): string { return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`; }

interface GalleryItem { slot: string; src: string | null; kind: 'catalog' | 'scene' | 'technical' | 'placeholder'; alt: string; caption: string; pending?: boolean; }

/** Ficha de producto. Galería por pestañas: Fotografía · Curvas de rendimiento · Componentes · Ficha técnica.
 *  Fotografía principal = foto oficial referencial de la serie (no verificada por modelo). Recortes técnicos tal cual
 *  vienen del paquete de la serie; los marcados "pendiente aprobacion" solo se ven en modo revisión. */
import { NotFound } from '../errors/not-found';
@Component({
  selector: 'bsv-product', imports: [RouterLink, Icon, ImgSlot, ProductCard, Price, Qty, Alert, Reveal, QuoteForm, PdfModal, ShippingEstimate, NotFound],
  host: { class: 'container block', 'data-page': 'Producto' },
  template: `
  @if (p(); as p) {
  @if (!publicable()) {
    <!-- El manifiesto lo conoce pero la tienda no lo tiene publicado: para el público no existe. Si la tienda no contestó, no se afirma eso. -->
    @if (apiDown()) { <section class="section"><bsv-alert kind="warning" title="No pudimos cargar este producto">La tienda no respondió. Intenta de nuevo en un momento.</bsv-alert></section> }
    @else { <bsv-not-found titulo="No encontramos ese producto" detalle="Puede que el modelo ya no esté publicado o que la dirección esté mal escrita. Búscalo por modelo o recorre el catálogo." /> }
  } @else {
  <nav aria-label="Migas de pan"><ol class="breadcrumb" data-component="Breadcrumb"><li><a routerLink="/">Inicio</a></li>@if (familiaConocida()) { <li><a [routerLink]="['/categoria', p.family]">{{ p.familyName }}</a></li> } @else { <li><a routerLink="/catalogo">Catálogo</a></li> }<li><a [routerLink]="['/serie', p.serie]">Serie {{ p.serieName }}</a></li><li aria-current="page">{{ p.model }}</li></ol></nav>
  @if (products.reviewMode()) { <bsv-alert kind="info" title="Modo revisión activo" style="margin-bottom:16px">Se muestran recursos pendientes de aprobación con etiqueta. Público no los ve. <a href="?revision=0">Salir</a></bsv-alert> }
  <div class="pdp">
    <div class="gallery" data-component="Gallery">
      <!-- F7: una pestaña sin contenido no se pinta (antes salía desactivada y la ficha parecía a medias); con una sola, sobra la barra. -->
      @if (pestanas().length > 1) { <div class="gallery-tabs" role="tablist" data-component="GalleryTabs">@for (t of pestanas(); track t.id) { <button role="tab" type="button" [attr.aria-selected]="t.id === gtab()" (click)="gtab.set(t.id); thumb.set(0)">{{ t.name }}@if (t.pending) { <span class="badge badge-warning no-dot" style="margin-left:6px">en revisión</span> }</button> }</div> }
      @let items = currentItems();
      @if (items[thumb()]; as cur) {
        <bsv-img-slot cls="main" [slot]="cur.slot" [src]="cur.src" [product]="cur.kind === 'catalog'" [scene]="cur.kind === 'scene'" [class.technical]="cur.kind === 'technical'" [eager]="true" [alt]="cur.alt" />
        <p class="xs muted" style="margin:4px 0 0">{{ cur.caption }}@if (cur.pending) { <span class="badge badge-warning no-dot" style="margin-left:6px">Pendiente de aprobación</span> }</p>
        @if (items.length > 1) { <div class="thumbs">@for (it of items; track it.slot; let i = $index) { <bsv-img-slot [slot]="it.slot" [src]="it.src" [product]="it.kind === 'catalog'" [scene]="it.kind === 'scene'" [class.technical]="it.kind === 'technical'" [class.is-active]="i === thumb()" tabindex="0" role="button" [attr.aria-label]="it.caption" (click)="thumb.set(i)" (keydown.enter)="thumb.set(i)" /> }</div> }
      } @else {
        <div class="img-slot technical" [attr.data-slot]="products.reviewMode() ? emptyTabLabel() : null" style="aspect-ratio:4/3"></div>
      }
      @if (docsDeLaPestana().length) {
        <ul class="docs" data-component="Documentos" style="list-style:none;margin:16px 0 0;padding:0;display:grid;gap:8px">
          @for (d of docsDeLaPestana(); track d.url) {
            <li class="row" style="gap:10px;align-items:center;padding:10px 12px;border:1px solid var(--color-border);border-radius:var(--radius-md)">
              <bsv-icon name="file" style="--icon:24px" />
              <span style="flex:1;min-width:0"><strong style="display:block;overflow-wrap:anywhere">{{ d.titulo }}</strong><span class="xs muted">PDF · {{ peso(d.bytes) }}</span></span>
              <button class="btn btn-secondary btn-sm" type="button" (click)="doc.set(d)">Ver</button>
              <a class="btn btn-ghost btn-sm" [href]="d.url" download>Descargar</a>
            </li> }
        </ul>
      }
    </div>
    <div class="stack">
      <div>
        <div class="row" style="margin-bottom:8px"><span class="model" style="color:var(--color-primary);font-size:var(--text-lg)">Pedrollo</span>
          @if (p.validated) { <span class="badge badge-success">Ficha 60 Hz validada</span> } @else if (products.reviewMode()) { <span class="badge badge-warning">Especificaciones pendientes</span> }
          @if (!p.enCrm && products.reviewMode()) { <span class="badge badge-neutral no-dot">No confirmado en CRM</span> }</div>
        <!-- El modelo es lo que la gente busca: va en el encabezado principal, con la serie y la familia debajo. -->
        <h1 style="font-size:var(--text-2xl)">{{ p.model }}<span style="display:block;font-size:var(--text-md);font-weight:500;color:var(--color-text-muted);letter-spacing:0;margin-top:4px">{{ p.name }}</span></h1>
        <p class="muted">{{ specLine(p) }} · Marca {{ brand.name }}@if (hasStory()) { · <a [routerLink]="['/serie', p.serie]">Conoce la serie {{ p.serieName }} ›</a> }</p>
      </div>
      <div class="buy-box" data-component="BuyBox">
        @if (remote.isLoading()) { <div class="price-block" aria-busy="true"><span class="main" style="font-size:var(--text-2xl)">Consultando precio…</span><span class="breakdown">Un momento.</span></div> }
        @else if (price() != null) { <bsv-price [total]="price()!" /> }
        @else { <div class="price-block"><span class="main" style="font-size:var(--text-2xl)">Precio por confirmar</span><span class="breakdown">Cotiza con un asesor y te confirmamos precio y entrega.</span>
          @if (apiDown()) { <span class="badge badge-warning no-dot" style="margin-top:6px">sin conexión con la tienda</span> }</div> }
        <div class="small" style="display:flex;gap:8px;align-items:center"><bsv-icon [name]="avail() === 'carrito' ? 'truck' : 'phone'" style="--icon:20px" /> {{ availLabel(avail(), availReason()) }}</div>
        @if (price() != null && avail() === 'carrito') {
          <div class="row-qty"><label class="label">Cantidad</label><bsv-qty [(value)]="qty" /></div>
          <button class="btn btn-primary btn-lg btn-block" type="button" [class.is-loading]="adding()" (click)="add()"><bsv-icon name="cart" style="--icon:20px" /> Agregar al carrito</button>
          <bsv-shipping-estimate [slug]="p.id" [qty]="qty()" />
        } @else if (quoting()) {
          <bsv-quote-form [slug]="p.id" [model]="p.model" [initialQty]="qty()" (cancel)="quoting.set(false)" />
        } @else {
          <button class="btn btn-primary btn-lg btn-block" type="button" (click)="quoting.set(true)"><bsv-icon name="mail" style="--icon:20px" /> Cotizar {{ p.model }}</button>
        }
        <a class="btn btn-ghost btn-block" [href]="'https://wa.me/525610631274?text=Hola, quiero cotizar ' + p.model"><bsv-icon name="phone" style="--icon:20px" /> ¿Compra por volumen? Habla con un asesor</a>
        <!-- F9: por qué comprar aquí, junto al botón. Cada línea sale de lo que la tienda ya cumple (POLITICA y términos); nada prometido de más. -->
        <ul class="confianza" data-component="Confianza">
          <li><bsv-icon name="shield" /><span><strong>Garantía de fábrica Pedrollo</strong><span>Somos distribuidor autorizado y te apoyamos a tramitarla.</span></span></li>
          <li><bsv-icon name="lock" /><span><strong>Pago seguro con {{ brand.vendedor.pasarela }}</strong><span>No vemos ni guardamos los datos de tu tarjeta.</span></span></li>
          <li><bsv-icon name="receipt" /><span><strong>Factura CFDI 4.0</strong><span>La pides con tu número de pedido.</span></span></li>
          <li><bsv-icon name="rotate" /><span><strong>{{ politica.devolucion.plazoDias }} días para devolver</strong><span>Equipo sin instalar y en su empaque. <a routerLink="/terminos" fragment="devoluciones">Ver condiciones</a></span></span></li>
          <li><bsv-icon name="truck" /><span><strong>Envío asegurado a todo México</strong><span>Costo y tiempo de entrega, antes de pagar.</span></span></li>
        </ul>
      </div>
    </div>
  </div>

  @if (doc(); as d) { <bsv-pdf-modal [titulo]="d.titulo" [url]="d.url" (cerrar)="doc.set(null)" /> }

  <section class="section" style="padding-top:32px">
    <div class="grid md-grid-2" style="gap:32px">
      <div bsvReveal><h3>Ficha técnica · 60 Hz · México</h3>
        @if (descripcion(); as d) { <p class="small" style="margin:0 0 12px;max-width:62ch" data-component="Descripcion">{{ d }}</p> }
        <!-- Una sola tabla para todos: lo que dice el catálogo de ESTE modelo (su descripción) y, donde no alcanza, la ficha 60 Hz.
             Una fila sin dato no sale: «—» en media tabla solo dice que no sabemos. -->
        <table class="spec-table" data-component="SpecTable"><tbody>
          <tr><th scope="row">Modelo</th><td class="mono">{{ p.model }}</td></tr>
          <tr><th scope="row">Serie</th><td>{{ p.serieName }}</td></tr>
          @for (r of specs(); track r.id) { <tr [attr.data-spec]="r.id"><th scope="row">{{ r.label }}</th><td>{{ r.value }}</td></tr> }
          @if (p.validated && cutsOk() && pestanas().length > 1) { <tr><th scope="row">Curvas y tablas</th><td>Pestañas "Curvas de rendimiento" y "Ficha técnica" (página {{ p.cuts?.pdf_pagina_curva }} del PDF)</td></tr> }
        </tbody></table>
        @if (!p.validated && products.reviewMode()) { <bsv-alert kind="warning" title="Especificaciones pendientes">{{ p.nota || 'Modelo no localizado en la ficha técnica 60 Hz del banco.' }}</bsv-alert> }
        @if (p.nota && p.validated) { <p class="small muted" style="margin-top:8px">{{ p.nota }}</p> }
      </div>
      <div class="stack" bsvReveal [revealIndex]="1">
        @if (ficha() || otherPdfs().length || products.reviewMode()) { <div><h3>Descargas</h3><div class="stack-sm">
          @if (ficha(); as fic) { <a class="download" [href]="fic" target="_blank" rel="noopener" data-component="DownloadCard"><bsv-icon name="file" style="--icon:28px" /><div><strong>Ficha técnica {{ p.serieName }} · 60 Hz</strong><span>PDF · español · México · original sin modificar</span></div><bsv-icon name="download" style="margin-left:auto" /></a> }
          @else if (products.reviewMode()) { <div class="download" style="opacity:.7"><bsv-icon name="file" style="--icon:28px" /><div><strong>Ficha técnica 60 Hz</strong><span>Sin ficha en el banco</span></div></div> }
          @for (o of otherPdfs(); track o) { <a class="download" [href]="o" target="_blank" rel="noopener"><bsv-icon name="file" style="--icon:28px" /><div><strong>{{ o.split('/').pop() }}</strong><span>PDF</span></div><bsv-icon name="download" style="margin-left:auto" /></a> }
        </div></div> }
        <p class="xs muted">Imagen ilustrativa de la serie {{ p.serieName }}. Curvas y dimensiones: tomadas de la ficha técnica 60 Hz del fabricante.</p>
      </div>
    </div>
  </section>

  <section class="section" style="padding-top:0" data-component="Section/Relacionados">
    <div class="section-title" bsvReveal><h2>Otros modelos de la serie</h2></div>
    <div class="product-grid">@for (r of related(); track r.id; let i = $index) { <bsv-product-card [p]="r" bsvReveal="scale" [revealIndex]="i" /> }</div>
  </section>
  }
  } @else if (remote.isLoading()) {
  <section class="section" aria-busy="true"><p class="muted">Cargando producto…</p></section>
  } @else if (apiDown()) {
  <!-- La tienda no contestó: no es un «no existe» (un 404 aquí haría que un buscador diera de baja el producto por una caída). -->
  <section class="section"><bsv-alert kind="warning" title="No pudimos cargar este producto">La tienda no respondió. Intenta de nuevo en un momento o <a href="https://wa.me/525610631274" target="_blank" rel="noopener">pide una cotización</a>.</bsv-alert></section>
  } @else {
  <bsv-not-found titulo="No encontramos ese producto" detalle="Puede que el modelo ya no esté publicado o que la dirección esté mal escrita. Búscalo por modelo o recorre el catálogo." />
  }`,
})
export class ProductPage {
  id = input.required<string>();
  products = inject(ProductService); private cart = inject(CartService); toast = inject(ToastService); brand = inject(BRAND);
  /** Del manifiesto local si lo conoce; si no, de la API de tienda (todo producto publicado tiene ficha, no solo la muestra del manifiesto). */
  /** El producto: el del manifiesto local o, si no está, el que arma la API. Si el local no trae foto de su serie, toma la del catálogo. */
  p = computed(() => {
    const api = this.remote.hasValue() ? this.remote.value() : null; const local = this.products.byId(this.id());
    if (!local) return api ? productFromApi(api) : undefined;
    return local.catalog || !api ? local : { ...local, catalog: fotoTecnicaUrl(api.imageKey) };
  });
  /** Manda la tienda viva: si el back-office lo tiene publicado, se muestra aunque el manifiesto local (una foto de cuando se generó) lo
   *  marque «no confirmado». Mientras la API carga no se pinta el aviso, para que no parpadee. */
  publicable = computed(() => { const p = this.p(); return !!p && (this.products.isPublishable(p) || this.remote.isLoading() || (this.remote.hasValue() && !!this.remote.value())); });
  /** El precio viene de la API de tienda (bala 1). Nunca se cae a la demo local: un fallback silencioso escondería que la bala falló. */
  private api = inject(StorefrontApi);
  remote = this.api.product(() => this.id());
  /** «Otros modelos de la serie» sale de la API (precio y disponibilidad reales). El manifiesto local solo es el respaldo si la API no contesta:
   *  sus tarjetas no traen precio y todas decían «Precio por confirmar», aunque el producto lo tuviera. */
  private relatedRes = this.api.products(() => { const s = this.p()?.serie; return s ? { serie: s, orden: 'precio-asc', size: 5 } : undefined; });
  related = computed(() => this.relatedRes.hasValue()
    ? this.relatedRes.value().content.filter(x => x.slug !== this.id()).slice(0, 4).map(cardFromSummary)
    : this.relatedRes.isLoading() ? [] : this.products.related(this.id()).map(cardFromProduct));
  /** `hasValue()` primero: en Angular 22 leer `value()` de un resource en error lanza ResourceValueError y rompe el render. */
  price = computed(() => this.remote.hasValue() ? (this.remote.value()?.price?.amount ?? null) : null);
  /** Error distinto de 404 (slug no publicado): el back-office o el proxy no contestaron. */
  apiDown = computed(() => { const e = this.remote.error() as { status?: number } | undefined; return !!e && e.status !== 404; });
  /** Disponibilidad real (bala 4): `carrito` o `cotizar`; sin respuesta, se muestra «por confirmar» y se ofrece cotizar. */
  avail = computed(() => this.remote.hasValue() ? (this.remote.value()?.availability?.state ?? null) : null);
  availReason = computed(() => this.remote.hasValue() ? (this.remote.value()?.availability?.reason ?? null) : null);
  quoting = signal(false);
  hasStory = computed(() => !!SERIES[this.p()?.serie ?? '']);
  series = computed(() => seriesBySlug(this.p()?.serie ?? ''));
  /** Ficha 60 Hz del producto: la del modelo en el manifiesto; si el producto no está en él, la de su serie. */
  ficha = computed(() => this.p()?.technical ?? this.series()?.tecnico.ficha_60hz ?? null);
  otherPdfs = computed(() => (this.series()?.tecnico.otros_pdf ?? []).filter(o => o !== this.ficha()));
  cutsOk = computed(() => cutsVisible(this.p()?.cuts, this.products.reviewMode()));
  gtab = linkedSignal<string, string>({ source: () => this.id(), computation: () => 'foto' });
  thumb = linkedSignal<string, number>({ source: () => this.gtab(), computation: () => 0 });

  /** Pestañas de galería. Cada recurso lleva su procedencia en el pie. */
  galleryTabs = computed(() => {
    const p = this.p(); if (!p) return [];
    const c = p.cuts; const rev = this.products.reviewMode(); const ok = cutsVisible(c, rev); const pend = !!c && !c.aprobado;
    const shared = this.series()?.tecnico.recortes?.compartidos ?? {};
    const foto: GalleryItem[] = [];
    // Bala 11/12: las imágenes estilizadas de la tienda (admin) van PRIMERO en la pestaña de su sección; lo del catálogo, después.
    const tienda = (sec: GallerySection, kind: 'scene' | 'technical'): GalleryItem[] => (this.remote.hasValue() ? this.remote.value()?.imagenes ?? [] : [])
      .map((im, i) => ({ im, i })).filter(x => (x.im.seccion ?? 'foto') === sec)
      .map(({ im, i }) => ({ slot: `tienda-${p.id}-${i}`, src: im.url, kind, alt: im.alt || `${p.model}, imagen de tienda`, caption: 'Imagen de tienda' }));
    foto.push(...tienda('foto', 'scene'));
    if (c?.foto_modelo && c.foto_modelo_verificada) foto.push({ slot: `foto-${p.id}`, src: c.foto_modelo, kind: 'catalog', alt: `${p.model}, fotografía verificada`, caption: 'Fotografía verificada del modelo.' });
    if (p.catalog || rev) foto.push({ slot: `catalog-${p.serie} · foto oficial referencial pendiente`, src: p.catalog, kind: 'catalog', alt: `Bomba Pedrollo ${p.model}, serie ${p.serieName}`, caption: p.catalog ? 'Imagen ilustrativa de la serie.' : 'Placeholder: imagen referencial pendiente.' });
    p.gallery.forEach((g, i) => foto.push({ slot: `serie-${p.serie}-${i === 0 ? 'hero' : 'banner'}`, src: g, kind: 'scene', alt: `Serie ${p.serieName}, imagen comercial`, caption: 'Imagen comercial representativa de la serie.' }));
    // Paquetes multimedia de familia (catálogo 1:1 + detalles macro). Publicables solo si están aprobados; en revisión, etiquetados.
    for (const mm of this.series()?.comercial.multimedia ?? []) {
      if (!(mm.aprobado || rev)) continue;
      const pendMM = !mm.aprobado;
      for (const a of mm.catalogo) foto.push({ slot: `mm-catalogo-${p.serie}`, src: a.path, kind: 'catalog', alt: `Serie ${p.serieName}, catálogo 1:1 (referencia de familia)`, caption: 'Imagen ilustrativa de la serie.', pending: pendMM });
      for (const a of mm.macro) foto.push({ slot: `mm-macro-${p.serie}-${a.etiqueta}`, src: a.path, kind: 'catalog', alt: `${a.etiqueta}, detalle de la serie ${p.serieName}`, caption: `Detalle de la serie · ${a.etiqueta}.`, pending: pendMM });
    }
    // Con al menos una imagen de tienda en `foto` ya hay fotografía del modelo: el mosaico «pendiente» no se pinta.
    if (rev && !(c?.foto_modelo && c.foto_modelo_verificada) && !foto.some(x => x.slot.startsWith('tienda-'))) foto.push({ slot: `foto-${p.id} · fotografía original del modelo · pendiente`, src: null, kind: 'placeholder', alt: '', caption: 'Placeholder: fotografía original específica del modelo, pendiente.' });
    const curvas: GalleryItem[] = [...tienda('curvas', 'technical'), ...(ok ? ([
      { slot: `curva-${p.id}`, src: c!.curva, kind: 'technical' as const, alt: `Curvas de rendimiento ${p.model}`, caption: `Curvas H-Q, NPSH y P2 · ficha 60 Hz, página ${c!.pdf_pagina_curva ?? '—'} · recorte fiel del PDF. La gráfica incluye las variantes de su grupo; consultar la etiqueta ${p.model}.`, pending: pend },
      { slot: `tabla-${p.id}`, src: c!.tabla_prestaciones, kind: 'technical' as const, alt: `Tabla de prestaciones ${p.model}`, caption: 'Tabla de prestaciones HS = 0 m · ficha 60 Hz · recorte fiel del PDF.', pending: pend },
    ] as GalleryItem[]).filter(x => x.src) : [])];
    const comp: GalleryItem[] = [...tienda('componentes', 'technical'), ...(ok ? [['despiece', 'Despiece y materiales'], ['caracteristicas', 'Características constructivas'], ['dimensiones', 'Dimensiones y pesos']].filter(([k]) => shared[k]?.path).map(([k, n]) => ({ slot: `${k}-${p.serie}`, src: shared[k].path, kind: 'technical' as const, alt: `${n} serie ${p.serieName}`, caption: `${n} · común a la serie ${p.serieName} · ficha 60 Hz, página ${shared[k].pdf_page ?? '—'} · recorte fiel del PDF.`, pending: pend })) : [])];
    const ficha: GalleryItem[] = [...tienda('ficha', 'technical'), ...(ok && c!.tabla_consumos ? [{ slot: `consumos-${p.id}`, src: c!.tabla_consumos, kind: 'technical' as const, alt: `Consumos eléctricos ${p.model}`, caption: 'Tensiones y consumos (A) · ficha 60 Hz · recorte fiel del PDF.', pending: pend }] : [])];
    // Lote global de revisión: páginas completas del PDF, solo en modo revisión y solo si no hay recortes de serie visibles.
    if (rev && !ok) {
      for (const rv of this.series()?.tecnico.revision ?? []) {
        if (rv.publicable === false || rv.estado_tecnico !== 'pendiente_revision') { /* pendiente: se muestra etiquetado */ }
        if (rv.preview_prestaciones) curvas.push({ slot: `revision-prestaciones-${rv.slug}`, src: rv.preview_prestaciones, kind: 'technical', alt: `Página de prestaciones ${rv.nombre}`, caption: `VISTA PRELIMINAR DE REVISIÓN · ${rv.pdf_60hz} · página ${rv.pagina_prestaciones}: primera página de prestaciones detectada. No es la curva específica de ${p.model}; elegir la página correcta antes de aprobar.`, pending: true });
        if (rv.preview_componentes) comp.push({ slot: `revision-componentes-${rv.slug}`, src: rv.preview_componentes, kind: 'technical', alt: `Página de componentes ${rv.nombre}`, caption: `VISTA PRELIMINAR DE REVISIÓN · ${rv.pdf_60hz} · página ${rv.pagina_componentes}: página identificada como características constructivas (sin modificar). ${rv.observaciones || ''}`.trim(), pending: true });
      }
    }
    return [
      { id: 'foto', name: 'Fotografía', items: foto, pending: foto.some(x => x.pending) },
      { id: 'curvas', name: 'Curvas de rendimiento', items: curvas, pending: curvas.some(x => x.pending) },
      { id: 'componentes', name: 'Componentes', items: comp, pending: comp.some(x => x.pending) },
      { id: 'ficha', name: 'Ficha técnica', items: ficha, pending: ok && pend },
    ];
  });
  /** Las pestañas que se pintan: «Fotografía» siempre; las demás, solo con imágenes o documentos (en modo revisión, todas). */
  pestanas = computed(() => this.galleryTabs().filter(t => t.id === 'foto' || t.items.length > 0 || this.docsDe(t.id).length > 0 || this.products.reviewMode()));
  /** Bala 12: a qué pestaña de la ficha pertenece cada tipo de documento. */
  private static TAB: Record<string, string> = { curvas: 'curvas', despiece: 'componentes' };
  /** Los documentos del producto que corresponden a la pestaña activa (curvas → Curvas, despiece → Componentes, el resto → Ficha técnica). */
  docsDe(tab: string): StoreDocument[] { return (this.remote.hasValue() ? this.remote.value()?.documentos ?? [] : []).filter(d => (ProductPage.TAB[d.tipo] ?? 'ficha') === tab); }
  docsDeLaPestana = computed<StoreDocument[]>(() => this.docsDe(this.gtab()));
  doc = signal<StoreDocument | null>(null);
  /** La imagen de tienda que representa al producto en el carrito: la primera de «foto» (la misma que la tarjeta). */
  /** Un producto con la familia mal capturada no enlaza a una categoría que no existe (404): su miga de pan lleva al catálogo. */
  familiaConocida = computed(() => !!familyBySlug(this.p()?.family ?? ''));
  /** La miniatura del carrito: la imagen de tienda y, si no hay, la foto de la serie que muestra esta ficha. Se guarda en la línea porque
   *  un producto publicado después de generar la lista local no tiene de dónde sacarla en el carrito. */
  private primeraFoto = () => (this.remote.hasValue() ? this.remote.value()?.imagenes ?? [] : []).find(i => (i.seccion ?? 'foto') === 'foto')?.url ?? null;
  peso = pesoLegible;
  currentItems = computed(() => this.galleryTabs().find(t => t.id === this.gtab())?.items ?? []);
  emptyTabLabel = computed(() => { const c = this.p()?.cuts; const lote = (this.series()?.tecnico.revision ?? []).length > 0; return (c && !c.aprobado) || lote ? (this.products.reviewMode() ? 'sin vista preliminar en el lote para esta pestaña' : 'recurso técnico en revisión · pendiente de aprobación') : 'recurso técnico pendiente'; });

  qty = signal(1); adding = signal(false); politica = POLITICA; private analytics = inject(Analytics);
  mxn = mxn; availLabel = availLabel; specLine = specLine;
  private title = inject(Title);
  /** La descripción del catálogo de este modelo (llega con el precio). */
  descripcion = computed(() => readableDescription(this.remote.hasValue() ? this.remote.value()?.description : null));
  /**
   * Las filas técnicas: primero lo que dice el catálogo de este modelo; lo que ahí falte y la ficha 60 Hz sí validó (potencia en kW,
   * fase, tensiones) se completa del manifiesto. La frecuencia siempre va: toda la tienda es 60 Hz.
   */
  specs = computed<SpecRow[]>(() => {
    const p = this.p(); if (!p) { return []; }
    const rows = specsFromDescription(this.remote.hasValue() ? this.remote.value()?.description : null);
    const has = (id: SpecRow['id']) => rows.some(r => r.id === id);
    if (p.validated) {
      if (!has('hp') && p.hp != null) { rows.unshift({ id: 'hp', label: 'Potencia', value: `${p.hp} HP` }); }
      if (!has('fase') && p.phase) { rows.push({ id: 'fase', label: 'Fase', value: p.phase }); }
      if (!has('voltaje') && p.voltages.length) { rows.push({ id: 'voltaje', label: 'Tensión', value: p.voltages.join(' / ') }); }
      const hp = rows.find(r => r.id === 'hp'); if (hp && p.kw != null && !hp.value.includes('kW')) { hp.value += ` · ${p.kw} kW`; }
    }
    // La frecuencia va en todo lo que lleva motor (toda la tienda es 60 Hz); un sello o una membrana no tienen frecuencia.
    const f = rows.find(r => r.id === 'frecuencia');
    if (f) { f.value += ' · México'; } else if (has('hp') || has('voltaje') || rows.some(r => r.id === 'hp')) { rows.push({ id: 'frecuencia', label: 'Frecuencia', value: '60 Hz · México' }); }
    const orden: SpecRow['id'][] = ['hp', 'fase', 'voltaje', 'frecuencia', 'etapas', 'altura', 'caudal', 'succion', 'descarga', 'solidos', 'capacidad'];
    return rows.sort((a, b) => orden.indexOf(a.id) - orden.indexOf(b.id));
  });
  private seo = inject(Seo);
  /** Título, descripción, foto y datos estructurados de la ficha: lo que Google y WhatsApp muestran de este modelo. */
  private _t = effect(() => {
    const p = this.p(); if (!p || !this.publicable()) { return; }
    this.title.setTitle(`Pedrollo ${p.model} · ${p.name} · Precio y ficha técnica`);
    const precio = this.price(), enExistencia = this.avail() === 'carrito';
    // Lo esencial del modelo —potencia, tensión, hasta qué altura y caudal—, del catálogo; si no lo trae, lo de la ficha 60 Hz.
    const datos = specSummary(this.specs()) || [p.hp ? `${p.hp} HP` : '', p.phase ?? '', p.voltages.length ? `${p.voltages.join('/')} V` : ''].filter(Boolean).join(', ');
    // «Bomba» solo si lo es: un sello, una membrana o un tablero no llevan potencia.
    const description = `${this.specs().some(r => r.id === 'hp') ? 'Bomba Pedrollo' : 'Pedrollo'} ${p.model}, ${p.name}${datos ? ` (${datos})` : ''}. `
      + (precio != null ? `Precio ${mxn(precio)} MXN con IVA, ${enExistencia ? 'en existencia' : 'sobre pedido'}. ` : 'Cotízala con un asesor. ')
      + 'Ficha técnica, factura y envío a todo México. Distribuidor autorizado.';
    const foto = this.galleryTabs().find(t => t.id === 'foto')?.items.find(i => !!i.src)?.src ?? null;
    const path = `/producto/${p.id}`;
    this.seo.set({ path, description, image: foto, type: 'product',
      jsonLd: productJsonLd({ path, model: p.model, name: p.name, description, image: foto, price: precio, inStock: enExistencia, seller: this.brand.vendedor.nombreComercial, returnDays: POLITICA.devolucion.plazoDias }) });
  });
  add() { this.adding.set(true); setTimeout(() => { this.adding.set(false); const p = this.p(); if (!p) { return; }
    // El aviso dice lo que pasó de verdad: antes anunciaba «agregado» aunque el carrito hubiera rechazado la línea.
    if (this.cart.add(this.id(), this.qty(), this.price(), this.primeraFoto() ?? p.catalog, { model: p.model, name: p.name })) { this.toast.show(p.model + ' agregado al carrito', 'success', { href: '/carrito', label: 'Ver carrito' }); this.analytics.addToCart({ id: this.id(), model: p.model, price: this.price(), quantity: this.qty() }); }
    else { this.toast.show('No pudimos agregar ' + p.model + ' al carrito. Intenta de nuevo.', 'danger'); } }, 600); }
}
