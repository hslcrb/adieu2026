'use client'
import { useEffect, useRef, type RefObject } from 'react'
import { leanGraphics, pixelRatio } from '../lib/visible-frames'
import { useTheme } from './Atmosphere'

// The two passes share depth coordinates. Distant pinpoints twinkle above
// the treeline while the brighter flakes in front catch the pointer's wake.
const vertex = `
attribute vec4 seed;
uniform vec2 size;
uniform vec2 breeze;
uniform float t;
uniform float dpr;
uniform float daylight;
varying float alpha;
varying float star;
varying float depth;
void main(){
  star=step(.76,seed.w);
  depth=pow(seed.z,2.);
  vec2 uv=seed.xy;
  float speed=mix(12.,63.,depth);
  uv.y=mod(uv.y-t*speed/size.y,1.);
  uv.x=fract(uv.x+t*(.004+.013*depth)+sin(uv.y*7.+seed.x*94.+t*.55)*(.006+.015*depth));
  uv+=breeze*depth*.016;
  vec2 fixedAt=vec2(seed.x,.48+.52*seed.y);
  uv=mix(uv,fixedAt,star);
  float twinkle=.5+.5*sin(t*1.3+seed.x*213.+seed.y*95.);
  float starAlpha=(.15+twinkle*.78)*(1.-daylight);
  alpha=mix((.24+.64*seed.w)*(.71+.29*twinkle),starAlpha,star);
  gl_Position=vec4(uv*2.-1.,0.,1.);
  gl_PointSize=dpr*mix(1.35+5.*depth*depth,1.7+depth*3.+step(.965,depth)*10.,star);
}`
const fragment = `
precision mediump float;
varying float alpha;
varying float star;
varying float depth;
void main(){
  vec2 xy=abs(gl_PointCoord*2.-1.);
  float r=length(xy);
  float flake=1.-smoothstep(.42-depth*.31,1.,r);
  float rays=1.-smoothstep(.35,1.,sqrt(xy.x)+sqrt(xy.y));
  float spark=mix(flake,rays,step(.965,depth));
  gl_FragColor=vec4(mix(vec3(.96,.99,1.),vec3(1.,.901,.666),star),alpha*mix(flake,spark,star));
}`

export function Snowfall({ paused, parent }: { paused: boolean; parent: RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const phase = useRef(0)
  const theme = useTheme()
  const dayRef = useRef(theme === 'light' ? 1 : 0)
  dayRef.current = theme === 'light' ? 1 : 0
  useEffect(() => {
    const el = ref.current!,
      root = parent.current!
    if (leanGraphics()) {
      el.toggleAttribute('data-paper-snow', true)
      return
    }
    const gl = el.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true })
    el.toggleAttribute('data-paper-snow', !gl)
    if (!gl) return
    function shader(type: number, source: string) {
      const out = gl!.createShader(type)!
      gl!.shaderSource(out, source)
      gl!.compileShader(out)
      return out
    }
    const vs = shader(gl.VERTEX_SHADER, vertex),
      fs = shader(gl.FRAGMENT_SHADER, fragment)
    const pr = gl.createProgram()!
    gl.attachShader(pr, vs)
    gl.attachShader(pr, fs)
    gl.linkProgram(pr)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      gl.deleteProgram(pr)
      el.toggleAttribute('data-paper-snow', true)
      return
    }
    gl.useProgram(pr)
    const points = new Float32Array(4 * 1480)
    let x = 26
    for (let j = 0; j < points.length; j++) {
      x = (x * 16807) % 2147483647
      points[j] = x / 2147483647
    }
    const buf = gl.createBuffer(),
      seed = gl.getAttribLocation(pr, 'seed')
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(seed)
    gl.vertexAttribPointer(seed, 4, gl.FLOAT, false, 0, 0)
    const u = (name: string) => gl.getUniformLocation(pr, name)
    const time = u('t'),
      air = u('breeze'),
      size = u('size'),
      dpr = u('dpr'),
      daylight = u('daylight')
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    let frame = 0,
      last = 0,
      amount = 0,
      dx = 0,
      dy = 0,
      ax = 0,
      ay = 0,
      daySmooth = dayRef.current
    function draw() {
      daySmooth += (dayRef.current - daySmooth) * 0.14
      gl!.uniform1f(daylight, daySmooth)
      gl!.clear(gl!.COLOR_BUFFER_BIT)
      gl!.uniform1f(time, phase.current)
      gl!.uniform2f(air, ax, ay)
      gl!.drawArrays(gl!.POINTS, 0, amount)
    }
    function resize() {
      const w = el.clientWidth,
        h = el.clientHeight
      const ratio = pixelRatio(w, h, 1.25, 1_200_000)
      el.width = w * ratio
      el.height = h * ratio
      gl!.viewport(0, 0, el.width, el.height)
      gl!.uniform2f(size, w, h)
      gl!.uniform1f(dpr, ratio)
      amount = Math.min(1480, Math.round((w * h) / 1090) + 120)
      draw()
    }
    function move(event: PointerEvent) {
      dx = event.clientX / window.innerWidth - 0.5
      dy = event.clientY / window.innerHeight - 0.5
    }
    function tick(now: number) {
      if (!last || now - last >= 31) {
        phase.current += Math.min(0.07, (now - last) * 0.001)
        last = now
        ax += (dx - ax) * 0.07
        ay += (dy - ay) * 0.07
        root.style.setProperty('--drift', (-ax * 11).toFixed(1) + 'px')
        draw()
      }
      frame = requestAnimationFrame(tick)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    if (!paused) {
      frame = requestAnimationFrame(tick)
      root.addEventListener('pointermove', move)
    }
    return () => {
      cancelAnimationFrame(frame)
      root.removeEventListener('pointermove', move)
      observer.disconnect()
      gl.deleteBuffer(buf)
      gl.deleteProgram(pr)
    }
  }, [parent, paused])
  return <canvas ref={ref} aria-hidden="true" />
}
