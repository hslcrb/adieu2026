// Produce an evolving, translucent fog texture. Keep glyphs as selectable HTML.
// The Canvas2D compositor reuses one small texture across the three lines.
export function createMist() {
  const source = document.createElement('canvas')
  source.width = source.height = 192
  const gl = source.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  })
  if (!gl) return null
  const program = gl.createProgram()
  if (!program) return null
  const vertex = `#version 300 es
  out vec2 uv;
  void main(){
    vec2 p = vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
    uv = p;
    gl_Position = vec4(2.*p-1.,0.,1.);
  }`
  const fragment = `#version 300 es
  precision highp float;
  in vec2 uv;
  out vec4 fog;
  uniform float time;
  float hash(vec2 p){
    vec3 a = fract(p.xyx * vec3(.1031,.11369,.13787));
    a += dot(a,a.yzx+19.19);
    return fract((a.x+a.y)*a.z);
  }
  float noise(vec2 p) {
    vec2 a=floor(p), b=fract(p);
    b=b*b*(3.-2.*b);
    return mix(mix(hash(a),hash(a+vec2(1.,0.)),b.x),
               mix(hash(a+vec2(0.,1.)),hash(a+1.),b.x),b.y);
  }
  float clouds(vec2 p) {
    float n=0.;
    float w=.52;
    for(int i=0;i<5;i++){
      n+=w*noise(p);
      p=mat2(1.63,1.23,-1.23,1.63)*p+12.9;
      w*=.51;
    }
    return n;
  }
  void main(){
    vec2 p=uv*2.-1.;
    float edge=1.-smoothstep(.04,1.,dot(p,p));
    vec2 drift=vec2(time*.12,-time*.36);
    vec2 curl=vec2(clouds(p*1.75+drift),clouds(p*1.6-drift.yx+4.3));
    float n=clouds(p*2.7+curl*2.1+drift);
    float alpha=edge*smoothstep(.22,.92,n);
    vec3 light=mix(vec3(.94,.77,.95),vec3(1.,.98,.92),smoothstep(.32,.86,n));
    fog=vec4(light*alpha,alpha);
  }`
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) {
      gl.deleteProgram(program)
      return null
    }
    gl.shaderSource(shader, code)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }
  gl.useProgram(program)
  const uniform = gl.getUniformLocation(program, 'time')
  const sheet = document.createElement('canvas')
  sheet.width = sheet.height = source.width
  const ink = sheet.getContext('2d')!
  ink.globalCompositeOperation = 'copy'
  let last = -1
  return {
    frame(t: number) {
      if (gl.isContextLost() || !gl.isProgram(program)) return null
      if (t < last || t - last >= 1 / 20) {
        gl.uniform1f(uniform, t)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        ink.drawImage(source, 0, 0)
        last = t
      }
      return sheet
    },
    dispose() {
      gl.deleteProgram(program)
    },
  }
}
