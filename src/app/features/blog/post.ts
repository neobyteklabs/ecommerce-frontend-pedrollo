import { Component, computed, effect, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { StorefrontApi } from '../../core/api/storefront-api';
import { BRAND } from '../../core/brand';
import { POLITICA } from '../../core/legal';
import { coverImage, htmlFirstImage, htmlText, isHtmlBody, parseMarkdown, plainText, readingMinutes, Inline } from '../../core/markdown';
import { clip, Seo, SITE } from '../../core/seo';
import { NotFound } from '../errors/not-found';
import { fechaLarga } from './blog';

/** Datos estructurados del artículo (schema.org Article): quién lo publica y cuándo; nada que la página no muestre. */
export function articleJsonLd(a: { path: string; titulo: string; description: string; publicado: string; actualizado: string; autor: string | null; editor: string; imagen?: string | null }): object {
  return {
    '@context': 'https://schema.org', '@type': 'Article', headline: a.titulo, description: a.description, inLanguage: 'es-MX',
    mainEntityOfPage: SITE + a.path, ...(a.imagen ? { image: a.imagen.startsWith('/') ? SITE + a.imagen : a.imagen } : {}), datePublished: a.publicado, dateModified: a.actualizado,
    author: a.autor ? { '@type': 'Person', name: a.autor } : { '@type': 'Organization', name: a.editor },
    publisher: { '@type': 'Organization', name: a.editor, url: SITE },
  };
}

/** Texto con formato de un bloque: cada pieza se pinta como texto, nunca como HTML. */
@Component({
  selector: 'bsv-md-inline', imports: [RouterLink],
  template: `@for (x of piezas(); track $index) {@switch (x.t) {
    @case ('strong') {<strong>{{ x.text }}</strong>}
    @case ('em') {<em>{{ x.text }}</em>}
    @case ('link') {@if (x.externo) {<a [href]="x.href" target="_blank" rel="noopener">{{ x.text }}</a>} @else {<a [routerLink]="x.href">{{ x.text }}</a>}}
    @default {{{ x.text }}}
  }}`,
})
export class MdInline { piezas = input.required<Inline[]>(); }

@Component({
  selector: 'bsv-post', imports: [RouterLink, MdInline, NotFound],
  host: { style: 'display:block', 'data-page': 'Articulo' },
  template: `
  @if (noExiste()) { <bsv-not-found titulo="No encontramos ese artículo" detalle="Puede que se haya retirado o que la dirección haya cambiado." /> }
  @else {
    <article class="container section block articulo" style="padding-top:32px">
      <nav class="xs muted" aria-label="Ruta"><a routerLink="/">Inicio</a> › <a routerLink="/blog">Blog</a></nav>
      @if (articulo(); as a) {
        <h1 style="font-size:var(--text-2xl);margin:8px 0">{{ a.titulo }}</h1>
        <p class="xs muted" data-testid="articulo-meta">@if (a.autor) { Por {{ a.autor }} · } Publicado el {{ fecha(a.publicado) }}@if (editado()) { · Actualizado el {{ fecha(a.actualizado) }} } · {{ minutos() }} min de lectura</p>
        <p class="articulo-resumen">{{ a.resumen }}</p>
        @if (portada(); as src) { <img class="articulo-portada" [src]="src" alt="" decoding="async" data-testid="articulo-portada" /> }
        @if (esHtml()) { <div class="articulo-cuerpo articulo-html" data-component="ArticuloCuerpo" [innerHTML]="a.cuerpo" (click)="enlaceInterno($event)"></div> }
        @else {
        <div class="articulo-cuerpo" data-component="ArticuloCuerpo">
          @for (b of bloques(); track $index) {
            @switch (b.t) {
              @case ('h2') { <h2><bsv-md-inline [piezas]="b.inline" /></h2> }
              @case ('h3') { <h3><bsv-md-inline [piezas]="b.inline" /></h3> }
              @case ('quote') { <blockquote><bsv-md-inline [piezas]="b.inline" /></blockquote> }
              @case ('ul') { <ul>@for (i of b.items; track $index) { <li><bsv-md-inline [piezas]="i" /></li> }</ul> }
              @case ('ol') { <ol>@for (i of b.items; track $index) { <li><bsv-md-inline [piezas]="i" /></li> }</ol> }
              @case ('img') { <figure class="articulo-figura">@if (b.href) { <a [routerLink]="b.href"><img [src]="b.src" [alt]="b.alt" loading="lazy" decoding="async" /></a> } @else { <img [src]="b.src" [alt]="b.alt" loading="lazy" decoding="async" /> }@if (b.alt) { <figcaption class="xs muted">{{ b.alt }}</figcaption> }</figure> }
              @default { <p><bsv-md-inline [piezas]="b.inline" /></p> }
            }
          }
        </div>
        }
        <aside class="card articulo-cierre">
          <strong>¿Dudas para elegir tu bomba?</strong>
          <p class="muted" style="margin:4px 0 12px">Un asesor revisa tu caso con la ficha técnica en la mano.</p>
          <div class="row" style="gap:8px;flex-wrap:wrap"><a class="btn btn-primary" routerLink="/catalogo">Ver el catálogo</a><a class="btn btn-ghost" [href]="whatsapp()" target="_blank" rel="noopener">Escríbenos por WhatsApp</a></div>
        </aside>
      } @else if (fallo()) { <p class="muted" role="alert">No pudimos cargar el artículo. Intenta de nuevo en un momento.</p> }
      @else { <p class="muted" aria-busy="true">Cargando…</p> }
    </article>
  }`,
})
export class Post {
  slug = input.required<string>();
  private api = inject(StorefrontApi);
  private remote = this.api.article(() => this.slug());
  articulo = computed(() => this.remote.hasValue() ? this.remote.value() ?? null : null);
  noExiste = computed(() => (this.remote.error() as { status?: number } | undefined)?.status === 404);
  fallo = computed(() => !!this.remote.error() && !this.noExiste());
  /** La portada subida desde el portal; las imágenes del texto ya van en el texto. */
  portada = computed(() => coverImage(this.articulo()?.portada));
  esHtml = computed(() => isHtmlBody(this.articulo()?.cuerpo));
  bloques = computed(() => this.esHtml() ? [] : parseMarkdown(this.articulo()?.cuerpo ?? ''));
  minutos = computed(() => readingMinutes(this.esHtml() ? htmlText(this.articulo()?.cuerpo ?? '') : plainText(this.bloques())));
  private router = inject(Router);
  /** En un cuerpo HTML los enlaces a la propia tienda navegan sin recargar la página (y así el recorrido no se corta). */
  enlaceInterno(e: MouseEvent) {
    const a = (e.target as HTMLElement | null)?.closest?.('a'); const h = a?.getAttribute('href') ?? '';
    if (!a || a.target === '_blank' || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || !/^\/(?!\/)/.test(h)) { return; }
    e.preventDefault(); void this.router.navigateByUrl(h);
  }
  /** «Actualizado» solo si la edición fue otro día: una corrección a los cinco minutos de publicar no es una actualización. */
  editado = computed(() => { const a = this.articulo(); return !!a && fechaLarga(a.actualizado) !== fechaLarga(a.publicado); });
  whatsapp = computed(() => `${POLITICA.whatsapp}?text=${encodeURIComponent('Hola, leí «' + (this.articulo()?.titulo ?? 'el blog') + '» en la tienda y tengo una duda.')}`);
  fecha = fechaLarga;
  private title = inject(Title); private seo = inject(Seo); private brand = inject(BRAND);
  private _s = effect(() => {
    const a = this.articulo(); if (!a) { return; }
    this.title.setTitle(`${a.titulo} · Blog · ${this.brand.vendedor.nombreComercial}`);
    const path = `/blog/${a.slug}`, description = clip(a.resumen);
    // Lo que se ve al compartir el enlace: la portada subida o, si no hay, la primera imagen de la tienda en el texto.
    const imagen = this.portada() ?? (this.esHtml() ? htmlFirstImage(a.cuerpo) : (this.bloques().find(b => b.t === 'img') as { src: string } | undefined)?.src ?? null);
    this.seo.set({ path, description, type: 'article', image: imagen, jsonLd: articleJsonLd({ path, titulo: a.titulo, description, publicado: a.publicado, actualizado: a.actualizado, autor: a.autor, editor: this.brand.vendedor.nombreComercial, imagen }) });
  });
}
