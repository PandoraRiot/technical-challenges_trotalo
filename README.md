# Technical challenges — TROTALO

Ejercicios técnicos independientes. Cada reto vive en su propia carpeta.

| Reto | Carpeta | Estado |
|---|---|---|
| Ajuste de logo en PPTX sin deformación (*contain*) | [`pptx-logo-fit-challenge/`](https://github.com/PandoraRiot/technical-challenges_trotalo/blob/fix/pptx-logo-contain/pptx-logo-fit-challenge/) | Resuelto · rama `fix/pptx-logo-contain` |

---

## Reto: ajuste de logo en PPTX (`pptx-logo-fit-challenge`)

### Estado y ramas

- **Resuelto por:** Erika Alexandra García Barrios, **30 de noviembre de 2026**.
- **Rama con la solución:** `fix/pptx-logo-contain`
- **Pull request:** [#1, *Fit PPTX logo into placeholder frame with contain*](https://github.com/PandoraRiot/technical-challenges_trotalo/pull/1), abierto contra `main`.
- **`main`:** contiene solo la versión original del reto. La solución **no está fusionada**; para verla hay que cambiar a la rama `fix/pptx-logo-contain`.

### Tiempo de resolución

- **Aproximadamente 40 minutos de trabajo activo** (de 13:38 a 14:17, hora local), según las marcas de tiempo de la conversación con Claude.
- Antes de esa hora, de 13:17 a 13:38, hubo preguntas de preparación: exportar la conversación y clonar el repositorio.

### Conversaciones de resolución

- **Claude Code:** [`pptx-logo-fit-challenge/docs/CONVERSACION.md`](https://github.com/PandoraRiot/technical-challenges_trotalo/blob/fix/pptx-logo-contain/pptx-logo-fit-challenge/docs/CONVERSACION.md) — transcripción completa de la sesión (12 turnos).
- **ChatGPT:** [conversación de resolución de problemas](https://chatgpt.com/share/6b0dd0ae-716c-83e9-b5a9-63286d23ce2d).

### El problema

La plantilla PowerPoint tiene un único marco para el logo (2:1). El script original solo reemplazaba los bytes del PNG y dejaba el marco tal cual. Como la imagen usa `<a:stretch>`, PowerPoint la estira hasta llenar el marco:

| Logo | Relación del logo | Estiramiento sobre el marco 2:1 |
|---|---:|---|
| `square.png` (120×120) | 1,000 | ×2,00 en horizontal (deformado) |
| `h_rectangle.png` (210×120) | 1,750 | ~14 % (leve) |
| `v_rectangle.png` (85×120) | 0,708 | ×2,82 en horizontal (aplastado) |

### La solución

Se implementó un **contain por transformación OOXML**:

1. Se lee el tamaño real del PNG desde su cabecera IHDR (validando la firma).
2. Se calcula el mayor tamaño que cabe en el marco manteniendo la proporción, y se centra el logo.
3. Solo se escriben `<a:off>` y `<a:ext>` del `<p:pic>` del logo en `slide1.xml`. El PNG original no se modifica, y el resto del paquete (ZIP, prólogo XML, demás partes) se conserva.
4. La escritura es atómica: las tres salidas se construyen en memoria y se publican con un archivo temporal y `rename`.

Alternativas evaluadas y descartadas (detalle en [`SOLUTION.md`](https://github.com/PandoraRiot/technical-challenges_trotalo/blob/fix/pptx-logo-contain/pptx-logo-fit-challenge/SOLUTION.md), sección 3):
- **Canvas transparente 2:1:** reescribe el bitmap y depende de la calidad del canvas.
- **Tres marcos fijos (uno por relación):** solo funciona si cada marco coincide con la relación de su logo.

### Antes y después

Recorte de la zona del marco a 300 dpi. Izquierda: baseline. Derecha: con *contain*.

**Square (1:1)**

![Square, antes y después](https://raw.githubusercontent.com/PandoraRiot/technical-challenges_trotalo/fix/pptx-logo-contain/pptx-logo-fit-challenge/output/visual-review/screenshots/logo-square-antes-despues.png)

**Horizontal (1,75)**

![Horizontal, antes y después](https://raw.githubusercontent.com/PandoraRiot/technical-challenges_trotalo/fix/pptx-logo-contain/pptx-logo-fit-challenge/output/visual-review/screenshots/logo-horizontal-antes-despues.png)

**Vertical (0,708)**

![Vertical, antes y después](https://raw.githubusercontent.com/PandoraRiot/technical-challenges_trotalo/fix/pptx-logo-contain/pptx-logo-fit-challenge/output/visual-review/screenshots/logo-vertical-antes-despues.png)

Visor comparativo interactivo: [`output/visual-review/index.html`](https://github.com/PandoraRiot/technical-challenges_trotalo/blob/fix/pptx-logo-contain/pptx-logo-fit-challenge/output/visual-review/index.html).

### Verificación

- **Pruebas automatizadas:** 31 de 31 pasan con `npm test` (geometría, validación de PNG, integración del paquete, CLI e integridad del ZIP).
- **Integridad del XML:** comparación byte a byte; solo cambian `off` y `ext`.
- **Segunda ejecución real:** código de salida 0, sin archivos temporales y contenido idéntico.
- **Renders:** LibreOffice (headless y GUI) y capturas con Playwright. Los tres logos conservan su proporción (1,000 / 1,743 / 0,713 frente a 1,000 / 1,750 / 0,708) y quedan centrados.

### Limitaciones

- **No verificado en PowerPoint.** Solo se probó con LibreOffice (Tengo Kali Linux, por lo que no tengo como validarlo en el momento)
- **Solo PNG.** Los recortes, rotaciones y mosaicos se rechazan con error claro.
- **No es idempotente sobre su propia salida.** El CLI siempre parte de la plantilla original.
- **No probado con Carbone** y la etiqueta `imageFit(contain)`.
- **Resolución limitada:** los logos de referencia son de 120 px de alto; a tamaño grande se verían pixelados.

### Cómo reproducirlo

```bash
cd pptx-logo-fit-challenge
npm ci
npm test
npm run replace                 # genera output/branded_*.pptx
python3 output/visual-review/capture.py   # visor con Playwright (requiere Chromium de Playwright)
```

Requisitos: Node.js 18 o superior.

### Documentación de la sesión

- [`SOLUTION.md`](https://github.com/PandoraRiot/technical-challenges_trotalo/blob/fix/pptx-logo-contain/pptx-logo-fit-challenge/SOLUTION.md): diagnóstico, alternativas, implementación y pruebas.
- [`docs/RESUMEN_SESION.md`](https://github.com/PandoraRiot/technical-challenges_trotalo/blob/fix/pptx-logo-contain/pptx-logo-fit-challenge/docs/RESUMEN_SESION.md): resumen de qué se hizo y en qué orden.
- [`docs/CONVERSACION.md`](https://github.com/PandoraRiot/technical-challenges_trotalo/blob/fix/pptx-logo-contain/pptx-logo-fit-challenge/docs/CONVERSACION.md): transcripción completa de la sesión con Claude Code.
- [Conversación de ChatGPT](https://chatgpt.com/share/6b0dd0ae-716c-83e9-b5a9-63286d23ce2d): resolución de problemas.
- [`output/visual-review/VISUAL_REVIEW.md`](https://github.com/PandoraRiot/technical-challenges_trotalo/blob/fix/pptx-logo-contain/pptx-logo-fit-challenge/output/visual-review/VISUAL_REVIEW.md): revisión visual.
