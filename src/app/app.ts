import { Component, inject, afterNextRender, DOCUMENT } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Seo } from './core/seo';
import { Header, Footer, BottomBar, Toasts, WhatsAppFloat } from './shared/ui';
import { enableMotion } from './shared/directives/motion';
import { startPresence } from './core/presence';
import { startJourney } from './core/journey';
import { Analytics } from './core/analytics';

@Component({ selector: 'app-root', imports: [RouterOutlet, Header, Footer, BottomBar, Toasts, WhatsAppFloat], templateUrl: './app.html' })
export class App {
  constructor() {
    const d = inject(DOCUMENT), seo = inject(Seo), analytics = inject(Analytics);
    // Cada página sale con su dirección canónica y una descripción; producto, serie y categoría la afinan después.
    const router = inject(Router);
    // El recorrido de la visita arranca ya en el navegador. Si la primera navegación ya terminó se avisa al arrancar; si no, la avisa
    // su NavigationEnd (antes de eso `router.url` todavía es «/» y registraría un inicio que nadie visitó).
    let paso: ((url: string) => void) | null = null;
    router.events.subscribe(e => { if (e instanceof NavigationEnd) { seo.page(e.urlAfterRedirects); paso?.(e.urlAfterRedirects); } });
    afterNextRender(() => { enableMotion(d); startPresence(d); paso = startJourney(d); if (router.navigated) { paso(router.url); } void analytics.start(); });
  }
}
