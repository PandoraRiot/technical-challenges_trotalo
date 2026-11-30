# SOLUTION — PPTX logo fit ("contain")

## 1. Resumen

El baseline sustituía los bytes del PNG pero dejaba el marco (`<a:xfrm>`) tal cual. Como la imagen usa `<a:stretch><a:fillRect/>`, PowerPoint la estira hasta llenar el marco 2:1. Resultado: el logo cuadrado se estira ×2 en horizontal, el vertical se aplasta ×2.8 y el horizontal queda cerca pero con ~14 % de deformación.

La solución implementada es un **contain por transformación OOXML**: se calcula el tamaño mayor posible que cabe en el marco manteniendo la proporción del PNG, se centra, y se escriben `<a:off>` y `<a:ext>`. El blip no cambia y no se estira. Solo cambian esos dos atributos de los cuatro del marco.

Verificado con LibreOffice y con inspección XML. **No verificado en PowerPoint** (ver §8).

## 2. Diagnóstico de la falla original

### 2.1 Estructura del logo en `ppt/slides/slide1.xml`

```xml
<p:pic>
  <p:nvPicPr><p:cNvPr id="6" name="Picture 5" descr="{d.unifiedLogo:imageFit(contain)}"/>…</p:nvPicPr>
  <p:blipFill>
    <a:blip r:embed="rId3"/>                 <!-- rId3 -> ../media/image1.png -->
    <a:stretch><a:fillRect/></a:stretch>     <!-- la imagen llena el marco -->
  </p:blipFill>
  <p:spPr>
    <a:xfrm><a:off x="4952578" y="1309265"/><a:ext cx="2286844" cy="1143160"/></a:xfrm>
    <a:prstGeom prst="rect"/>
  </p:spPr>
</p:pic>
```

| Propiedad | ¿La controla PowerPoint? | Papel |
|---|---|---|
| `a:xfrm/a:off`, `a:xfrm/a:ext` | Sí | Posición y tamaño del marco en la diapositiva |
| `a:blipFill/a:stretch/a:fillRect` | Sí | Imagen estirada al 100 % del marco (no conserva proporción) |
| `a:picLocks noChangeAspect="1"` | Solo en la interfaz | Bloquea el redimensionado con el ratón; no corrige el render almacenado |
| `descr="{d.unifiedLogo:imageFit(contain)}"` | No | Metadato del motor de plantillas Carbone; PowerPoint no lo interpreta |

### 2.2 Causas raíz

1. **Causa principal (verificada):** el marco 2:1 es fijo y `<a:stretch>` llena ese marco con cualquier imagen.
2. **Causa secundaria (según REVIEWER.md, no verificada con Carbone):** `imageFit(contain)` es una etiqueta de Carbone. `REVIEWER.md` describe que el cálculo lo haría un post-procesador en el render; ese post-procesador no existe en este repo, así que el script no aplica ningún `contain`. Lo que sí está verificado es que el script no toca el marco.

### 2.3 Dimensiones reales (verificadas)

Marco (EMU, leído del XML): `cx=2286844`, `cy=1143160`, relación 2.0004 (2:1).

| Logo | Archivo | Píxeles | Relación | Estiramiento sobre el marco |
|---|---|---|---:|---|
| square | `assets/logos/square.png` | 120×120 | 1.000 | ×2.00 horizontal |
| h_rectangle | `assets/logos/h_rectangle.png` | 210×120 | 1.750 | ×1.14 horizontal |
| v_rectangle | `assets/logos/v_rectangle.png` | 85×120 | 0.708 | ×2.82 horizontal |

Los tres PNG son RGBA de 8 bits, con metadatos (gAMA, cHRM, eXIf, pHYs, iTXt) y artwork real. Son de baja resolución (alto 120 px): a tamaño grande se verían pixelados. El formato real se comprueba por firma e IHDR, no por el nombre del archivo.

### 2.4 Reproducción del baseline

Se generaron los tres PPTX con el script original (`output/baseline/`) y se renderizaron con LibreOffice (`output/baseline/render/`).

| Escenario | Relación del logo | Relación del marco | Relación medida en el render | Resultado |
|---|---:|---:|---:|---|
| square | 1.000 | 2.000 | 1.990 | **Deformado** (×2) |
| h_rectangle | 1.750 | 2.000 | 1.990 | Deformado leve (~14 %) |
| v_rectangle | 0.708 | 2.000 | 1.990 | **Deformado** (×2.8) |

Verificación XML: en los tres baseline `<a:xfrm>` es idéntico al de la plantilla y `slide1.xml` es igual. Solo cambió `ppt/media/image1.png`.

### 2.5 Hipótesis descartadas

| Hipótesis | Resultado |
|---|---|
| El marco es ~3:1 (según `REVIEWER.md`) | **Descartada.** Es 2:1 (2286844/1143160 = 2.0005). |
| `npm run setup` genera la plantilla de trabajo | **Descartada.** No existe ese script en `package.json`, y `create-minimal-template.js` genera una plantilla 4:3 distinta de la real (16:9, export de Google Slides). Corregido en README. |
| `picLocks noChangeAspect="1"` evita la deformación | **Descartada.** Solo afecta a la interfaz. |
| Los logos de `assets/logos/` son los generados por `generate-reference-logos.js` | **Descartada.** Son 120×120, 210×120 y 85×120 con artwork real, no los 400×400 / 600×200 / 200×600 sólidos. |
| El baseline "funciona" para el horizontal | **Parcialmente.** Es el más cercano, pero queda ~14 % estirado. |

## 3. Alternativas comparadas

| Alternativa | Qué hace | Evidencia | Ventajas | Desventajas / riesgos |
|---|---|---|---|---|
| **A. Contain OOXML** (elegida) | Recalcula `off`/`ext` dentro del marco | Prototipo y versión final; render y mediciones | Conserva los bytes originales; un solo marco; cambio localizado; sin dependencias de imagen | Depende de que el motor respete `ext` (es el estándar) |
| B. Canvas transparente 2:1 | Re-renderiza cada logo centrado en un PNG 240×120 transparente | Prototipo con PIL; render (solo visual) | No toca el XML | Reescribe el bitmap; necesita biblioteca de imágenes; la calidad depende del canvas; el marco no se adapta; la etiqueta `contain` no aporta nada |
| C. Tres `<p:pic>` con marcos por proporción | Tres marcos; solo el de la variante es visible | Prototipo en dos modos; render y medición (§7) | Sin cálculo en tiempo de ejecución | Solo funciona si cada marco coincide con la proporción exacta del PNG, lo que obliga a fijar medidas a los PNG de hoy; cambia la plantilla; hay que mantener tres marcos |

## 4. Implementación

### 4.1 Estructura

```
scripts/
├── replace-logo.js        CLI (mismos argumentos que antes)
└── lib/
    ├── png.js             lee ancho/alto del IHDR; rechaza lo que no es PNG válido
    ├── fit.js             computeContain(): matemática pura en EMU enteros
    └── pptx-logo.js       buildBrandedPptx(): edición del paquete con DOM
test/
├── fit.test.js            geometría
├── png.test.js            validación del PNG
├── pptx.test.js           integración con la plantilla, casos de error y pruebas de integridad
└── cli.test.js            códigos de salida y garantía de no escribir nada si falla
```

### 4.2 Algoritmo (`scripts/lib/fit.js`)

```
scale = min(frame.cx / imgW, frame.cy / imgH)
cx = round(imgW · scale)        cy = round(imgH · scale)
x  = frame.x + round((frame.cx − cx) / 2)
y  = frame.y + round((frame.cy − cy) / 2)
```

Todo en EMU enteros. Se rechazan dimensiones ≤ 0, valores no enteros y tamaños finales de 0 EMU.

### 4.3 Edición del paquete (`scripts/lib/pptx-logo.js`)

1. Valida el PNG del logo (firma e IHDR).
2. Abre el ZIP y parsea `slide1.xml` y `slide1.xml.rels` con un parser DOM (`@xmldom/xmldom`). No usa expresiones regulares sobre el XML.
3. Localiza el `<p:pic>` cuyo `descr` contiene `d.unifiedLogo`. Debe haber exactamente uno.
4. Resuelve `r:embed` en las relaciones. Acepta targets relativos y absolutos (`/ppt/…`). Rechaza `TargetMode="External"` y relaciones que no son de imagen.
5. Comprueba que el medio es PNG y que ninguna otra parte del paquete lo referencia. Si la hubiera, cambiaría otras diapositivas o layouts.
6. Rechaza marcos rotados, volteados, en mosaico (`a:tile`) o con recorte (`a:srcRect`), porque el cálculo no los cubre.
7. Calcula el contain y actualiza solo `off` y `ext`. Reemplaza el PNG por el logo original.
8. Escribe `slide1.xml` conservando el prólogo XML original (ver §6), y sin crear entradas de carpeta extra en el ZIP.

### 4.4 CLI y escritura (`scripts/replace-logo.js`)

- Argumentos sin cambios: `--logo <ruta>`, `--use-reference-logos`.
- Las tres salidas se construyen en memoria primero. Si una falla, no se escribe nada.
- Cada salida se escribe primero como `.tmp`; después se renombran todas.

## 5. Dependencia nueva

`@xmldom/xmldom@^0.9.12`: parser y serializador DOM en JavaScript puro, sin dependencias transitivas. La alternativa era parsear con expresiones regulares, que el requisito descarta para estructuras XML. No se añadió nada más.

## 6. Pruebas, integridad y resultados

### 6.1 Suite automatizada

`npm test` (Node 24, `node:test`): **31 de 31 pasan.**

| Caso del enunciado | Cubierto por |
|---|---|
| 1. Logo cuadrado | `pptx.test.js` escenario `square`; `fit.test.js` |
| 2. Logo horizontal | `pptx.test.js` escenario `h_rectangle` |
| 3. Logo vertical | `pptx.test.js` escenario `v_rectangle` |
| 4. Proporciones extremas (10000×1 y 1×10000) | `fit.test.js`; `pptx.test.js` |
| 5. Imagen inválida | `png.test.js` (no PNG, truncado, IHDR ≠ 13 bytes); `pptx.test.js` |
| 6. Archivo inexistente | `cli.test.js` (código 1, sin escritura) |
| 7. PPTX sin el logo marcado | `pptx.test.js` |
| 8. Relación inexistente | `pptx.test.js` |
| 9. Dimensiones inválidas (IHDR ancho 0; marco cx 0) | `png.test.js`; `pptx.test.js` |
| 10. Ejecución repetida | `pptx.test.js` (mismo `report` y mismo `slide1.xml`) |

Pruebas matemáticas:

- **Proporción:** el error relativo de `cx/cy` frente a la relación del PNG es ≤ `0.5/cx + 0.5/cy`. Esta tolerancia sale del redondeo a EMU, no es una constante.
- **Centrado:** la diferencia entre margen izquierdo y derecho es ≤ 1 EMU; igual en vertical.
- **Límites:** la caja queda dentro del marco.

### 6.2 Integridad del paquete (sobre los archivos reales)

- **Prólogo XML y fidelidad del serializador.** xmldom normalizaba el `\r\n` tras la declaración a `\n`. Ahora se conserva el prólogo original. Comprobación: en las tres salidas, revertir los cuatro valores de `off`/`ext` por sustitución de texto y comparar con `cmp` contra el `slide1.xml` original da **IDÉNTICO** en los tres casos. También está como prueba.
- **Partes del paquete.** Solo cambian `ppt/slides/slide1.xml` y `ppt/media/image1.png`. El resto son byte a byte iguales.
- **Orden de entradas del ZIP.** Igual que la plantilla, con `[Content_Types].xml` primero. Antes JSZip añadía carpetas sintéticas (`ppt/`, `ppt/slides/`, `ppt/media/`), que ya no aparecen.
- **Medio.** `ppt/media/image1.png` es byte a byte el logo de origen en los tres casos.

### 6.3 Segunda ejecución real

Se ejecutó `npm run replace` dos veces seguidas con las salidas ya existentes. Código de salida real: **0 y 0**. Sin archivos `.tmp` restantes. El contenido extraído de ambas ejecuciones es idéntico (`diff -r`).

## 7. Comparación visual y de medidas

Renders con LibreOffice a 80 dpi: `output/baseline/render/` (baseline), `output/experiments/` (A, B y C). Medidas sobre la caja del logo, sin la barra morada ni el texto.

| Escenario | Objetivo (relación) | Baseline (A-marco 2:1) | A: contain (final) | C nominal (1:1 / 2:1 / 1:2) | C exacto (ratio del PNG) |
|---|---:|---:|---:|---:|---:|
| square | 1.000 | 1.990 | 1.000 | 1.000 | 1.000 |
| h_rectangle | 1.750 | 1.990 | 1.743 | 1.990 (+13.7 %) | 1.743 (−0.4 %) |
| v_rectangle | 0.708 | 1.990 | 0.713 | 0.505 (−28.7 %) | 0.713 (+0.6 %) |

- **Centrado en A:** marco en 533.3 px; logos finales en 533.0–533.5 px.
- **Diferencias de ~1 px** en A (h y v) se deben al borde gris del propio PNG y al redondeo del render.
- **Predicción confirmada:** con marcos nominales de proporción fija, C solo funciona para el logo cuyo marco coincide con su ratio. Con los marcos exactos funciona, pero esas medidas son las de los PNG de hoy; si cambia el tamaño del PNG hay que cambiar el marco.

Evaluación por criterio (basada en medidas; no se asignan puntuaciones numéricas):

| Criterio | A | B | C |
|---|---|---|---|
| Conservación de proporciones | Exacta en XML; ~1 px en render | Visual; no medida | Solo con marcos exactos; con nominales, deformada hasta −28.7 % |
| Posicionamiento | Centrado en XML (≤ 1 EMU) y en render | Visual | Centrado por construcción; medido en el render |
| Compatibilidad OOXML | Solo cambian `off`/`ext`; paquete verificado | Solo cambia el PNG; paquete válido | Cambia la plantilla (tres `<p:pic>`) |
| Renderizado visual | LibreOffice: correcto en los tres | LibreOffice: correcto en los tres | LibreOffice: correcto solo con marcos exactos |
| Mantenibilidad | Un módulo de geometría y un parser | Requiere biblioteca de imágenes | Tres marcos por plantilla; las medidas dependen de los PNG |

## 8. Limitaciones y lo no verificado

- **PowerPoint no se ha verificado.** Solo se renderizó con LibreOffice. Que `<a:stretch>` llene el `xfrm` y que el `xfrm` ahora tenga la proporción de la imagen es un argumento técnico, no una comprobación en PowerPoint.
- **Comportamiento de los `<p:pic>` ocultos (C)** se midió con LibreOffice; no se ha comprobado en PowerPoint.
- **B se verificó solo visualmente** con un prototipo en PIL, no con la misma medición que A y C.
- **No es idempotente sobre su propia salida.** El script siempre parte de la plantilla original. Si se diera como entrada una salida ya ajustada, su `ext` se tomaría como marco y el logo se encogería. El CLI nunca lo hace, pero la función `buildBrandedPptx` acepta cualquier plantilla.
- **Formatos:** solo PNG. JPEG u otros se rechazan con error claro; no se convierten.
- **Carbone:** el marcador `{d.unifiedLogo:imageFit(contain)}` sigue en `descr`. Si el motor de Carbone recalcula el marco en su propio render, el resultado debería ser el mismo, pero no se ha probado con Carbone.
- **Recortes, rotación y mosaico** se rechazan explícitamente; no están soportados.
- **Plantilla real 2:1.** `REVIEWER.md` menciona ~3:1; es un dato desactualizado, no lo he cambiado en ese archivo.

## 9. Archivos modificados, creados y eliminados

| Archivo | Cambio |
|---|---|
| `scripts/replace-logo.js` | Reescrito como CLI sobre `lib/`; mismos argumentos |
| `scripts/lib/png.js`, `fit.js`, `pptx-logo.js` | **Nuevos** |
| `test/*.test.js` (4 archivos) | **Nuevos**, 31 pruebas |
| `package.json` | Añade `@xmldom/xmldom` y el script `test` |
| `package-lock.json` | Solo añade `@xmldom/xmldom` (y sus entradas) |
| `README.md` | Quita `npm run setup` (inexistente) y describe el comportamiento real |
| `SOLUTION.md` | **Nuevo** (este documento) |
| `output/branded_*.pptx` | Generados por la solución |
| `output/baseline/`, `output/experiments/` | Evidencia; **sin seguimiento por git** |

Eliminados: solo `node_modules` (regenerado con `npm ci`) y las salidas de prueba previas en `output/`, reemplazadas por las finales. Los archivos originales de `assets/` no se tocaron. No hubo commits ni pushes.

Nota de git: `output/baseline/` y `output/experiments/` no están ignorados (`.gitignore` solo cubre `output/*.pptx`). Para versionarlos hay que añadir rutas explícitas; no usar `git add .`.

## 10. Cómo reproducir

```bash
cd pptx-logo-fit-challenge
npm ci
npm test
npm run replace                      # usa assets/logos/*.png
npm run replace -- --logo mi.png     # el mismo logo en las tres variantes
```

Las salidas quedan en `output/branded_{square,h_rectangle,v_rectangle}.pptx`.
