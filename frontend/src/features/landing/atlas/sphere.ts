// The two Documentary previews share the Bow River camera and a 231° central meridian.
export type Camera = { yaw: number; pitch: number; fov: number };
export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
export const rad = Math.PI / 180;
export function lens(fov: number, width: number, height: number) {
  const ratio = width / height;
  const x = Math.tan((rad * fov) / 2) * Math.min(1, ratio ** 0.72);
  return [x, x / ratio];
}

export function project(view: Camera, yaw: number, pitch: number, aspect: number) {
  const a = rad * (yaw - view.yaw),
    b = rad * pitch,
    p = rad * view.pitch;
  const x = Math.cos(b) * Math.sin(a),
    y = Math.cos(b) * Math.cos(a),
    z = Math.sin(b);
  const d = y * Math.cos(p) + z * Math.sin(p);
  if (d < 0.05) return null;
  const [u, v] = lens(view.fov, aspect, 1);
  return { x: 0.5 + x / (2 * u * d), y: 0.5 - (z * Math.cos(p) - y * Math.sin(p)) / (2 * v * d) };
}

// Draw the same view on both sides of the divider. Only move the divider in screen space.
export function sphere(canvas: HTMLCanvasElement, photos: HTMLImageElement[]) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: false });
  if (!gl) return software(canvas, photos);
  if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < photos[0].naturalWidth) return;
  const program = gl.createProgram()!;
  function shader(type: number, source: string) {
    const s = gl!.createShader(type)!;
    gl!.shaderSource(s, '#version 300 es\nprecision highp float;\n' + source);
    gl!.compileShader(s);
    if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) throw Error('Shader unavailable');
    gl!.attachShader(program, s);
    gl!.deleteShader(s);
  }
  shader(
    gl.VERTEX_SHADER,
    'out vec2 v;void main(){v=vec2(gl_VertexID==1?3.:-1., gl_VertexID==2?3.:-1.);gl_Position=vec4(v,0.,1.);}',
  );
  shader(
    gl.FRAGMENT_SHADER,
    `
    in vec2 v; out vec4 color;
    uniform sampler2D base,plan;
    uniform float divider;
    uniform vec2 lens;
    uniform vec3 front,rightDir,up;
    uniform bool illustrate;
    uniform sampler2D inkBase,inkPlan;
    const vec3 weights=vec3(.24,.64,.12);
    vec3 plate(sampler2D scene, sampler2D drawing, vec2 uv, vec2 dx, vec2 dy) {
      vec3 c = textureGrad(scene, uv, dx, dy).rgb;
      if (!illustrate) return c;
      // Keep all hard edges in the 4K map's coordinates. Sample the illustration
      // as a local colour wash so small AI displacements never double an edge.
      vec3 paint = textureLod(drawing, uv, 3.5).rgb;
      vec3 l = textureGrad(scene, uv - dx, dx, dy).rgb;
      vec3 r = textureGrad(scene, uv + dx, dx, dy).rgb;
      vec3 u = textureGrad(scene, uv - dy, dx, dy).rgb;
      vec3 b = textureGrad(scene, uv + dy, dx, dy).rgb;
      vec3 local = (l+r+u+b) * .25;
      vec3 avg = textureLod(scene,uv,3.1).rgb;
      vec3 wash = mix(c,local,.32);
      float gray = dot(c, weights);
      float lum = dot(wash,weights);
      float mean = dot(avg,weights);
      float green = smoothstep(.009,.082,min(wash.g-wash.r+.04,wash.g-wash.b));
      float clay = smoothstep(.010,.108, wash.r-wash.g);
      float water = smoothstep(.013,.080,min(wash.g-wash.r,wash.b-wash.r))*(1.-smoothstep(.2,.55,lum));
      float glass = smoothstep(.010,.10, wash.b-wash.r);
      vec3 tint = mix(vec3(1.,.91,.76),vec3(.63,.77,.83),glass);
      tint = mix(tint,vec3(1.,.71,.44),clay);
      tint = mix(tint,vec3(.91,.98,.32),green);
      tint = mix(tint,vec3(.40,.77,.72),water);
      float value = lum*1.04+.106+ .34*(gray-mean);
      value = mix(value, floor(value*14.+.5)/14., .28);
      vec3 baseInk = tint / dot(tint,weights) * value;
      float fidelity = 1.-smoothstep(.04,.18,abs(mean+.135-dot(paint,weights)));
      vec3 colorWash = paint + (gray-mean)*1.30;
      vec3 printColor = mix(baseInk, colorWash, .50*fidelity);
      vec2 grad = vec2(dot(r-l,weights),dot(u-b,weights));
      float h = dot(local-c,weights);
      float edge = smoothstep(.042,.31, length(grad)*.74 + 2.6*h);
      vec3 print = mix(printColor + .44*(c-local),vec3(.22,.16,.12),.70*edge);
      float sky = (1.-smoothstep(.496,.501,uv.y)) * smoothstep(.47,.73,lum);
      return mix(print,vec3(1.,.955,.873)+ .16*(paint-vec3(1.,.87,.72)),sky);
    }
    void main(){
      vec3 d=normalize(front+v.x*lens.x*rightDir+v.y*lens.y*up);
      vec2 uv=vec2(.5+(atan(d.x,d.y)-radians(231.))/6.28318530718,.5-asin(clamp(d.z,-1.,1.))/3.14159265359);
      vec2 dx=dFdx(uv),dy=dFdy(uv);
      dx.x-=round(dx.x); dy.x-=round(dy.x);
      color=vec4(v.x<divider ? plate(base,inkBase,uv,dx,dy) : plate(plan,inkPlan,uv,dx,dy), 1.);
    }
  `,
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('Panorama unavailable');
  gl.useProgram(program);
  const loc = (name: string) => gl.getUniformLocation(program, name);
  // Two independent settings share a camera. Never bind proposed artwork on the existing side.
  function bind(photo: HTMLImageElement, index: number) {
    if (!gl) throw Error('Missing graphics context');
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + index);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, photo);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(loc(['base', 'plan', 'inkBase', 'inkPlan'][index]), index);
    return texture;
  }
  const textures = photos.map(bind);
  function dispose() {
    textures.forEach((tex) => gl!.deleteTexture(tex));
    gl!.deleteProgram(program);
  }
  if (gl.getError() !== gl.NO_ERROR) {
    dispose();
    return;
  }
  const u = {
    lens: loc('lens'),
    front: loc('front'),
    right: loc('rightDir'),
    up: loc('up'),
    illustrate: loc('illustrate'),
    split: loc('divider'),
  };
  return {
    dispose,
    addArt(images: HTMLImageElement[]) {
      if (textures.length > 2) return;
      const pair = images.map((photo, i) => bind(photo, i + 2));
      if (gl.getError() !== gl.NO_ERROR) {
        pair.forEach((texture) => gl.deleteTexture(texture));
        throw Error('Illustrations unavailable');
      }
      textures.push(...pair);
    },
    draw(camera: Camera, split: number, illustrated: boolean) {
      if (!canvas.clientWidth || !canvas.clientHeight) return;
      const ratio = Math.min(
        window.devicePixelRatio || 1,
        2,
        2560 / canvas.clientWidth,
        1600 / canvas.clientHeight,
      );
      const w = Math.round(canvas.clientWidth * ratio),
        h = Math.round(canvas.clientHeight * ratio);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const [fx, fy] = lens(camera.fov, w, h);
      const a = camera.yaw * rad,
        b = camera.pitch * rad;
      const x = Math.sin(a),
        y = Math.cos(a),
        c = Math.cos(b),
        s = Math.sin(b);
      gl.viewport(0, 0, w, h);
      gl.uniform2f(u.lens, fx, fy);
      gl.uniform3f(u.front, x * c, y * c, s);
      gl.uniform3f(u.right, y, -x, 0);
      gl.uniform3f(u.up, -x * s, -y * s, c);
      gl.uniform1f(u.split, split * 0.02 - 1);
      gl.uniform1i(u.illustrate, Number(illustrated && textures.length === 4));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

// Software projection keeps the same lens, locations and split on devices without WebGL2.
// Only render when the user interacts. Refine the final frame once movement stops.
function software(canvas: HTMLCanvasElement, photos: HTMLImageElement[]) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  const temp = document.createElement('canvas');
  const width = (temp.width = Math.min(3072, photos[0].naturalWidth));
  const height = (temp.height = width / 2);
  const source = temp.getContext('2d', { willReadFrequently: true })!;
  const pixels = photos.map((photo) => {
    source.drawImage(photo, 0, 0, width, height);
    return new Uint32Array(source.getImageData(0, 0, width, height).data.buffer);
  });
  temp.width = temp.height = 1;
  // Low-power fallback uses the matching artwork for colour only. Canvas
  // keeps the source detail, even on devices where WebGL is disabled.
  const art: Uint32Array[] = [];
  let useArt = false;
  function addArt(images: HTMLImageElement[]) {
    if (art.length) return;
    temp.width = width;
    temp.height = height;
    try {
      const pair = images.map((image, i) => {
        source.globalCompositeOperation = 'copy';
        source.filter = 'contrast(122%) brightness(116%)';
        source.drawImage(photos[i], 0, 0, width, height);
        source.globalCompositeOperation = 'color';
        source.filter = 'blur(10px)';
        source.globalAlpha = 0.76;
        source.drawImage(image, 0, 0, width, height);
        source.globalAlpha = 1;
        return new Uint32Array(source.getImageData(0, 0, width, height).data.buffer);
      });
      art.push(...pair);
    } finally {
      temp.width = temp.height = 1;
    }
  }
  let timer = 0;
  let output: ImageData;
  function paint(camera: Camera, split: number, budget: number) {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    const scale = Math.min(1.5, Math.sqrt(budget / (canvas.clientWidth * canvas.clientHeight)));
    const w = Math.round(canvas.clientWidth * scale),
      h = Math.round(canvas.clientHeight * scale);
    if (!output || canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      output = ctx!.createImageData(w, h);
    }
    const out = new Uint32Array(output.data.buffer);
    const sources = useArt ? art : pixels;
    const [sx, sy] = lens(camera.fov, w, h);
    const p = camera.pitch * rad,
      s = Math.sin(p),
      c = Math.cos(p);
    const centre = (camera.yaw - 231) / 360 + 2.5;
    const edge = Math.round((w * split) / 100);
    const rays = new Float64Array(w);
    for (let x = 0; x < w; x++) rays[x] = (((x + 0.5) * 2) / w - 1) * sx;
    for (let y = 0, index = 0; y < h; y++) {
      const t = (1 - (2 * (y + 0.5)) / h) * sy;
      const north = c - t * s,
        up = s + t * c;
      for (let x = 0; x < w; x++) {
        const east = rays[x];
        const angle = centre + Math.atan2(east, north) / (2 * Math.PI);
        const u = Math.floor((angle - Math.floor(angle)) * width);
        const v = Math.min(
          height - 1,
          Math.floor((0.5 - Math.atan2(up, Math.sqrt(east * east + north * north)) / Math.PI) * height),
        );
        out[index++] = sources[x < edge ? 0 : 1][v * width + u];
      }
    }
    ctx!.putImageData(output, 0, 0);
  }
  return {
    addArt,
    draw(camera: Camera, split: number, illustrated: boolean) {
      useArt = illustrated && art.length === 2;
      window.clearTimeout(timer);
      paint(camera, split, 280000);
      timer = window.setTimeout(() => paint(camera, split, 1550000), 130);
    },
    dispose() {
      window.clearTimeout(timer);
      pixels.length = art.length = 0;
    },
  };
}
