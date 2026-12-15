import type { Layers, Season } from './layers'

const vertex = `
attribute vec2 position;
varying vec2 uv;
void main() {
  uv = (position * vec2(1., -1.) + 1.) * .5;
  gl_Position = vec4(position, 0., 1.);
}`

const common = `
precision highp float;
varying vec2 uv;
uniform vec2 mouse, dimensions;
uniform float time;
uniform sampler2D sky, middle, front, wind;

float noise(vec2 p) {
  vec2 f = fract(p);
  return texture2D(wind, (floor(p) + f * f * (3. - 2. * f) + .5) / 256.).r;
}
float fbm(vec2 p) {
  mat2 turn = mat2(1.60, 1.29, -1.29, 1.60);
  float value = .50 * noise(p); p = turn * p;
  value += .25 * noise(p); p = turn * p;
  value += .14 * noise(p); p = turn * p;
  value += .07 * noise(p); p = turn * p;
  return value + .04 * noise(p);
}
float grain() {
  return (texture2D(wind, gl_FragCoord.xy / 256.).g - .5) * .026;
}
vec3 composite(vec3 bg, vec4 fg) {
  return bg * (1. - fg.a) + fg.rgb;
}
`

const meteorShower = `
void main() {
  float aspect = dimensions.x / dimensions.y;
  vec2 st = (uv - .5) * .972 + .5;
  vec2 p = st + mouse * .003;
  vec3 color = texture2D(sky, p).rgb;
  vec2 starCoord = p + vec2(sin(time * .019) * .007, cos(time * .031) * .005);
  vec2 q = starCoord * vec2(aspect, 1.);
  float visibility = 1. - smoothstep(.49, .72, p.y);
  if (visibility > 0.) {
    // Dust lanes in the galactic band. Scaling perpendicular to the band
    // avoids a compressed sky on narrow phones.
    float width = clamp(aspect, .58, 1.45);
    vec2 galaxy = vec2((starCoord.x - .74 + starCoord.y * .84) * aspect / width, q.y);
    float swirls = fbm(galaxy * vec2(7., 4.));
    float nebula = fbm(q * 14. + swirls * 1.68);
    float dust = fbm(q * 61. - swirls * 1.81);
    float dist = abs(galaxy.x + (swirls - .49) * .22 + (nebula - .5) * .076);
    float haze = exp(-dist * 4.6);
    float core = exp(-dist * 13.);
    float rift = smoothstep(.006, .088, dist) * .58 + .42;
    float starDust = pow(clamp(dust + .16, 0., 1.), 3.);
    float density = (haze * .72 + core) * (starDust * .62 + nebula * nebula * 1.6) * rift;
    color += visibility * (
      vec3(.12, .13, .32) * haze * swirls +
      mix(vec3(.21, .32, .64), vec3(.78, .47, .53), nebula * nebula) * density +
      vec3(.31, .28, .2) * starDust * core
    );
    float sparkle = .92 + .30 * sin(time * 1.91 + noise(q * 42.) * 9.);
    color += texture2D(middle, starCoord).rgb * sparkle;
  }
  float air = smoothstep(.41, .61, p.y) * (1. - smoothstep(.65, .729, p.y));
  if (air > 0.) {
    float streak = fbm(vec2(q.x * 2.7 - time * .022, q.y * 40. + sin(q.x * 4.) * .24));
    color += air * smoothstep(.52, .80, streak) * vec3(.24, .15, .15);
  }
  vec2 near = st + mouse * .011;
  float grass = smoothstep(.797, .989, near.y);
  float wave = sin(near.x * 18. - time * 2.3 + sin(near.y * 24.));
  float ripples = sin(near.x * 56. - time * 4. + near.y * 44.);
  near.x += (.0014 + .008 * grass) * (wave + .23 * ripples) / aspect;
  color = composite(color, texture2D(front, near));
  color *= 1. - .44 * dot(uv - .5, uv - .5);
  gl_FragColor = vec4(color + grain() * .67, 1.);
}`

const sunshine = `
void main() {
  float aspect = dimensions.x / dimensions.y;
  vec2 st = (uv - .5) * .956 + .5;
  vec2 q = st * vec2(aspect, 1.);
  float gust = noise(vec2(q.x * 3.1 + q.y * 4.41 - time * .48, time * .51)) - .5;
  float flutter = noise(vec2(q.x * 17. + time * .61, q.y * 14. - time * .39)) - .5;
  vec2 drift = vec2(1., -.59) * (.013 * gust + .0029 * flutter);
  drift.y += .003 * sin(q.x * 6. + q.y * 7. - .69 * time);
  vec2 canopy = st + mouse * .014 + drift;
  vec2 grove = st + mouse * .008 - drift * .96;
  vec3 color = texture2D(sky, st + mouse * .003 + drift * .16).rgb;
  color = composite(color, texture2D(middle, grove));
  color = composite(color, texture2D(front, canopy));

  vec2 delta = (st - vec2(.761, .237) + mouse * .011) * vec2(aspect, 1.);
  float d = length(delta) / min(1., aspect * 1.38);
  vec2 dir = delta / max(.00001, length(delta));
  // Dappled shadows cast through gaps in the canopy. No regular spoke pattern.
  float shafts = fbm(dir * 5.8 + .25 * sin(time * .52));
  float light = pow(shafts, 2.7) * (.92 + gust * .11);
  float halo = .43 * exp(-d * 4.6) + .72 * exp(-d * 23.);
  float bloom = (light + .077) * exp(-d * 3.);
  vec3 sunny = vec3(1., .96, .66);
  color = mix(color, sunny, min(.91, halo * .68 + bloom * .71));
  color += vec3(.97, .91, .67) * (.72 * halo + bloom * .43);
  color += vec3(.24, .25, .20) * exp(-d * 7.);
  color *= 1. - .53 * dot(uv - .5, uv - .5);
  gl_FragColor = vec4(color + grain() * .58, 1.);
}`

const sea = `
float water(vec2 p, float t) {
  vec2 uv0 = p * vec2(.022, .037);
  vec2 drift = vec2(.002, -.024) * t;
  float wave = texture2D(wind, uv0 + drift).b - .5;
  vec2 uv1 = mat2(.95, -.27, .27, .95) * uv0 * 2.06 + .013 * wave;
  float chop = texture2D(wind, uv1 + vec2(-.009, -.037) * t).b - .5;
  float ripple = texture2D(wind, uv0 * 5.61 + .016 * chop + drift * 2.12).b - .5;
  vec2 crossCurrent = mat2(.83, .55, -.55, .83) * uv0 * 14.17;
  float capillary = texture2D(wind, crossCurrent + drift * 3.4 + .036 * ripple).b - .5;
  return wave + .45 * chop + .19 * ripple + .087 * capillary;
}

vec3 ocean(vec2 p, float aspect) {
  float d = p.y - .576;
  float z = 2.6 / (d + .009);
  vec2 plane = vec2((p.x - .5) * aspect, -.64) * z;
  float t = time * .63;
  float clear = smoothstep(.0, .136, d);
  float shoal = smoothstep(.095, .487, d);
  float height = water(plane, t);
  // Finite differences widen towards the horizon to avoid aliasing sub-pixel
  // wave fronts. Each octave fades smoothly into its mip levels in the distance.
  float dx = max(.013, z / dimensions.y);
  float dz = max(.014, dx * 1.45);
  vec2 slope = vec2(
    (water(plane + vec2(dx, 0.), t) - height) / dx,
    (water(plane + vec2(0., dz), t) - height) / dz
  );
  vec3 normal = normalize(vec3(-slope.x * .64, 1., -slope.y * .57));
  vec3 eye = normalize(vec3(-plane.x, 2.6, -plane.y));
  vec3 reflected = reflect(-eye, normal);
  float fresnel = .062 + .938 * pow(clamp(1. - dot(eye, normal), 0., 1.), 4.);
  float sky = smoothstep(-.23, .78, reflected.y);
  vec3 reflection = mix(vec3(.187, .673, .91), vec3(.58, .88, .991), 1. - sky);
  vec3 deep = mix(vec3(.018, .194, .421), vec3(.009, .566, .757), sky);
  vec3 coast = mix(vec3(.006, .486, .579), vec3(.27, .875, .794), sky);
  float crest = smoothstep(-.24, .26, height);
  vec3 waterColor = mix(deep, coast, shoal);
  waterColor += vec3(.025, .143, .125) * crest;
  vec3 color = mix(waterColor, reflection, .13 + .48 * fresnel);

  // Scattered sunlight broadens at shallow viewing angles, leaving a soft
  // path across the water with a few small clipped highlights.
  float sunX = (.78 - p.x) * aspect;
  vec3 halfVector = normalize(vec3(sunX * .66, 1., .15 + d * .41));
  float light = clamp(dot(normal, halfVector), 0., 1.);
  float glitter = pow(light, mix(86., 213., clear)) * (.32 + .83 * clear);
  float haze = exp(-sunX * sunX * 10.) * (.2 - d * .27);
  color += vec3(1., .99, .946) * (glitter + haze);
  color = mix(vec3(.084, .405, .691), color, .12 + .88 * smoothstep(.001, .044, d));
  color += (noise(vec2(plane.x * .37, d * 491. - t * .79)) - .5) * .081 * (1. - clear);

  // Foam gathers on wave crests. The second noise field opens small pockets
  // of clear water in the froth, independent of the direction of the swell.
  if (d > .11) {
    vec2 flow = plane + vec2(t * .081, -t * .50) + vec2(.46, .27) * height;
    float turbulent = fbm(flow * vec2(1.56, 2.43));
    float froth = fbm(flow * 7.94 - t * .08 + turbulent * 1.72);
    float pockets = noise(flow * 41. + froth * 3.);
    float head = .47 * crest + .74 * turbulent + .29 * froth + .37 * shoal;
    float crestFoam = smoothstep(1.01, 1.26, head) * smoothstep(.135, .411, d);
    float foam = crestFoam * (.72 + .23 * froth) + .26 * crestFoam * pockets;
    color = mix(color, vec3(.934, .993, .987), clamp(foam, 0., 1.));
  }
  return color;
}
void main() {
  float aspect = dimensions.x / dimensions.y;
  vec2 p = (uv - .5) * .98 + .5 + mouse * .008;
  vec3 color;
  if (p.y < .576) {
    vec2 q = p * vec2(aspect, 1.);
    float erode = fbm(q * 48.);
    float billow = fbm(q * 16. - time * .021);
    vec2 clouds = p + vec2(.008 * sin(time * .077), .0);
    clouds += .049 * vec2(billow - .5, erode - .5) + (noise(q * 202.) - .5) * .0036;
    color = texture2D(sky, p).rgb;
    float cirrus = smoothstep(.48, .86, fbm(q * vec2(2.3, 15.) - time * .022 + .4 * billow));
    color += vec3(.30, .23, .12) * cirrus;
    vec4 cloud = texture2D(middle, clouds);
    color = composite(color, cloud) + (erode - .46) * .126 * cloud.a;
    color = composite(color, texture2D(front, p));
    color += vec3(.15, .098, .02) * exp(-length(q - vec2(.78 * aspect, .37)) * 3.);
  } else {
    color = ocean(p, aspect);
  }
  color *= 1. - .316 * dot(uv - .5, uv - .5);
  gl_FragColor = vec4(color + grain() * .57, 1.);
}`

// A seamless height field built from waves travelling in many directions.
// Integer spatial frequencies keep opposite edges continuous at every mip.
function heightMap(pixels: Uint8Array) {
  const spectrum = new Float32Array(256 * 256)
  const sine = Float32Array.from({ length: 256 }, (_, n) => Math.sin(Math.PI * n / 128))
  for (let wave = 1; wave <= 48; wave++) {
    const scale = 3 + wave * .66
    const kx = Math.round(Math.sin(wave * 31.9517) * scale * .69)
    const ky = Math.round(scale * (1 + .46 * Math.cos(wave * 14.1731)))
    const phi = Math.round(128 + 124 * Math.sin(wave * 926.427))
    const amplitude = 210 / (scale ** 1.38)
    for (let y = 0; y < 256; y++) {
      const offset = ky * y + phi
      for (let x = 0; x < 256; x++) {
        spectrum[y * 256 + x] += amplitude * sine[(offset + kx * x) & 255]
      }
    }
  }
  for (let n = 0; n < spectrum.length; n++) pixels[n * 4 + 2] = Math.max(0, Math.min(255, Math.round(spectrum[n] + 127)))
}

export function renderer(gl: WebGLRenderingContext, scene: Season) {
  const program = gl.createProgram()!
  const buffer = gl.createBuffer()
  const textures: WebGLTexture[] = []
  const dispose = () => {
    textures.forEach(texture => gl.deleteTexture(texture))
    gl.deleteBuffer(buffer)
    gl.deleteProgram(program)
  }
  function attach(type: number, source: string) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  attach(gl.VERTEX_SHADER, vertex)
  attach(gl.FRAGMENT_SHADER, common + [meteorShower, sunshine, sea][scene])
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const error = gl.getAttachedShaders(program)?.map(s => gl.getShaderInfoLog(s)).join(' ')
    dispose()
    throw new Error(error || 'WebGL program unavailable')
  }
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const location = gl.getAttribLocation(program, 'position')
  gl.enableVertexAttribArray(location)
  gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  for (const [i, name] of ['sky', 'middle', 'front', 'wind'].entries()) {
    const texture = gl.createTexture()!
    textures.push(texture)
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    const wrap = i === 3 ? gl.REPEAT : gl.CLAMP_TO_EDGE
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
    gl.uniform1i(gl.getUniformLocation(program, name), i)
  }
  const pixels = new Uint8Array(256 * 256 * 4)
  let seed = 2026
  for (let i = 0; i < pixels.length; i += 4) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    pixels[i] = seed >>> 24
    pixels[i + 1] = (seed >>> 8) & 255
    pixels[i + 3] = 255
  }
  if (scene === 2) heightMap(pixels)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  if (scene === 2) {
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  }
  const dimensions = gl.getUniformLocation(program, 'dimensions')
  const mouse = gl.getUniformLocation(program, 'mouse')
  const time = gl.getUniformLocation(program, 'time')

  return {
    upload(layers: Layers) {
      layers.forEach((layer, i) => {
        gl.activeTexture(gl.TEXTURE0 + i)
        gl.bindTexture(gl.TEXTURE_2D, textures[i])
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer)
      })
    },
    frame(t: number, x: number, y: number) {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
      gl.uniform2f(dimensions, gl.drawingBufferWidth, gl.drawingBufferHeight)
      gl.uniform2f(mouse, x, y)
      gl.uniform1f(time, t)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose,
  }
}
