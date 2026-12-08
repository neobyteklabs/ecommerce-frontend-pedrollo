import { Routes } from '@angular/router';
import { authGuard } from './core/session';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./features/catalog/home').then(m => m.Home), title: 'Bombas Pedrollo México · Distribuidor autorizado · Bombas y Sistemas Vega' },
  { path: 'categoria/:slug', loadComponent: () => import('./features/catalog/category').then(m => m.Category), title: 'Catálogo' },
  { path: 'buscar', loadComponent: () => import('./features/catalog/search').then(m => m.Search), title: 'Buscar' },
  { path: 'producto/:id', loadComponent: () => import('./features/catalog/product').then(m => m.ProductPage), title: 'Producto' },
  { path: 'serie/:serie', loadComponent: () => import('./features/catalog/series').then(m => m.Series), title: 'Serie 4SR · Sumergibles para pozo' },
  { path: 'carrito', loadComponent: () => import('./features/cart/cart').then(m => m.Cart), title: 'Carrito' },
  { path: 'login', loadComponent: () => import('./features/auth/login').then(m => m.Login), title: 'Iniciar sesión' },
  { path: 'checkout', loadComponent: () => import('./features/checkout/checkout').then(m => m.Checkout), title: 'Pagar' },
  { path: 'checkout/confirmando', loadComponent: () => import('./features/checkout/confirming').then(m => m.Confirming), title: 'Confirmando tu pago' },
  { path: 'pedido/:folio/transferencia', loadComponent: () => import('./features/checkout/transfer').then(m => m.Transfer), title: 'Pago por transferencia' },
  { path: 'pedido/:folio/gracias', loadComponent: () => import('./features/checkout/thanks').then(m => m.Thanks), title: 'Pedido recibido' },
  { path: 'seguimiento', loadComponent: () => import('./features/tracking/tracking').then(m => m.Tracking), title: 'Seguimiento' },
  { path: 'seguimiento/:folio', loadComponent: () => import('./features/tracking/tracking').then(m => m.Tracking), title: 'Seguimiento' },
  { path: 'cuenta', canActivate: [authGuard], children: [
    { path: '', loadComponent: () => import('./features/account/profile').then(m => m.Profile), title: 'Mi cuenta' },
    { path: 'pedidos', loadComponent: () => import('./features/account/orders').then(m => m.Orders), title: 'Mis pedidos' },
    { path: 'pedidos/:id', pathMatch: 'full', redirectTo: 'pedidos' },
    { path: 'devolucion', pathMatch: 'full', redirectTo: '/terminos' },
  ] },
  { path: 'terminos', loadComponent: () => import('./features/legal/terms').then(m => m.Terms), title: 'Términos y condiciones' },
  { path: 'privacidad', loadComponent: () => import('./features/legal/privacy').then(m => m.Privacy), title: 'Aviso de privacidad' },
  { path: 'contacto', loadComponent: () => import('./features/legal/legal').then(m => m.Legal), title: 'Contacto' },
  { path: 'legal', pathMatch: 'full', redirectTo: 'terminos' },
  { path: 'blog', loadComponent: () => import('./features/blog/blog').then(m => m.Blog), title: 'Blog · Guías para elegir tu bomba Pedrollo' },
  { path: 'blog/:slug', loadComponent: () => import('./features/blog/post').then(m => m.Post), title: 'Blog' },
  { path: 'catalogo', loadComponent: () => import('./features/catalog/catalog').then(m => m.Catalog), title: 'Catálogo Pedrollo · Bombas y Sistemas Vega' },
  { path: '**', loadComponent: () => import('./features/errors/not-found').then(m => m.NotFound), title: 'Página no encontrada' },
];
