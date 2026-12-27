"""Run with Python Playwright + system Chromium. Optional first argument is a local build URL."""
import json
import shutil
import sys
from playwright.sync_api import sync_playwright

origin = sys.argv[1] if len(sys.argv) > 1 else "https://adieu2026.rhee.life"
probe = """
window.draws = 0
window.contexts = []
const get = HTMLCanvasElement.prototype.getContext
const seen = new WeakSet()
HTMLCanvasElement.prototype.getContext = function(...args) {
  const gl = get.apply(this,args)
  if (gl && args[0].startsWith('webgl') && !seen.has(gl)) {
    seen.add(gl)
    contexts.push(new WeakRef(gl))
    if (args[0] === 'webgl2') {
      const clear = gl.clear
      gl.clear = function(mask) {
        if (mask & gl.COLOR_BUFFER_BIT) draws++
        return clear.call(this,mask)
      }
    }
  }
  return gl
}
"""
measure = """async ([target, duration]) => {
 const frames = []
 const start = performance.now(), before = draws
 if (target === "theme") document.querySelector(".themeSwitch").click()
 else if (target !== null) window.scrollTo({top:target,behavior:'smooth'})
 let last = start, previous = before, submitted = 0
 do {
   await new Promise(resolve=>requestAnimationFrame(resolve))
   const now = performance.now()
   if (draws !== previous) submitted++
   previous = draws
   frames.push(now-last)
   last = now
 } while (last-start < duration || (typeof target === "number" && scrollY !== target && last-start < 15000))
 const seconds = (last-start)/1000
 frames.sort((a,b)=>a-b)
 return [Math.round(scrollY), +(frames.length/seconds).toFixed(1),
   Math.round(frames[Math.ceil(frames.length*.95)-1]), +((draws-before)/seconds).toFixed(1), +(submitted/seconds).toFixed(1)]
}"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"),
                                 args=["--enable-unsafe-swiftshader", "--disable-gpu"])
    page = browser.new_page(viewport={"width":360,"height":740}, device_scale_factor=2,
                            is_mobile=True, has_touch=True, service_workers="block")
    cdp = page.context.new_cdp_session(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate":4})
    cdp.send("Emulation.setHardwareConcurrencyOverride", {"hardwareConcurrency":4})
    page.add_init_script(probe)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: print(m.text[:120]) if "CONTEXT_LOST" in m.text else None)
    print(origin, browser.version)
    page.goto(origin, wait_until="domcontentloaded")
    page.wait_for_selector("[data-enhanced]")
    page.wait_for_timeout(1500)

    def memory():
        cdp.send("HeapProfiler.collectGarbage")
        heap = cdp.send("Runtime.getHeapUsage")
        counts = cdp.send("Memory.getDOMCounters")
        return [round(heap[k]/1048576,2) for k in ("usedSize","backingStorageSize")] + [
            counts["nodes"], counts["jsEventListeners"],
            page.evaluate("[contexts.length,contexts.filter(r=>r.deref()).length]")]

    print("heap MiB, backing MiB, nodes, listeners, [created GL, live GL]", memory())
    print("scrollY, rAF/s, p95 ms, WebGL2 color clears/s, frames with WebGL2 work/s")
    print("cold",page.evaluate(measure,[740,2000]))
    page.wait_for_selector('[data-village] [data-ready=true] canvas', timeout=60000)
    assert page.evaluate("draws") > 0
    page.wait_for_timeout(1500)
    print("scene",page.evaluate(measure,[None,3500]))
    print("canvas",page.evaluate("Array.from(document.querySelectorAll('[data-office] canvas'),c=>[c.width,c.height,c.hasAttribute('data-paper-snow')])"))
    for i in range(18):
        up = page.evaluate(measure,[0,1200])
        page.wait_for_selector("[data-station=false]", state="attached", timeout=60000)
        down = page.evaluate(measure,[740,1200])
        page.wait_for_selector("[data-station=true]", state="attached", timeout=60000)
        print(i, json.dumps([up,down,memory()]))
    print("scene",page.evaluate(measure,[None,3500]))
    print("theme", page.evaluate(measure,["theme",3000]))
    print("errors",errors)
    assert not errors
    browser.close()
