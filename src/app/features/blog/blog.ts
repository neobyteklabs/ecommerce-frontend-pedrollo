import { Component, computed, effect, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StorefrontApi } from '../../core/api/storefront-api';
import { Seo } from '../../core/seo';
import { BlogCard, fechaLarga } from './blog-card';

export { fechaLarga };

/**
 * El blog de la tienda, armado como una revista: cabecera, el artículo más reciente abriendo a lo ancho y el resto en retícula.
 * Los artículos se escriben y se publican desde el portal.
 */
@Component({
  selector: 'bsv-blog', imports: [RouterLink, BlogCard],
  host: { class: 'container section block', style: 'padding-top:32px;display:block', 'data-page': 'Blog' },
  template: `
  <header class="revista-cabecera">
    <p class="revista-ante">Blog · Bombas y Sistemas Vega</p>
    <h1>Guías para elegir tu bomba</h1>
    <p class="muted">Cómo elegir, instalar y cuidar una bomba de agua, con los datos de las fichas técnicas Pedrollo a 60 Hz.</p>
  </header>
  @if (lista.isLoading()) { <p class="muted" aria-busy="true">Cargando artículos…</p> }
  @else if (fallo()) { <p class="muted" role="alert">No pudimos cargar los artículos. Intenta de nuevo en un momento.</p> }
  @else {
    <div data-component="BlogLista">
      @if (primero(); as p) { <bsv-blog-card [a]="p" [destacado]="true" /> }
      @else { <p class="muted">Todavía no hay artículos publicados. Mientras tanto, <a routerLink="/catalogo">recorre el catálogo</a>.</p> }
      @if (resto().length) {
        <h2 class="revista-seccion">Más guías</h2>
        <div class="revista-reticula">@for (a of resto(); track a.slug) { <bsv-blog-card [a]="a" /> }</div>
      }
    </div>
  }`,
})
export class Blog {
  private api = inject(StorefrontApi);
  lista = this.api.articles();
  articulos = computed(() => this.lista.hasValue() ? this.lista.value() ?? [] : []);
  primero = computed(() => this.articulos()[0] ?? null);
  resto = computed(() => this.articulos().slice(1));
  fallo = computed(() => !!this.lista.error());
  private seo = inject(Seo);
  private _s = effect(() => this.seo.set({ path: '/blog', description: 'Guías para elegir, instalar y cuidar una bomba de agua Pedrollo en México: presión, tinacos, pozo profundo y drenaje, con datos de las fichas técnicas a 60 Hz.' }))
}
