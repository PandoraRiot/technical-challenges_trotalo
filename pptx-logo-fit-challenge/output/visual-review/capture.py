"""Inspección automatizada del visor con Playwright (Chromium local).

Uso (desde la raíz del proyecto):
    python3 output/visual-review/capture.py

Comprueba: carga de imágenes, controles (pestañas, modos, zoom, ajuste,
opacidad, deslizador, enlaces a tamaño completo), errores de consola y
peticiones fallidas. Guarda capturas en output/visual-review/screenshots/.
"""
import json
import os
import sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
PAGE = "file://" + os.path.join(HERE, "index.html")
SHOTS = os.path.join(HERE, "screenshots")
# Chromium ya instalado en la caché de Playwright (el paquete Python espera otra revisión).
CHROME = os.path.expanduser("~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome")

results = {"checks": [], "console_errors": [], "failed_requests": []}


def check(name, ok, detail=""):
    results["checks"].append({"name": name, "ok": bool(ok), "detail": detail})
    print(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail else ""))


def images_loaded(page):
    return page.evaluate("""() => [...document.querySelectorAll('#view img')]
        .map(i => ({src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, w: i.naturalWidth}))""")


def main():
    os.makedirs(SHOTS, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--allow-file-access-from-files"])
        page = browser.new_page(viewport={"width": 1600, "height": 1000})
        page.on("console", lambda m: results["console_errors"].append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: results["console_errors"].append(str(e)))
        page.on("response", lambda r: results["failed_requests"].append(f"{r.status} {r.url}") if r.status >= 400 else None)
        page.on("requestfailed", lambda r: results["failed_requests"].append(f"FAILED {r.url}"))

        page.goto(PAGE)
        page.wait_for_load_state("load")
        check("título visible", page.inner_text("h1") == "PPTX LOGO FIT — VISUAL COMPARISON")

        for scen, shot in [("square", "comparison-square.png"),
                           ("horizontal", "comparison-horizontal.png"),
                           ("vertical", "comparison-vertical.png")]:
            page.click(f'.tab[data-scenario="{scen}"]')
            page.wait_for_function("() => [...document.querySelectorAll('#view img')].every(i => i.complete)")
            imgs = images_loaded(page)
            check(f"{scen}: dos paneles con imagen", len(imgs) == 2 and all(i["ok"] for i in imgs), json.dumps(imgs))
            panels = page.locator("#view .panel h2").all_inner_texts()
            check(f"{scen}: etiquetas ANTES / DESPUÉS", any("ANTES" in t for t in panels) and any("DESPUÉS" in t for t in panels), " | ".join(panels))
            pills = page.locator("#view .pill").all_inner_texts()
            check(f"{scen}: validación mostrada en ambos paneles", len(pills) == 2, " | ".join(pills))
            page.screenshot(path=os.path.join(SHOTS, shot), full_page=True)

        # Controles de zoom
        page.click('.tab[data-scenario="square"]')
        page.click("#zoomIn")
        check("zoom +: 125%", page.inner_text("#zoomLabel") == "125%")
        page.click("#zoomIn")
        page.click("#zoomIn")
        page.click("#zoomOut")
        check("zoom −: 150%", page.inner_text("#zoomLabel") == "150%")
        page.click("#zoomFit")
        check("ajustar al panel: 100%", page.inner_text("#zoomLabel") == "100%")
        page.click("#zoomIn")
        page.screenshot(path=os.path.join(SHOTS, "extra-zoom-125.png"), full_page=True)

        # Modos de comparación
        page.click('[data-mode="overlay"]')
        check("modo superposición: capa encima", page.locator("#ovTop").count() == 1 and page.locator("#overlayCtl").is_visible())
        page.fill("#opacity", "30")
        page.dispatch_event("#opacity", "input")
        check("opacidad de la capa ANTES cambia", page.inner_text("#opacityLabel") == "30%")
        page.screenshot(path=os.path.join(SHOTS, "extra-overlay.png"), full_page=True)

        page.click('[data-mode="slider"]')
        page.fill("#split", "70")
        page.dispatch_event("#split", "input")
        clip = page.evaluate("() => document.getElementById('slTop').style.clipPath")
        check("deslizador antes/después mueve el recorte", "70%" in clip, clip)
        page.screenshot(path=os.path.join(SHOTS, "extra-slider.png"), full_page=True)

        # Tamaño completo
        page.click('[data-mode="side"]')
        href = page.get_attribute("#fullAfter", "href")
        check("enlace a tamaño completo DESPUÉS", href is not None and href.endswith(".png") and os.path.exists(os.path.join(HERE, href)), href or "")

        # Vista general
        page.click('.tab[data-scenario="all"]')
        page.wait_for_function("() => [...document.querySelectorAll('#view img')].every(i => i.complete)")
        imgs = images_loaded(page)
        check("todos: seis imágenes cargadas", len(imgs) == 6 and all(i["ok"] for i in imgs))
        page.screenshot(path=os.path.join(SHOTS, "comparison-all.png"), full_page=True)

        # Responsive
        mobile = browser.new_page(viewport={"width": 390, "height": 844})
        mobile.goto(PAGE)
        mobile.click('.tab[data-scenario="horizontal"]')
        grid_cols = mobile.evaluate("() => getComputedStyle(document.querySelector('.grid')).gridTemplateColumns.split(' ').length")
        check("móvil: paneles apilados (1 columna)", grid_cols == 1, f"columnas={grid_cols}")
        mobile.screenshot(path=os.path.join(SHOTS, "extra-mobile-horizontal.png"), full_page=True)
        browser.close()

    failed = [c for c in results["checks"] if not c["ok"]]
    check("sin errores de consola", not results["console_errors"], "; ".join(results["console_errors"]))
    check("sin peticiones fallidas", not results["failed_requests"], "; ".join(results["failed_requests"]))
    with open(os.path.join(SHOTS, "capture-report.json"), "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    print(f"\n{len(results['checks']) - len(failed)}/{len(results['checks'])} comprobaciones OK")
    sys.exit(1 if failed or results["console_errors"] or results["failed_requests"] else 0)


if __name__ == "__main__":
    main()
