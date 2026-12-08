#!/usr/bin/env python3
"""
Instala el despiece de una serie (sección «De qué está hecha»): un despiece maestro + un acercamiento por tarjeta.

  python3 tools/series/instalar_despiece.py <carpeta despiece-<slug>> --logo <png del logotipo rasterizado> \\
      [--pie-ancha "<pie de la escena apaisada>"] [--pie-alta "<pie de la escena vertical>"]

Los pies de las dos escenas vienen pensados para pozo profundo (tablero en superficie y corte con la bomba sumergida). Una serie de
superficie los declara con `--pie-ancha` y `--pie-alta`: ahí la bomba va en seco y decir «sumergida en el pozo» sería falso.

Lee `manifiesto.json` (slug, matriz con `archivo` y `recuadros_normalizados`) y los PNG con transparencia. A cada imagen:
  1. le quita los restos de alfa casi invisibles y deja las piezas opacas;
  2. la recorta a su contenido y la centra con margen (los acercamientos, en cuadro);
  3. le estampa la marca de agua de Bombas & Sistemas Vega ENCIMA DE LAS PIEZAS (recortada a su silueta): así no se quita con un
     recorte y se ve igual sobre tarjeta oscura, marfil o blanca. Los originales limpios no se copian al sitio.
Escribe WebP en `public/media/series/<slug>/despiece/` y la entrada de la serie en `src/app/core/data/series-despiece.json`.
El logotipo se pasa ya rasterizado (p. ej. `qlmanage -t -s 1600 -o <dir> public/brand/dual-horizontal.svg`): aquí no hay rasterizador de SVG.
"""
import json, os, sys
from PIL import Image, ImageChops, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
INDICE = os.path.join(ROOT, 'src', 'app', 'core', 'data', 'series-despiece.json')
UMBRAL = 24      # alfa por debajo de esto es residuo (sombra o bruma), no pieza
MARCA_ALFA = 0.34


def limpia(im):
    """Alfa: fuera los residuos; lo casi opaco (≥ 235) pasa a opaco. Los bordes suaves se conservan."""
    r, g, b, a = im.convert('RGBA').split()
    a = a.point(lambda v: 0 if v < UMBRAL else (255 if v >= 235 else v))
    return Image.merge('RGBA', (r, g, b, a))


def mascara_logo(ruta):
    """El logotipo viene oscuro sobre blanco: su oscuridad es la máscara. Devuelve L recortada al dibujo."""
    g = Image.open(ruta).convert('RGBA'); fondo = Image.new('RGBA', g.size, (255, 255, 255, 255)); fondo.alpha_composite(g)
    m = ImageChops.invert(fondo.convert('L')).point(lambda v: 0 if v < 28 else min(255, int(v * 1.6)))
    return m.crop(m.getbbox())


def estampa(im, logo, ancho_rel, centros):
    """Marca blanca con sombra oscura (se lee sobre acero claro y sobre Noryl negro), solo donde hay pieza."""
    w = int(im.width * ancho_rel); h = max(1, int(logo.height * w / logo.width)); lg = logo.resize((w, h), Image.LANCZOS)
    capa = Image.new('RGBA', im.size, (0, 0, 0, 0))
    for cx, cy in centros:
        x, y = int(im.width * cx - w / 2), int(im.height * cy - h / 2)
        sombra = Image.new('RGBA', (w, h), (8, 16, 32, 0)); sombra.putalpha(lg.filter(ImageFilter.GaussianBlur(max(1, w // 260))).point(lambda v: int(v * MARCA_ALFA)))
        blanco = Image.new('RGBA', (w, h), (255, 255, 255, 0)); blanco.putalpha(lg.point(lambda v: int(v * MARCA_ALFA)))
        capa.alpha_composite(sombra, (x + max(1, w // 400), y + max(1, w // 400))); capa.alpha_composite(blanco, (x, y))
    capa.putalpha(ImageChops.multiply(capa.getchannel('A'), im.getchannel('A').point(lambda v: 255 if v >= 235 else 0)))
    out = im.copy(); out.alpha_composite(capa); return out


def cuadro(im, lado, ocupa=0.84):
    """Recorta a la pieza y la centra en un lienzo cuadrado transparente."""
    im = im.crop(im.getchannel('A').getbbox()); f = lado * ocupa / max(im.size)
    im = im.resize((max(1, round(im.width * f)), max(1, round(im.height * f))), Image.LANCZOS)
    lienzo = Image.new('RGBA', (lado, lado), (0, 0, 0, 0)); lienzo.alpha_composite(im, ((lado - im.width) // 2, (lado - im.height) // 2)); return lienzo


def main():
    args = sys.argv[1:]
    opt = dict(zip(args[1::2], args[2::2]))
    if len(args) % 2 != 1 or '--logo' not in opt or set(opt) - {'--logo', '--pie-ancha', '--pie-alta'}: sys.exit(__doc__)
    src, logo = args[0], mascara_logo(opt['--logo']); man = json.load(open(os.path.join(src, 'manifiesto.json'), encoding='utf-8'))
    slug = man['slug']; destino = os.path.join(ROOT, 'public', 'media', 'series', slug, 'despiece'); os.makedirs(destino, exist_ok=True)
    base = f'media/series/{slug}/despiece/'

    maestro = limpia(Image.open(os.path.join(src, man['imagen_despiece']['archivo'])))
    W, H = maestro.size; x0, y0, x1, y1 = maestro.getchannel('A').getbbox(); m = int(W * 0.02)
    x0, y0, x1, y1 = max(0, x0 - m), max(0, y0 - m), min(W, x1 + m), min(H, y1 + m)     # recorte con aire: los recuadros se reescalan igual
    maestro = estampa(maestro.crop((x0, y0, x1, y1)), logo, 0.14, [(0.165, 0.5), (0.815, 0.5)])   # sobre las dos piezas macizas: entre etapas se cortaría
    maestro.save(os.path.join(destino, f'serie-{slug}-despiece.webp'), 'WEBP', quality=90, method=6)
    cw, ch = x1 - x0, y1 - y0

    piezas = []
    for c in man['matriz']:
        n = os.path.splitext(c['archivo'])[0]
        im = estampa(cuadro(limpia(Image.open(os.path.join(src, c['archivo']))), 1000), logo, 0.46, [(0.5, 0.55)])
        im.save(os.path.join(destino, n + '.webp'), 'WEBP', quality=90, method=6)
        cajas = [{'x': round((r['x'] * W - x0) / cw, 4), 'y': round((r['y'] * H - y0) / ch, 4), 'w': round(r['ancho'] * W / cw, 4), 'h': round(r['alto'] * H / ch, 4)}
                 for r in c['recuadros_normalizados']]
        piezas.append({'nombre': c['componente'], 'img': base + n + '.webp', 'cajas': cajas})
        print('  ', n, len(cajas), 'recuadro(s)')

    # Escenas de aplicación (opcionales): fotos completas, así que la marca cruza el centro de la escena.
    escenas = []
    for archivo, tipo, pie in (('aplicacion-superficie.png', 'ancha', opt.get('--pie-ancha', 'En superficie: tubería, válvulas y tablero. Imagen ilustrativa.')),
                               ('aplicacion-corte-ilustrativo.png', 'alta', opt.get('--pie-alta', 'Corte ilustrativo: la bomba trabaja sumergida en el pozo.'))):
        p = os.path.join(src, 'aplicaciones-reales', archivo)
        if not os.path.exists(p): continue
        im = Image.open(p).convert('RGBA'); f = min(1, 1600 / im.width); im = im.resize((round(im.width * f), round(im.height * f)), Image.LANCZOS)
        n = f'serie-{slug}-' + os.path.splitext(archivo)[0]
        estampa(im, logo, 0.5, [(0.5, 0.56)]).convert('RGB').save(os.path.join(destino, n + '.webp'), 'WEBP', quality=84, method=6)
        escenas.append({'img': base + n + '.webp', 'tipo': tipo, 'pie': pie}); print('  ', n)

    indice = json.load(open(INDICE, encoding='utf-8')) if os.path.exists(INDICE) else {}
    previo = indice.get(slug, {})    # las pestañas (curvas y equipos a escala) las instala instalar_pestanas.py: se conservan
    indice[slug] = {'img': base + f'serie-{slug}-despiece.webp', 'ancho': cw, 'alto': ch, 'piezas': piezas, **({'aplicacion': escenas} if escenas else {}), **({'pestanas': previo['pestanas']} if previo.get('pestanas') else {})}
    json.dump(indice, open(INDICE, 'w', encoding='utf-8'), ensure_ascii=False, indent=1, sort_keys=True); open(INDICE, 'a').write('\n')
    print(f'{slug}: despiece {cw}×{ch} + {len(piezas)} piezas → {destino}')


if __name__ == '__main__':
    main()
