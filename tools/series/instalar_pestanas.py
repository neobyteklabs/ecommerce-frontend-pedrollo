#!/usr/bin/env python3
"""
Imágenes de las pestañas de una serie que NO son de IA: las curvas de la ficha y los equipos a escala.

  python3 tools/series/instalar_pestanas.py <slug> --logo <png del logotipo> \\
      --curva "140 PR16=<png de la página de la ficha>" [--curva ...] [--recorte x0,y0,x1,y1] \\
      --equipo <png transparente del equipo, de pie> --diametro 145 --cabeza 0.172 --pie 0.90 \\
      --modelo "140 PR16 N/02=417" [--modelo ...]

Curvas: cada página de la ficha ya rasterizada se recorta a la gráfica H-Q (el mismo recuadro para todas) y se guarda en WebP con la
marca de agua en gris sobre la gráfica. No se redibuja nada: son los píxeles de la ficha.
Equipos a escala: del equipo recortado de la foto oficial se conservan la cabeza y el pie tal cual y solo se estira la camisa, de modo que
cada modelo mide lo que dice la ficha (`--diametro` en mm fija la escala; `--cabeza` y `--pie` son las fracciones de la altura donde
empieza y termina la camisa). Es una representación a escala de la longitud, no la foto de cada modelo.
Escribe `pestanas` en la entrada de la serie de `src/app/core/data/series-despiece.json` (la serie ya debe tener su despiece instalado).
"""
import json, os, re, sys
from PIL import Image, ImageOps
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from instalar_despiece import ROOT, INDICE, mascara_logo, estampa


def marca_gris(im, logo, ancho_rel, centro):
    """Sobre una gráfica blanca la marca blanca no se ve: va en gris azulado, tenue, cruzando las curvas."""
    w = int(im.width * ancho_rel); h = max(1, int(logo.height * w / logo.width)); lg = logo.resize((w, h), Image.LANCZOS)
    capa = Image.new('RGBA', (w, h), (30, 58, 110, 0)); capa.putalpha(lg.point(lambda v: int(v * 0.16)))
    out = im.convert('RGBA'); out.alpha_composite(capa, (int(im.width * centro[0] - w / 2), int(im.height * centro[1] - h / 2))); return out


def en_claro(im, logo):
    """La gráfica de la ficha (trazo negro sobre blanco) pasa a trazo claro sobre transparente, para ir sobre el fondo oscuro de la tienda:
    cada píxel se vuelve blanco con la opacidad de lo oscuro que era. Mismos trazos, mismas cifras; solo cambia la tinta."""
    tinta = ImageOps.invert(im.convert('L')).point(lambda v: min(255, int(v * 1.25)))
    out = Image.new('RGBA', im.size, (236, 240, 247, 0)); out.putalpha(tinta)
    w = int(im.width * 0.42); h = max(1, int(logo.height * w / logo.width)); lg = logo.resize((w, h), Image.LANCZOS)
    capa = Image.new('RGBA', (w, h), (255, 255, 255, 0)); capa.putalpha(lg.point(lambda v: int(v * 0.14)))
    out.alpha_composite(capa, (int(im.width * 0.62 - w / 2), int(im.height * 0.30 - h / 2))); return out


def main():
    a = sys.argv[1:]; slug = a[0]; opt = {'--curva': [], '--modelo': []}
    i = 1
    while i < len(a):
        if a[i] in ('--curva', '--modelo'): opt[a[i]].append(a[i + 1])
        else: opt[a[i]] = a[i + 1]
        i += 2
    logo = mascara_logo(opt['--logo']); destino = os.path.join(ROOT, 'public', 'media', 'series', slug, 'despiece'); base = f'media/series/{slug}/despiece/'
    indice = json.load(open(INDICE, encoding='utf-8')); pest = {}

    curvas = []
    box = tuple(int(v) for v in opt['--recorte'].split(',')) if '--recorte' in opt else None
    for c in opt['--curva']:
        nombre, ruta = c.split('=', 1); im = Image.open(ruta).convert('RGB')
        if box: im = im.crop(box)
        f = min(1, 1600 / im.width); im = im.resize((round(im.width * f), round(im.height * f)), Image.LANCZOS)
        n = f'serie-{slug}-curva-' + re.sub(r'[^a-z0-9]+', '-', nombre.lower()).strip('-')    # solo ASCII: va en una URL
        en_claro(im, logo).save(os.path.join(destino, n + '.webp'), 'WEBP', quality=90, method=6)
        curvas.append({'nombre': nombre, 'img': base + n + '.webp', 'ancho': im.width, 'alto': im.height}); print('  curva', nombre, im.size)
    if curvas: pest['curvas'] = curvas

    if opt['--modelo']:
        eq = Image.open(opt['--equipo']).convert('RGBA'); W, H = eq.size
        y0, y1 = round(H * float(opt['--cabeza'])), round(H * float(opt['--pie'])); pxmm = W / float(opt['--diametro'])
        cabeza, camisa, pie = eq.crop((0, 0, W, y0)), eq.crop((0, y0, W, y1)), eq.crop((0, y1, W, H))
        modelos = [(m.split('=')[0], int(m.split('=')[1])) for m in opt['--modelo']]; mayor = max(mm for _, mm in modelos)
        # lienzo siempre apaisado: los nombres van debajo en columnas iguales
        alto = 1100; esc = alto / (mayor * pxmm); col = max(round(W * esc * 2.6), round(alto * 1.3 / len(modelos))); lienzo = Image.new('RGBA', (col * len(modelos), alto), (0, 0, 0, 0))
        for k, (nombre, mm) in enumerate(modelos):
            total = round(mm * pxmm); medio = total - cabeza.height - pie.height
            if medio < 20: sys.exit(f'{nombre}: {mm} mm no alcanza para cabeza y pie; revisa --diametro, --cabeza y --pie')
            e = Image.new('RGBA', (W, total), (0, 0, 0, 0)); e.alpha_composite(cabeza, (0, 0)); e.alpha_composite(camisa.resize((W, medio), Image.LANCZOS), (0, cabeza.height)); e.alpha_composite(pie, (0, cabeza.height + medio))
            e = e.resize((round(W * esc), round(total * esc)), Image.LANCZOS)
            e = estampa_vertical(e, logo)
            lienzo.alpha_composite(e, (k * col + (col - e.width) // 2, alto - e.height))
        n = f'serie-{slug}-modelos-a-escala.webp'; lienzo.save(os.path.join(destino, n), 'WEBP', quality=90, method=6)
        pest['modelos'] = {'img': base + n, 'ancho': lienzo.width, 'alto': lienzo.height, 'items': [{'nombre': x, 'mm': mm} for x, mm in modelos], **({'nota': opt['--nota-modelos']} if '--nota-modelos' in opt else {})}
        print('  modelos', lienzo.size, [mm for _, mm in modelos])

    indice[slug]['pestanas'] = pest
    json.dump(indice, open(INDICE, 'w', encoding='utf-8'), ensure_ascii=False, indent=1, sort_keys=True); open(INDICE, 'a').write('\n')


def estampa_vertical(e, logo):
    """La marca, girada, a lo largo de la camisa: el equipo es mucho más alto que ancho."""
    g = e.rotate(90, expand=True); g = estampa(g, logo, min(0.5, 2.4 * g.height / g.width), [(0.45, 0.5)]); return g.rotate(-90, expand=True)


if __name__ == '__main__':
    main()
