import { Seo } from '../../core/seo';
import { Component, inject, input, computed, signal, afterNextRender, PLATFORM_ID, DestroyRef, ElementRef, effect, linkedSignal } from '@angular/core';
import { isPlatformBrowser, LowerCasePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { SERIES } from '../../core/catalog';
import DESPIECES from '../../core/data/series-despiece.json';
import FICHAS from '../../core/data/series-ficha.json';
import { seriesBySlug, familyOfSeries } from '../../core/resources';
import { ProductService, cutsVisible } from '../../core/products';
import { StorefrontApi } from '../../core/api/storefront-api';
import { cardFromSummary } from '../../core/api/storefront-view';
import { Icon, ImgSlot, ProductCard } from '../../shared/ui';
import { Reveal, Spotlight, CountUp } from '../../shared/directives/motion';
import { InlineMedia } from '../../shared/directives/inline-media';

/** Página de serie. Con contenido narrativo (SERIES) se muestra el formato tipo Apple;
 *  sin él, un formato genérico construido solo con el manifiesto: foto oficial, ficha 60 Hz y modelos. */
import { NotFound } from '../errors/not-found';
interface Despiece { img: string; ancho: number; alto: number; piezas: { nombre: string; img: string; cajas: { x: number; y: number; w: number; h: number }[] }[]; aplicacion?: { img: string; tipo: string; pie: string }[]; pestanas?: { curvas?: Curva[]; modelos?: Modelos } }
interface Curva { nombre: string; img: string; ancho: number; alto: number }
interface Modelos { img: string; ancho: number; alto: number; nota?: string; items: { nombre: string; mm: number }[] }
interface Pestana { curvas?: Curva[]; modelos?: Modelos; imagen?: { img: string; clase: string; alt: string }; nota?: string }
interface Ficha { fuente: string; datos: { titulo: string; cifras: { k: string; v: string; n: string }[]; tabla?: { cols: string[]; filas: string[][] } }; aplicacion: { titulo: string; texto: string; puntos: string[]; instalacion?: string[] } }

@Component({
  selector: 'bsv-series', imports: [RouterLink, LowerCasePipe, Icon, ImgSlot, ProductCard, Reveal, Spotlight, CountUp, InlineMedia, NotFound],
  host: { 'data-page': 'Serie', class: 'block' },
  template: `
  @if (res(); as r) {
  <div class="sub-nav" data-component="ProductSubNav"><div class="container"><a class="name" href="#top">Serie {{ r.serie }}</a><nav>@for (s of sections(); track s.id) { <a [href]="'#' + s.id" [class.is-active]="active() === s.id">{{ s.name }}</a> }</nav>@if (products()[0]; as first) { <a class="btn" [routerLink]="['/producto', first.id]">Ver modelos</a> }</div></div>

  @if (c(); as c) {
  <section class="s-hero" id="top" data-component="SeriesHero">
    <bsv-img-slot [slot]="'serie-' + r.slug + '-hero · hero cinematográfico pendiente · 2560×1440'" [scene]="true" [eager]="true" [alt]="'Serie ' + r.serie + ', imagen representativa'" />
    @if (r.comercial.video; as vid) { <video class="hero-video" bsvInlineMedia [src]="vid" anchor=".s-hero" load="150vh" play="60vh" mode="play" [loop]="true" muted playsinline preload="none" aria-hidden="true"></video> }
    <div class="container copy-wrap"><div class="copy"><span class="kicker">{{ c.kicker }}</span><h1>{{ c.headline[0] }} <span class="grad">{{ c.headline[1] }}</span></h1><p class="sub">{{ c.sub }}</p><div class="row" style="margin-top:8px"><a class="btn-link" href="#detalle">Mira lo más destacado ›</a></div></div></div>
  </section>
  <div class="buy-pill" [class.is-shown]="pill()" data-component="BuyPill"><span><b>{{ r.n_productos_crm }} modelos</b> en catálogo BSV<small>Precios en MXN con IVA incluido</small></span><a class="btn" href="#comparar">Comparar</a></div>

  <section class="s-section" style="padding-top:var(--space-6)" data-component="Highlights"><div class="container"><div class="highlights">@for (h of c.highlights; track h) { <a href="#especificaciones">{{ h }}</a> }</div></div></section>

  <section class="s-section" id="detalle" style="padding-top:0" data-component="DetailTabs"><div class="container">
    <div class="s-head"><span class="eyebrow" bsvReveal>Vista general</span><h2 bsvReveal [revealIndex]="1">Mírala a detalle.</h2></div>
    <div class="detail-tabs" role="tablist">@for (t of c.tabs; track t.name; let i = $index) { <button role="tab" [attr.aria-selected]="i === tab()" (click)="tab.set(i)">{{ t.name }}</button> }</div>
    <div class="detail">@let t = c.tabs[tab()]; @let px = pestana(t.name);
      @if (px?.curvas; as cs) {
        <div class="pest curvas"><div class="pest-chips" role="tablist" aria-label="Hidráulica">@for (cv of cs; track cv.nombre; let k = $index) { <button type="button" role="tab" [attr.aria-selected]="k === curva()" (click)="curva.set(k)">{{ cv.nombre }}</button> }</div>
          @let cv = cs[curva()] ?? cs[0]; <img [src]="cv.img" [alt]="'Curvas de prestaciones ' + cv.nombre + ' a 60 Hz, de la ficha técnica Pedrollo'" [width]="cv.ancho" [height]="cv.alto" loading="lazy" decoding="async" draggable="false" /></div>
      } @else if (px?.modelos; as m) {
        <div class="pest modelos"><img [src]="m.img" [alt]="'Modelos de la ' + c.name + ' a escala: ' + nombresModelos()" [width]="m.ancho" [height]="m.alto" loading="lazy" decoding="async" draggable="false" />
          <ol [style.grid-template-columns]="'repeat(' + m.items.length + ', 1fr)'">@for (it of m.items; track it.nombre) { <li><b>{{ it.nombre }}</b><span>{{ it.mm }} mm</span></li> }</ol></div>
      } @else if (px?.imagen; as im) {
        <div class="pest" [class]="'pest ' + im.clase"><img [src]="im.img" [alt]="im.alt" loading="lazy" decoding="async" draggable="false" /></div>
      } @else { <bsv-img-slot [slot]="t.slot" [scene]="true" [alt]="t.name" /> }
      <p><b>{{ t.name }}.</b> {{ t.text }}@if (px?.nota; as nota) { <small class="pest-nota">{{ nota }}</small> }</p></div>
  </div></section>

  @if (c.perf.stats.length) {
  <section class="s-section light" id="rendimiento" data-component="Performance"><div class="container">
    <div class="s-head"><span class="eyebrow" bsvReveal>Rendimiento</span><h2 bsvReveal [revealIndex]="1">{{ c.perf.head }}</h2><p bsvReveal [revealIndex]="2">{{ c.perf.lead }}</p></div>
    <div class="stats">@for (s of c.perf.stats; track s.pre; let i = $index) { <div class="stat" bsvReveal [revealIndex]="i"><span class="pre">{{ s.pre }}</span><div class="big grad" bsvCountUp>{{ s.big }}</div><span class="post">{{ s.post }}</span><br /><span class="fn">{{ s.fn }}</span></div> }</div>
    @if (products$.reviewMode()) { <bsv-img-slot [slot]="'curva-' + r.slug + ' · curvas H-Q de la ficha 60 Hz · pendiente de recortar del PDF'" style="margin-top:var(--space-7);aspect-ratio:16/7;min-height:0;width:100%" bsvReveal /> }
    <p class="muted small" style="margin-top:12px">Curvas de prestaciones HS = 0 m, tolerancia según EN ISO 9906 Grado 3B. @if (r.tecnico.ficha_60hz) { <a [href]="r.tecnico.ficha_60hz" target="_blank" rel="noopener">Abrir ficha técnica 60 Hz (PDF)</a> }</p>
  </div></section>
  }

  @if (c.eng.tiles.length) {
  <section class="s-section" id="ingenieria" data-component="EngineeringBento"><div class="container">
    <div class="s-head"><span class="eyebrow" bsvReveal>Ingeniería</span><h2 bsvReveal [revealIndex]="1">{{ c.eng.head }}</h2><p bsvReveal [revealIndex]="2">{{ c.eng.lead }}</p></div>
    @if (despiece(); as d) {
    <div class="despiece" bsvReveal><div class="lienzo" [style.aspect-ratio]="d.ancho + ' / ' + d.alto">
      <img [src]="d.img" [alt]="'Despiece de la ' + c.name + ': ' + nombresPiezas()" loading="lazy" decoding="async" draggable="false" />
      @for (p of d.piezas; track p.nombre) { @for (b of p.cajas; track $index) {
        <span class="caja" [class.on]="pieza() === p.nombre" [style.left.%]="b.x * 100" [style.top.%]="b.y * 100" [style.width.%]="b.w * 100" [style.height.%]="b.h * 100" (mouseenter)="pieza.set(p.nombre)" (mouseleave)="pieza.set(null)"></span> } }
    </div></div>
    }
    <div class="bento">@for (tl of tiles(); track tl.title; let i = $index) {
      <div class="tile" [class]="'tile w' + tl.w + (tl.tone ? ' ' + tl.tone : '') + (piezaDe(tl.eyebrow) ? ' con-pieza' : '') + (pieza() && pieza() === piezaDe(tl.eyebrow)?.nombre ? ' on' : '')" bsvSpotlight bsvReveal="scale" [revealIndex]="i" (mouseenter)="pieza.set(piezaDe(tl.eyebrow)?.nombre ?? null)" (mouseleave)="pieza.set(null)"><span class="eyebrow">{{ tl.eyebrow }}</span><h3>{{ tl.title }}</h3><p>{{ tl.text }}</p>@if (piezaDe(tl.eyebrow); as p) { <img class="pieza" [src]="p.img" [alt]="tl.eyebrow + ' de la ' + c.name + ', ' + tl.title" loading="lazy" decoding="async" draggable="false" /> } @else if (tl.slot) { <bsv-img-slot [slot]="tl.slot" /> }</div> }</div>
    @if (ficha(); as f) {
    <div class="ficha-datos" bsvReveal>
      <div class="fd-head"><span class="eyebrow">Datos</span><h3>{{ f.datos.titulo }}</h3></div>
      <dl class="cifras">@for (x of f.datos.cifras; track x.k) { <div><dt>{{ x.k }}</dt><dd>{{ x.v }}</dd><small>{{ x.n }}</small></div> }</dl>
      @if (f.datos.tabla; as t) { <div class="fd-tabla"><table><thead><tr>@for (h of t.cols; track h) { <th>{{ h }}</th> }</tr></thead><tbody>@for (row of t.filas; track row[0]) { <tr>@for (v of row; track $index) { <td>{{ v }}</td> }</tr> }</tbody></table></div> }
      <p class="fd-fuente">{{ f.fuente }} @if (r.tecnico.ficha_60hz) { <a [href]="r.tecnico.ficha_60hz" target="_blank" rel="noopener">Abrir la ficha (PDF)</a> }</p>
    </div>
    <div class="aplicacion" bsvReveal>
      <div class="ap-texto"><span class="eyebrow">Aplicación</span><h3>{{ f.aplicacion.titulo }}</h3><p>{{ f.aplicacion.texto }}</p>
        <ul>@for (p of f.aplicacion.puntos; track p) { <li>{{ p }}</li> }</ul>
        @if (f.aplicacion.instalacion?.length) { <h4>En una instalación típica</h4><p class="ap-inst">{{ f.aplicacion.instalacion!.join(' · ') }}</p> }</div>
      @if (despiece()?.aplicacion; as imgs) { <div class="ap-imgs">@for (im of imgs; track im.img) { <figure [class]="im.tipo"><img [src]="im.img" [alt]="im.pie + ' · ' + c.name" loading="lazy" decoding="async" draggable="false" /><figcaption>{{ im.pie }}</figcaption></figure> }</div> }
    </div>
    }
  </div></section>
  }
  } @else {
  <section class="s-hero" id="top" data-component="SeriesHero">
    <bsv-img-slot [slot]="'serie-' + r.slug + '-hero · hero cinematográfico pendiente · 2560×1440'" [scene]="true" [eager]="true" [alt]="'Serie ' + r.serie + ', imagen representativa'" />
    <div class="container copy-wrap"><div class="copy"><span class="kicker">Serie {{ r.serie }} · {{ fam()?.nombre | lowercase }}</span><h1>Serie <span class="grad">{{ r.serie }}</span></h1><p class="sub">{{ r.n_productos_crm }} modelos en el catálogo BSV. Especificaciones tomadas de la ficha técnica 60 Hz.</p></div></div>
  </section>
  <div class="buy-pill" [class.is-shown]="pill()" data-component="BuyPill"><span><b>{{ r.n_productos_crm }} modelos</b> en catálogo BSV<small>Precios en MXN con IVA incluido</small></span><a class="btn" href="#comparar">Ver modelos</a></div>
  <section class="s-section light" id="detalle" data-component="SeriesOfficial"><div class="container">
    <div class="detail"><bsv-img-slot [slot]="'catalog-' + r.slug + ' · foto oficial de la serie pendiente'" [product]="true" [alt]="'Serie ' + r.serie + ', foto oficial'" style="background:#fff" bsvReveal="scale" />
      <div bsvReveal [revealIndex]="1"><span class="eyebrow">Recurso técnico</span><h2 style="margin-top:8px">Foto oficial y ficha 60 Hz</h2><p class="muted">La foto es la oficial de la serie en pedrollo.com.mx; representa a la serie, no a un modelo exacto. @if (r.tecnico.foto_oficial_fuente) { <a [href]="r.tecnico.foto_oficial_fuente" target="_blank" rel="noopener">Fuente</a> }</p>
        @if (r.tecnico.ficha_60hz) { <a class="download" [href]="r.tecnico.ficha_60hz" target="_blank" rel="noopener"><bsv-icon name="file" style="--icon:28px" /><div><strong>Ficha técnica {{ r.serie }} · 60 Hz</strong><span>PDF · México</span></div></a> } @else if (products$.reviewMode()) { <div class="alert alert-warning"><bsv-icon name="info" style="--icon:20px" /><div><strong>Sin ficha 60 Hz en el banco</strong>Placeholder: pendiente de conseguir la ficha técnica para México.</div></div> }
      </div></div>
  </div></section>
  }

  @if (sharedCuts().length) {
  <section class="s-section light" id="componentes" data-component="SeriesComponents"><div class="container">
    <div class="s-head"><span class="eyebrow" bsvReveal>Componentes</span><h2 bsvReveal [revealIndex]="1">Despiece, materiales y dimensiones.</h2><p bsvReveal [revealIndex]="2">Recortes fieles de la ficha técnica 60 Hz (página 4), comunes a la serie. @if (cutsPending()) { <span class="badge badge-warning no-dot">Pendiente de aprobación · modo revisión</span> }</p></div>
    <div class="grid md-grid-2" style="gap:var(--space-5)">@for (k of sharedCuts(); track k.key; let i = $index) { <figure style="margin:0" bsvReveal [revealIndex]="i"><bsv-img-slot [slot]="k.key + '-' + r.slug" [src]="k.path" [alt]="k.name + ' serie ' + r.serie" cls="technical" style="aspect-ratio:auto" /><figcaption class="xs muted" style="margin-top:6px">{{ k.name }} · ficha 60 Hz, página {{ k.page ?? '—' }}</figcaption></figure> }</div>
  </div></section>
  }
  @if (familyGallery().length) {
  <section class="s-section ivory" id="galeria" data-component="FamilyGallery"><div class="container">
    <div class="s-head"><span class="eyebrow" bsvReveal>Galería de familia</span><h2 bsvReveal [revealIndex]="1">De cerca.</h2><p bsvReveal [revealIndex]="2">Detalles recortados de la fotografía de referencia de la serie {{ r.serie }}, sin reconstrucción. Son referencia de familia, no fotografías verificadas de un modelo. @if (familyGalleryPending()) { <span class="badge badge-warning no-dot">Pendiente de revisión · modo revisión</span> }</p></div>
    <div class="grid grid-2 md-grid-4" style="gap:var(--space-4)">@for (a of familyGallery(); track a.path; let i = $index) { <figure style="margin:0" bsvReveal="scale" [revealIndex]="i"><bsv-img-slot [slot]="'mm-macro-' + r.slug + '-' + a.etiqueta" [src]="a.path" [product]="true" [alt]="a.etiqueta + ', serie ' + r.serie" style="aspect-ratio:1;background:#fff;border-radius:var(--radius-lg)" /><figcaption class="small" style="margin-top:8px;font-weight:600">{{ a.etiqueta }}</figcaption></figure> }</div>
  </div></section>
  }
  @if (products$.reviewMode() && reviewPreviews().length) {
  <section class="s-section light" id="revision" data-component="SeriesReviewPreviews"><div class="container">
    <div class="s-head"><span class="eyebrow">Lote de revisión · 60 Hz</span><h2>Vistas preliminares del PDF.</h2><p><span class="badge badge-warning no-dot">Pendiente de revisión · no publicable</span> Páginas completas del PDF original, sin modificar. La página de prestaciones es la primera detectada: no sustituye la curva de cada modelo.</p></div>
    @for (rv of reviewPreviews(); track rv.slug) {
      <div class="card" style="margin-bottom:var(--space-4)"><div class="between" style="flex-wrap:wrap;margin-bottom:12px"><div><strong>{{ rv.nombre }}</strong> <span class="muted small">· {{ rv.pdf_60hz }} · sha256 {{ rv.pdf_sha256_coincide ? 'verificado' : 'NO coincide' }} · comercial: {{ rv.estado_comercial }}</span></div>@if (rv.observaciones) { <span class="small muted">{{ rv.observaciones }}</span> }</div>
        <div class="grid md-grid-2" style="gap:var(--space-4)">
          <figure style="margin:0">@if (rv.preview_prestaciones) { <bsv-img-slot [slot]="'revision-prestaciones-' + rv.slug" [src]="rv.preview_prestaciones" cls="technical" [alt]="'Prestaciones ' + rv.nombre" style="aspect-ratio:auto" /><figcaption class="xs muted" style="margin-top:6px">Prestaciones · página {{ rv.pagina_prestaciones }} · vista preliminar</figcaption> } @else { <div class="img-slot technical" data-slot="sin página de prestaciones detectada" style="aspect-ratio:4/3"></div> }</figure>
          <figure style="margin:0">@if (rv.preview_componentes) { <bsv-img-slot [slot]="'revision-componentes-' + rv.slug" [src]="rv.preview_componentes" cls="technical" [alt]="'Componentes ' + rv.nombre" style="aspect-ratio:auto" /><figcaption class="xs muted" style="margin-top:6px">Características constructivas · página {{ rv.pagina_componentes }} · vista preliminar</figcaption> } @else { <div class="img-slot technical" data-slot="sin sección constructiva detectada · comprobar manualmente" style="aspect-ratio:4/3"></div> }</figure>
        </div></div>
    }
  </div></section>
  }
  <section class="s-section ivory" id="comparar" data-component="CompareModels"><div class="container">
    <div class="s-head"><span class="eyebrow" bsvReveal>Modelos</span><h2 bsvReveal [revealIndex]="1">{{ c()?.compare?.head ?? 'Modelos de la serie ' + r.serie }}</h2><p bsvReveal [revealIndex]="2">{{ c()?.compare?.lead ?? 'Modelos registrados en el CRM de BSV. Las especificaciones se validaron contra la ficha técnica 60 Hz.' }}</p></div>
    <div class="product-grid">@for (p of products(); track p.id; let i = $index) { <bsv-product-card [p]="p" bsvReveal="scale" [revealIndex]="i % 4" /> }</div>
  </div></section>

  @if (c(); as c) {
  <section class="s-section light" id="especificaciones" data-component="SpecsSummary"><div class="container">
    <div class="s-head"><span class="eyebrow" bsvReveal>Especificaciones</span><h2 bsvReveal [revealIndex]="1">Ficha técnica de la serie.</h2></div>
    <div class="grid md-grid-2" style="gap:var(--space-6)">@for (col of c.specs; track $index; let i = $index) { <table class="spec-table" bsvReveal [revealIndex]="i"><tbody>@for (row of col; track row[0]) { <tr><th>{{ row[0] }}</th><td>{{ row[1] }}</td></tr> }</tbody></table> }</div>
    <div class="row" style="margin-top:var(--space-5)">@if (r.tecnico.ficha_60hz) { <a class="download" [href]="r.tecnico.ficha_60hz" target="_blank" rel="noopener"><bsv-icon name="file" style="--icon:28px" /><div><strong>Ficha técnica {{ r.serie }} · 60 Hz</strong><span>PDF · México</span></div></a> }@for (o of r.tecnico.otros_pdf; track o) { <a class="download" [href]="o" target="_blank" rel="noopener"><bsv-icon name="file" style="--icon:28px" /><div><strong>{{ o.split('/').pop() }}</strong><span>PDF</span></div></a> }</div>
  </div></section>
  }
  <div class="container s-foot" data-component="Footnotes"><ol><li>Las especificaciones provienen de la ficha técnica Pedrollo 60 Hz.</li><li>Las imágenes cinematográficas (hero y banner) son recursos comerciales representativos de la serie; la foto principal de cada producto es la oficial de la serie.</li><li>Precios en pesos mexicanos con IVA incluido. La existencia y el tiempo de entrega se confirman con tu código postal en el carrito.</li>@if (c()?.source; as src) { <li>{{ src }}</li> }</ol></div>
  } @else {
  <bsv-not-found titulo="No encontramos esa serie" detalle="No hay una serie con ese identificador. Búscala por nombre o recorre el catálogo." />
  }`,
})
export class Series {
  serie = input('2cp');
  products$ = inject(ProductService);
  reviewPreviews = computed(() => this.res()?.tecnico.revision ?? []);
  /** Macros del paquete multimedia: públicos solo si el paquete está aprobado; en revisión, etiquetados. */
  familyGallery = computed(() => (this.res()?.comercial.multimedia ?? []).filter(mm => mm.aprobado || this.products$.reviewMode()).flatMap(mm => mm.macro));
  familyGalleryPending = computed(() => (this.res()?.comercial.multimedia ?? []).some(mm => !mm.aprobado && mm.macro.length));
  res = computed(() => seriesBySlug(this.serie()));
  fam = computed(() => familyOfSeries(this.serie()));
  c = computed(() => SERIES[this.serie()] ?? null);
  /** Despiece de la serie («De qué está hecha»): lo instala `tools/series/instalar_despiece.py`. Sin entrada, la sección queda como antes. */
  despiece = computed(() => (DESPIECES as Record<string, Despiece>)[this.serie()] ?? null);
  /** Hidráulica elegida en la pestaña de prestaciones (cada una tiene su gráfica en la ficha). */
  curva = linkedSignal<string, number>({ source: () => this.serie(), computation: () => 0 });
  nombresModelos = computed(() => (this.despiece()?.pestanas?.modelos?.items ?? []).map(i => `${i.nombre} (${i.mm} mm)`).join(', '));
  /** Qué enseña cada pestaña cuando la serie ya tiene sus imágenes propias; sin ellas, el hueco de siempre. */
  pestana(nombre: string): Pestana | null {
    const d = this.despiece(); if (!d) { return null; } const n = nombre.toLowerCase(); const serie = this.c()?.name ?? '';
    // Prestaciones = lo que entrega en sitio (la escena real); Límites de uso = hasta dónde llega cada modelo (las curvas de la ficha).
    const escena = d.aplicacion?.find(x => x.tipo === 'ancha');
    if (n.startsWith('prestaciones') && escena) { return { imagen: { img: escena.img, clase: 'escena', alt: 'Instalación de la ' + serie + ' en operación' }, nota: 'Imagen ilustrativa de una instalación en operación.' }; }
    if (n.startsWith('límites') && d.pestanas?.curvas?.length) { return { curvas: d.pestanas.curvas, nota: 'Campo de trabajo de cada modelo: gráfica de la ficha técnica Pedrollo, 60 Hz. Tolerancia según ISO 9906 grado 3B.' }; }
    // Sin gráfica (un motor no tiene curvas de caudal y altura): el corte ilustrativo, que enseña la profundidad de trabajo.
    const corte = d.aplicacion?.find(x => x.tipo === 'alta');
    if (n.startsWith('límites') && corte) { return { imagen: { img: corte.img, clase: 'escena', alt: corte.pie + ' · ' + serie }, nota: 'Corte ilustrativo, sin escala.' }; }
    if (n.startsWith('modelos') && d.pestanas?.modelos) { return { modelos: d.pestanas.modelos, nota: d.pestanas.modelos.nota ?? 'Longitud de la bomba sin motor, a escala, según la ficha técnica.' }; }
    if (n.startsWith('constru')) { return { imagen: { img: d.img, clase: 'despiece', alt: 'Despiece de la ' + serie } }; }
    return null;
  }
  /** Datos y aplicación tomados de la ficha PDF de la serie (`series-ficha.json`, escritos a mano y revisados contra la ficha). */
  ficha = computed(() => (FICHAS as Record<string, Ficha>)[this.serie()] ?? null);
  /** La tarjeta genérica «Todo lo demás está en la ficha» no se pinta: o hay datos reales (bloque de abajo) o no hay nada que decir. */
  tiles = computed(() => (this.c()?.eng.tiles ?? []).filter(t => t.eyebrow !== 'Datos'));
  /** Pieza resaltada: la misma al pasar por su tarjeta o por su recuadro en el despiece. */
  pieza = linkedSignal<string, string | null>({ source: () => this.serie(), computation: () => null });
  nombresPiezas = computed(() => (this.despiece()?.piezas ?? []).map(p => p.nombre.toLowerCase()).join(', '));
  piezaDe(nombre: string) { const n = nombre.trim().toLowerCase(); return this.despiece()?.piezas.find(p => p.nombre.toLowerCase() === n) ?? null; }
  private api = inject(StorefrontApi);
  /** Modelos de la serie desde la API de tienda (bala F1); el resto de la página sigue del manifiesto local. */
  productsRes = this.api.products(() => ({ serie: this.serie(), orden: 'precio-asc', size: 100 }));
  products = computed(() => this.productsRes.hasValue() ? this.productsRes.value().content.map(cardFromSummary) : []);
  /** Recortes compartidos de la serie (despiece, características, dimensiones), publicables solo si todos los modelos con recortes están aprobados o en modo revisión. */
  cutsPending = computed(() => { const ms = this.res()?.modelos ?? []; return ms.some(m => m.recortes && !m.recortes.aprobado); });
  sharedCuts = computed(() => {
    const r = this.res(); const sc = r?.tecnico.recortes?.compartidos ?? {}; const anyCuts = (r?.modelos ?? []).some(m => m.recortes);
    if (!anyCuts || (this.cutsPending() && !this.products$.reviewMode())) return [];
    return [['despiece', 'Despiece y materiales'], ['caracteristicas', 'Características constructivas'], ['dimensiones', 'Dimensiones y pesos']].filter(([k]) => sc[k]?.path).map(([k, n]) => ({ key: k, name: n, path: sc[k].path!, page: sc[k].pdf_page }));
  });
  tab = linkedSignal<string, number>({ source: () => this.serie(), computation: () => 0 });
  pill = signal(false); active = signal<string | null>(null);
  sections = computed(() => [...(this.c() ? [{ id: 'detalle', name: 'Vista general' }, ...(this.c()!.perf.stats.length ? [{ id: 'rendimiento', name: 'Rendimiento' }] : []), ...(this.c()!.eng.tiles.length ? [{ id: 'ingenieria', name: 'Ingeniería' }] : [])] : [{ id: 'detalle', name: 'Ficha' }]), ...(this.sharedCuts().length ? [{ id: 'componentes', name: 'Componentes' }] : []), ...(this.familyGallery().length ? [{ id: 'galeria', name: 'Galería' }] : []), ...(this.products$.reviewMode() && this.reviewPreviews().length ? [{ id: 'revision', name: 'Revisión' }] : []), { id: 'comparar', name: 'Modelos' }, ...(this.c() ? [{ id: 'especificaciones', name: 'Especificaciones' }] : [])]);
  constructor() {
    const title = inject(Title);
    const seo = inject(Seo);
    effect(() => {
      const r = this.res(); title.setTitle(r ? `Serie ${r.serie} Pedrollo · Modelos, precios y ficha técnica` : 'Serie · Pedrollo');
      if (!r) { return; }
      const n = r.modelos.length;
      seo.set({ path: `/serie/${r.slug}`, image: r.comercial.hero,
        description: `Serie ${r.serie} de Pedrollo. ${n ? `${n} modelos con ` : 'Modelos con '}precio en línea, curvas de rendimiento y ficha técnica 60 Hz. Factura y envío a todo México. Distribuidor autorizado Bombas y Sistemas Vega.` });
    });
    const browser = isPlatformBrowser(inject(PLATFORM_ID)); const host = inject(ElementRef<HTMLElement>).nativeElement; const destroy = inject(DestroyRef);
    afterNextRender(() => {
      if (!browser) return;
      const onScroll = () => {
        const hero = host.querySelector('.s-hero') as HTMLElement | null; if (!hero) return;
        this.pill.set(scrollY > hero.offsetHeight * 0.55);
        let cur: string | null = null; this.sections().forEach(s => { const el = document.getElementById(s.id); if (el && el.getBoundingClientRect().top < innerHeight * 0.4) cur = s.id; }); this.active.set(cur);
      };
      addEventListener('scroll', onScroll, { passive: true }); onScroll();
      destroy.onDestroy(() => removeEventListener('scroll', onScroll));
    });
  }
}
