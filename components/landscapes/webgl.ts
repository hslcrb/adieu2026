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
  vec2 st = (uv - .5) * .946 + .5;
  vec2 shake = vec2(
    sin(st.y * 16.7 + time * 1.1) + .51 * cos(st.x * 27. + time * 1.26),
    cos(st.x * 16. + time * 1.44)
  );
  vec2 breeze = vec2(
    .0056 * sin(st.y * 8. - time * .88) + .0066 * sin(st.x * 8. - time * 1.2),
    .0031 * sin(st.x * 11. + time)
  );
  vec2 canopy = st + mouse * .018 + breeze + shake * .0024;
  vec2 grove = st + mouse * .009 + shake * .0017 - breeze * .64;
  vec3 color = texture2D(sky, st + mouse * .004 + breeze * .24).rgb;
  color = composite(color, texture2D(middle, grove));
  color = composite(color, texture2D(front, canopy));

  vec2 delta = (st - vec2(.759, .233) + mouse * .012) * vec2(aspect, 1.);
  float dist = length(delta);
  float a = atan(delta.y, delta.x);
  float rays = fbm(vec2(8. * a + .2 * sin(time), time * .31));
  float sharp = pow(.5 + .5 * cos(a * 12. + .11 * sin(time)), 15.);
  float glow = .58 * exp(-dist * 7.) + .66 * exp(-dist * 18.);
  vec3 light = vec3(1., .94, .63);
  color += light * (glow + (.66 * pow(rays, 2.) + .48 * sharp) * exp(-dist * 3.5));
  color += light * .11 * rays * (1. + sin(time * .86) * .18);
  color *= 1. - .66 * dot(uv - .5, uv - .5);
  gl_FragColor = vec4(color + grain(), 1.);
}`

const sea = `
float swell(vec2 p, float t) {
  return .34 * sin(p.y * 1.54 - t * 1.36 + .71 * sin(p.x * .93 + t * .61))
    + .25 * sin(p.y * 2.87 + p.x * .93 - t * 1.92)
    + .18 * sin(p.y * 4.9 - p.x * .82 - t * 2.4)
    + .47 * fbm(p * vec2(1.86, 3.2) + vec2(.4, -1.93) * t);
}

vec3 ocean(vec2 p, float aspect) {
  float d = p.y - .576;
  float z = 1. / (d + .024);
  vec2 plane = vec2((p.x - .5) * aspect, -.60) * z * 3.;
  float view = smoothstep(.0, .11, d);
  float shallow = smoothstep(.14, .461, d);
  float t = time * .74;
  float y = swell(plane, t);
  float chop = fbm(plane * 4. - vec2(.86, t * 3.));
  float crest = y + chop * .4;
  float delta = .053;
  vec2 grad = vec2(swell(plane + vec2(delta, 0.), t), swell(plane + vec2(0., delta), t)) - y;
  vec3 normal = normalize(vec3(grad.x * 6., 1., grad.y * 4.7));
  float skyBlue = clamp(.49 + normal.z * .82 + (chop - .5) * .52, .0, 1.);
  vec3 deep = mix(vec3(.012, .24, .57), vec3(.01, .67, .87), skyBlue);
  vec3 coast = mix(vec3(.015, .60, .68), vec3(.46, .93, .87), skyBlue);
  vec3 color = mix(deep, coast, shallow);
  color += vec3(.26, .31, .26) * smoothstep(.68, .91, skyBlue);

  float breakers = smoothstep(.68, 1.08, crest + .38 * shallow);
  float bubbles = fbm(plane * 8. + vec2(t * .34, -t * 2.72));
  float foam = smoothstep(.82, 1.17, bubbles + breakers * .86) * (.4 + shallow * .56);
  color = mix(color, vec3(.9, .99, 1.), foam);
  float glint = clamp(dot(normal, normalize(vec3((p.x - .788) * .84, 1., .21))), 0., 1.);
  float specular = pow(glint, 270.) * (1. + chop);
  color = mix(vec3(.04, .46, .73), color, .29 + view * .71);
  color += vec3(.97, 1., 1.) * specular;
  return color;
}
void main() {
  float aspect = dimensions.x / dimensions.y;
  vec2 p = (uv - .5) * .98 + .5 + mouse * .008;
  vec3 color;
  if (p.y < .576) {
    vec2 q = p * vec2(aspect, 1.);
    float erode = fbm(q * 44.);
    float billow = fbm(q * 18. - time * .035);
    vec2 clouds = p + vec2(.007 * sin(time * .083), .0);
    clouds += .036 * vec2(billow - .5, erode - .5) + (noise(q * 185.) - .5) * .004;
    color = texture2D(sky, p).rgb;
    float cirrus = smoothstep(.50, .84, fbm(q * vec2(2.3, 15.) - time * .022));
    color += vec3(.34, .24, .12) * cirrus;
    color = composite(color, texture2D(middle, clouds));
    color = composite(color, texture2D(front, p));
  } else {
    color = ocean(p, aspect);
  }
  color *= 1. - .45 * dot(uv - .5, uv - .5);
  gl_FragColor = vec4(color + grain(), 1.);
}`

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
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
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
