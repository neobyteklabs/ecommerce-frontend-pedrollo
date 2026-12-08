import { Component, computed, effect, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StorefrontApi } from '../../core/api/storefront-api';
import { Seo } from '../../core/seo';

export const fechaLarga = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City' });

/** El blog de la tienda: guías para elegir, instalar y cuidar una bomba. Los artículos se escriben y se publican desde el portal. */
@Component({
  selector: 'bsv-blog', imports: [RouterLink],
  host: { class: 'container section block', style: 'padding-top:32px;display:block', 'data-page': 'Blog' },
  template: `
  <h1 style="font-size:var(--text-2xl)">Blog</h1>
  <p class="muted" style="max-width:65ch">Guías para elegir, instalar y cuidar tu bomba, escritas con las fichas técnicas de Pedrollo a 60 Hz.</p>
  @if (lista.isLoading()) { <p class="muted" aria-busy="true">Cargando artículos…</p> }
  @else if (fallo()) { <p class="muted" role="alert">No pudimos cargar los artículos. Intenta de nuevo en un momento.</p> }
  @else {
    <div class="blog-lista" data-component="BlogLista">
      @for (a of articulos(); track a.slug) {
        <article class="card blog-tarjeta">
          <p class="xs muted" style="margin:0">{{ fecha(a.publicado) }}</p>
          <h2 style="font-size:var(--text-lg);margin:4px 0 8px"><a [routerLink]="['/blog', a.slug]">{{ a.titulo }}</a></h2>
          <p class="muted" style="margin:0 0 12px">{{ a.resumen }}</p>
          <a class="btn btn-ghost btn-sm" [routerLink]="['/blog', a.slug]" [attr.aria-label]="'Leer: ' + a.titulo">Leer artículo ›</a>
        </article>
      } @empty { <p class="muted">Todavía no hay artículos publicados. Mientras tanto, <a routerLink="/catalogo">recorre el catálogo</a>.</p> }
    </div>
  }`,
})
export class Blog {
  private api = inject(StorefrontApi);
  lista = this.api.articles();
  articulos = computed(() => this.lista.hasValue() ? this.lista.value() ?? [] : []);
  fallo = computed(() => !!this.lista.error());
  fecha = fechaLarga;
  private seo = inject(Seo);
  private _s = effect(() => this.seo.set({ path: '/blog', description: 'Guías para elegir, instalar y cuidar una bomba de agua Pedrollo en México: presión, tinacos, pozo profundo y drenaje, con datos de las fichas técnicas a 60 Hz.' }));
}
