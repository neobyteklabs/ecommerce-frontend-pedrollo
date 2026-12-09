import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArticleSummary } from '../../core/api/storefront-api';
import { coverImage } from '../../core/markdown';

export const fechaLarga = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City' });

/**
 * La tarjeta de un artículo, al estilo de una revista: portada, antetítulo, titular y una línea de fecha y lectura. Toda la tarjeta
 * es el enlace. `destacado` la acuesta (portada a la izquierda, titular grande) para abrir la página del blog.
 */
@Component({
  selector: 'bsv-blog-card', imports: [RouterLink],
  host: { style: 'display:block' },
  template: `
  <article class="revista-card" [class.destacado]="destacado()" data-component="BlogCard">
    <div class="revista-portada" [class.sin-foto]="!portada()">
      @if (portada(); as src) { <img [src]="src" alt="" [attr.loading]="destacado() ? 'eager' : 'lazy'" decoding="async" /> }
      @else { <span aria-hidden="true">Guía Pedrollo</span> }
    </div>
    <div class="revista-texto">
      <p class="revista-ante">{{ destacado() ? 'Lo más reciente' : 'Guía' }}</p>
      <h2 class="revista-titular"><a [routerLink]="['/blog', a().slug]">{{ a().titulo }}</a></h2>
      <p class="revista-resumen">{{ a().resumen }}</p>
      <p class="revista-meta">{{ fecha(a().publicado) }}@if (a().minutos) { · {{ a().minutos }} min de lectura }</p>
    </div>
  </article>`,
})
export class BlogCard {
  a = input.required<ArticleSummary>();
  destacado = input(false);
  /** Solo se pinta una portada que la tienda sirve; cualquier otra cosa deja el recuadro de marca. */
  portada = computed(() => coverImage(this.a().imagen));
  fecha = fechaLarga;
}
