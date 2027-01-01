/*
 * Perspective globe and vehicle renderer. No network or DOM dependencies other
 * than the two detached canvases. All positions are in backing-store pixels.
 *
 * Supply an equirectangular, north-up world texture. Additional tiles are
 * north-up geographic images, not Web Mercator. They are layered in order.
 */
;(() => {
  'use strict'

  const SLOT_COUNT = 8
  const DEG = Math.PI / 180
  const TAU = Math.PI * 2
  const vehicleStyles = {
    Plane: { center: 0.115, pitch: 30, color: '#f8fcff' },
    Train: { center: 0.085, pitch: 39, color: '#fcfbf9' },
    Boat: { center: 0.15, pitch: 40, color: '#fffdf7' },
    Car: { center: 0.126, pitch: 36, color: '#ffbd15' },
  }

  function smooth(x, lo, hi) {
    const u = Math.min(1, Math.max(0, (x - lo) / (hi - lo)))
    return u * u * (3 - 2 * u)
  }
  function canvas(w, h) {
    const result = document.createElement('canvas')
    result.width = w
    result.height = h
    return result
  }
  function scaleImage(image, maxSize) {
    const w = image.naturalWidth || image.width,
      h = image.naturalHeight || image.height
    if (!(w && h)) throw new Error('Map image not decoded')
    const ratio = maxSize / Math.max(w, h)
    if (ratio >= 1) return image
    const scaled = canvas(Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio)))
    scaled.getContext('2d').drawImage(image, 0, 0, scaled.width, scaled.height)
    return scaled
  }

  const worldVertex = `#version 300 es
  void main() {
    vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(corner*2.0-1.0,0.0,1.0);
  }`

  // Spell out the sampler indices so WebGL implementations do not need
  // dynamic sampler array indexing. Explicit derivatives prevent seam artifacts.
  const shaderSlots = (fn) => Array.from({ length: SLOT_COUNT }, (_, i) => fn(i)).join('\n')
  const worldFragment = `#version 300 es
  precision highp float;
  precision highp sampler2D;

  uniform sampler2D world;
  uniform mat3 axis;
  uniform vec4 params;
  uniform vec2 centerPx, resolution;
  uniform float focal;
  ${shaderSlots((i) => `uniform sampler2D image${i}; uniform vec4 bounds${i}; uniform float alpha${i};`)}
  out vec4 outColor;

  vec3 overlayMap(vec3 base, vec2 geo, sampler2D page, vec4 bbox, float amount, vec2 gx, vec2 gy) {
    vec2 delta=geo-bbox.xy;
    delta.x=mod(delta.x+180.0,360.0)-180.0;
    vec2 xy=delta*bbox.zw+0.5;
    vec2 margin=min(xy,1.0-xy);
    float a=smoothstep(0.004,0.127,min(margin.x,margin.y))*amount;
    if(a<0.0001) return base;
    vec4 sampleColor=textureGrad(page,xy,gx*bbox.zw,gy*bbox.zw);
    vec3 c=sampleColor.rgb;
    float luma=dot(c,vec3(0.24,0.59,0.17));
    vec3 sat=mix(vec3(luma),c,1.14);
    sat=clamp((sat-0.18)*1.038+0.188,0.0,1.0);
    float water=1.0-smoothstep(0.005,0.062,c.r-c.b);
    float black=1.0-smoothstep(0.01,0.119,luma);
    sat=mix(sat,sat*vec3(0.81,1.0,1.08)+vec3(0.005,0.025,0.041),water*black);
    float blue=1.0-smoothstep(0.015,0.064,distance(c,vec3(0.094,0.17255,0.302)));
    float wet=(1.0-smoothstep(0.17,0.29,luma))*smoothstep(0.008,0.078,c.b-c.r);
    sat=mix(sat,vec3(0.058,0.124,0.207),0.47*wet+0.45*blue);
    return mix(base,sat,a*sampleColor.a);
  }
  float starNoise(vec2 xy) {
    vec3 p=fract(vec3(xy.xyx)*0.1031);
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  void main() {
    // Camera coordinates in a local east, north, out-of-Earth basis.
    float d=params.x, c=params.y, s=params.z, high=params.w;
    vec2 pixel=vec2(gl_FragCoord.x,resolution.y-gl_FragCoord.y);
    vec2 xy=(pixel-centerPx)*vec2(1.0,-1.0)/focal;
    vec3 dir=vec3(xy.x,xy.y*c+s,xy.y*s-c);
    vec3 eye=vec3(0.0,-d*s,1.0+d*c);
    float b=c+d-xy.y*s;
    float det=b*b-dot(dir,dir)*d*(2.0*c+d);
    float hit=b>0.0?det:-1.0;
    float edge=hit*295.0;
    vec2 screenUV=pixel/resolution;
    vec2 r=screenUV-0.5;
    float vignette=1.0-0.39*dot(r,r);
    float bg=1.0-min(1.0,length(r)*1.3);
    vec3 sky=vec3(0.012,0.024,0.058)+bg*vec3(0.01,0.06,0.123);
    float star=starNoise(floor(pixel*0.69));
    sky+=smoothstep(0.99935,1.0,star)*(0.34+0.1*star);
    sky+=vec3(0.075,0.23,0.45)*exp(min(0.0,edge*0.108))
        +vec3(0.25,0.41,0.55)*exp(min(0.0,edge*0.58));

    // Rationalized ray/sphere intersection avoids cancellation during zoom.
    float t=d*(2.0*c+d)/max(0.00001,b+sqrt(max(0.0,det)));
    vec3 n=eye+dir*t;
    vec3 g=axis*n;
    vec2 geo=degrees(vec2(atan(g.y,g.x),atan(g.z,length(g.xy))));
    vec2 gx=dFdx(geo), gy=dFdy(geo);
    if(abs(gx.x)>180.0) gx.x-=sign(gx.x)*360.0;
    if(abs(gy.x)>180.0) gy.x-=sign(gy.x)*360.0;
    if(hit< -0.005) {outColor=vec4(sky*vignette,1.0);return;}
    vec2 scale=vec2(1.0/360.0,-1.0/180.0);
    vec2 loc=geo*scale+0.5;
    vec3 texel=textureGrad(world,loc,gx*scale,gy*scale).rgb;
    float sea=smoothstep(0.016,0.14,texel.b-texel.r);
    texel=mix(texel*vec3(0.92,0.95,0.91),texel*vec3(0.49,0.72,0.79)+vec3(0.008,0.01,0.029),sea);
    ${shaderSlots((i) => `if(alpha${i}>0.001) texel=overlayMap(texel,geo,image${i},bounds${i},alpha${i},gx,gy);`)}
    float mu=clamp(-dot(normalize(dir),n),0.0,1.0);
    float haze=pow(1.0-mu,3.0);
    float diffuse=dot(n,vec3(-0.38,0.47,0.78));
    texel*=vec3(1.018,1.022,1.03)*mix(0.98-0.053*screenUV.y,clamp(0.74+0.34*diffuse,0.51,1.04),high);
    texel+=vec3(0.002,0.008,0.022);
    texel=mix(texel,vec3(0.45,0.65,0.96),0.68*haze*high+0.13*haze);
    texel+=vec3(0.21,0.34,0.52)*pow(1.0-mu,11.0)*high;
    texel*=vignette;
    float portrait=step(resolution.x,resolution.y);
    texel*=1.0-mix(0.32,0.45,portrait)*smoothstep(mix(0.73,0.642,portrait),1.0,screenUV.y);
    texel*=1.0-0.31*portrait*(1.0-smoothstep(0.02,0.344,screenUV.y));
    outColor=vec4(mix(sky*vignette,texel,smoothstep(-0.8,0.9,edge)),1.0);
  }`

  const vehicleVertex = `#version 300 es
  layout(location=0) in vec3 position;
  layout(location=1) in vec3 normal;
  layout(location=2) in vec3 albedo;
  uniform mat3 rotation;
  uniform float elevation;
  out vec3 normalView, base;
  void main() {
    vec3 p=rotation*(position-vec3(0.0,0.0,elevation));
    gl_Position=vec4(1.33*p.xy/(1.0-p.z*0.11),-p.z,1.0);
    normalView=rotation*normal;
    base=albedo;
  }`

  const vehicleFragment = `#version 300 es
  precision highp float;
  in vec3 normalView, base;
  out vec4 outColor;
  void main() {
    vec3 n=normalize(normalView);
    if(n.z<0.0) n*=-1.0;
    vec3 light=normalize(vec3(-0.44,0.63,0.84));
    vec3 halfway=normalize(vec3(0.0,0.0,1.0)+light);
    float spec=pow(max(0.0,dot(halfway,n)),29.0);
    float rim=pow(max(0.0,1.0-n.z),3.0);
    vec3 lit=base*(0.61+0.52*max(0.0,dot(n,light))+0.071*max(0.0,n.y));
    lit+=vec3(0.14,0.18,0.21)*spec+vec3(0.105,0.146,0.18)*rim;
    outColor=vec4(lit,1.0);
  }`

  function program(gl, vertex, fragment) {
    const p = gl.createProgram()
    for (const [type, text] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, text)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(shader)
        gl.deleteShader(shader)
        gl.deleteProgram(p)
        throw new Error('Shader compilation failed: ' + message)
      }
      gl.attachShader(p, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(p)
      gl.deleteProgram(p)
      throw new Error('Shader linking failed: ' + message)
    }
    gl.useProgram(p)
    const u = {}
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); ++i) {
      const { name } = gl.getActiveUniform(p, i)
      u[name] = gl.getUniformLocation(p, name)
    }
    return { p, u }
  }

  function glCanvas(w, h, transparent) {
    const surface = canvas(w, h)
    const gl = surface.getContext('webgl2', {
      alpha: transparent,
      antialias: transparent,
      depth: transparent,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    })
    if (!gl) throw new Error('WebGL 2 unavailable')
    return gl
  }

  class Earth {
    constructor(image) {
      const gl = (this.gl = glCanvas(16, 16, false))
      const { p, u } = program(gl, worldVertex, worldFragment)
      this.p = p
      this.u = u
      this.axis = new Float32Array(9)
      this.textureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE)
      this.aniso = gl.getExtension('EXT_texture_filter_anisotropic')
      this.maps = new Map()
      this.tiles = []
      this.base = this.texture(image, true)
      gl.uniform1i(u.world, 0)
      for (let j = 0; j < SLOT_COUNT; ++j) gl.uniform1i(u['image' + j], j + 1)
    }

    texture(image, repeat) {
      const gl = this.gl
      const src = scaleImage(image, this.textureSize)
      const target = gl.TEXTURE_2D
      const tex = gl.createTexture()
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(target, tex)
      try {
        gl.texImage2D(target, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src)
        gl.texParameteri(target, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE)
        gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
        if (this.aniso) gl.texParameterf(target, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 2)
        gl.generateMipmap(target)
        const error = gl.getError()
        if (error !== gl.NO_ERROR) throw new Error('Texture upload failed (' + error + ')')
        return tex
      } catch (error) {
        gl.deleteTexture(tex)
        throw error
      }
    }

    setTiles(tiles) {
      this.tiles = []
      const valid = new Set()
      for (const { image, bbox, key } of tiles) {
        if (!image || !bbox || bbox.length !== 4 || !bbox.every(Number.isFinite)) continue
        const [west, south, east, north] = bbox
        const w = east - west + (east < west ? 360 : 0)
        const h = north - south
        if (!(w > 0 && w <= 360 && h > 0 && h <= 180)) continue
        const lon = west + w / 2,
          lat = (north + south) / 2
        const cos = Math.cos(lat * DEG)
        const center = [cos * Math.cos(lon * DEG), cos * Math.sin(lon * DEG), Math.sin(lat * DEG)]
        const size = Math.max(w * cos, h) * DEG
        const bounds = new Float32Array([lon, north - h / 2, 1 / w, -1 / h])
        const id = key ?? image
        this.tiles.push({ image, bounds, center, size, id })
        valid.add(id)
        const cached = this.maps.get(id)
        if (cached && cached.image !== image) this.drop(id)
      }
      for (const id of this.maps.keys()) if (!valid.has(id)) this.drop(id)
    }

    drop(id) {
      const tex = this.maps.get(id).texture
      if (tex) this.gl.deleteTexture(tex)
      this.maps.delete(id)
    }

    mapTexture(item) {
      const { image, id } = item
      let entry = this.maps.get(id)
      if (!entry) {
        let texture = null
        try {
          texture = this.texture(image, false)
        } catch (error) {
          console.error('Detail tile skipped', error)
        }
        entry = { image, texture }
      }
      this.maps.delete(id)
      this.maps.set(id, entry)
      return entry.texture || this.base
    }

    draw(ctx, cam) {
      const { gl, u } = this
      if (gl.isContextLost()) throw new Error('Globe context lost')
      const { width, height } = ctx.canvas
      if (gl.canvas.width !== width) gl.canvas.width = width
      if (gl.canvas.height !== height) gl.canvas.height = height
      gl.viewport(0, 0, width, height)
      this.axis.set(cam.east, 0)
      this.axis.set(cam.north, 3)
      this.axis.set(cam.center, 6)
      gl.uniformMatrix3fv(u.axis, false, this.axis)
      gl.uniform4f(u.params, cam.d, Math.cos(cam.tilt), Math.sin(cam.tilt), cam.high ?? 0)
      gl.uniform2f(u.centerPx, cam.cx, cam.cy)
      gl.uniform2f(u.resolution, width, height)
      gl.uniform1f(u.focal, cam.focal)

      // Cull offscreen overlays in spherical space and release old textures.
      const footprint = (Math.max(width, height) * cam.d) / cam.focal
      const visible = []
      for (const item of this.tiles) {
        const center = item.center,
          focus = cam.center
        const distance = Math.hypot(center[0] - focus[0], center[1] - focus[1], center[2] - focus[2])
        const alpha =
          smooth(footprint / item.size, 3.25, 1.15) *
          smooth((distance - 0.72 * item.size) / footprint, 2.6, 1.4)
        if (alpha > 0.001) visible.push({ item, alpha })
      }
      if (visible.length > SLOT_COUNT) {
        const importance = ({ item, alpha }) => alpha * Math.min(1, (2 * footprint) / item.size)
        const selected = new Set(
          visible
            .slice()
            .sort((a, b) => importance(b) - importance(a))
            .slice(0, SLOT_COUNT),
        )
        for (let j = visible.length - 1; j >= 0; --j) if (!selected.has(visible[j])) visible.splice(j, 1)
      }
      for (let j = 0; j < SLOT_COUNT; ++j) {
        const layer = visible[j]
        const tx = layer ? this.mapTexture(layer.item) : this.base
        gl.activeTexture(gl.TEXTURE1 + j)
        gl.bindTexture(gl.TEXTURE_2D, tx)
        if (layer) gl.uniform4fv(u['bounds' + j], layer.item.bounds)
        gl.uniform1f(u['alpha' + j], tx === this.base ? 0 : layer.alpha)
      }
      while (this.maps.size > SLOT_COUNT + 2) this.drop(this.maps.keys().next().value)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.base)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      ctx.drawImage(gl.canvas, 0, 0, width, height)
    }

    dispose() {
      for (const id of this.maps.keys()) this.drop(id)
      this.gl.deleteTexture(this.base)
      this.gl.deleteProgram(this.p)
    }
  }

  // Unpack each mesh only on first use. Flat normals retain the modeled
  // cockpit panes, rims, train windows, deck furniture and other small details.
  const meshes = new Map()
  function mesh(mode) {
    if (meshes.has(mode)) return meshes.get(mode)
    const packed = atob(window.TravelMeshes[mode])
    const view = new DataView(Uint8Array.from(packed, (ch) => ch.charCodeAt(0)).buffer)
    const vertices = new Float32Array((packed.length / 21) * 27)
    let offset = 0
    for (let i = 0; i < packed.length; i += 21) {
      const points = []
      for (let k = 0; k < 9; ++k) points.push(view.getInt16(i + 2 * k, true) / 64000)
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = points
      const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay)
      const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az)
      const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
      const length = Math.hypot(nx, ny, nz) || 1
      for (let k = 0; k < 9; k += 3) {
        vertices.set(
          [
            points[k],
            points[k + 1],
            points[k + 2],
            nx / length,
            ny / length,
            nz / length,
            view.getUint8(i + 18) / 255,
            view.getUint8(i + 19) / 255,
            view.getUint8(i + 20) / 255,
          ],
          offset,
        )
        offset += 9
      }
    }
    meshes.set(mode, vertices)
    return vertices
  }

  function vehicleMatrix(pitch, heading) {
    const cos = Math.cos(pitch * DEG)
    const sin = -Math.sin(pitch * DEG)
    // Adjust world yaw to preserve the projected heading on steep climbs.
    const yaw = Math.atan2(Math.sin(heading) * cos, Math.cos(heading))
    const a = Math.cos(yaw),
      b = Math.sin(yaw)
    return new Float32Array([a, -cos * b, -sin * b, b, cos * a, sin * a, 0, -sin, cos])
  }

  class Vehicles {
    constructor() {
      const gl = (this.gl = glCanvas(352, 352, true))
      const { p, u } = program(gl, vehicleVertex, vehicleFragment)
      this.p = p
      this.u = u
      this.buffers = new Map()
      gl.enable(gl.DEPTH_TEST)
      gl.clearColor(0, 0, 0, 0)
      for (let j = 0; j < 3; ++j) gl.enableVertexAttribArray(j)
    }

    paint(mode, rotation, elevation) {
      const { gl, u } = this
      if (gl.isContextLost()) throw new Error('Vehicle context lost')
      const vertices = mesh(mode)
      if (!this.buffers.has(mode)) {
        const buffer = gl.createBuffer()
        this.buffers.set(mode, buffer)
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW)
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.get(mode))
      }
      for (let j = 0; j < 3; ++j) gl.vertexAttribPointer(j, 3, gl.FLOAT, false, 36, j * 12)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.uniformMatrix3fv(u.rotation, false, rotation)
      gl.uniform1f(u.elevation, elevation)
      gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 9)
      return gl.canvas
    }

    dispose() {
      for (const buffer of this.buffers.values()) this.gl.deleteBuffer(buffer)
      this.gl.deleteProgram(this.p)
    }
  }

  // These two software renderers keep the same camera, geometry and labels on
  // browsers without WebGL 2. A reduced sampling grid bounds per-frame cost.
  class SoftwareEarth {
    constructor(image) {
      const source = scaleImage(image, 4096)
      this.w = source.naturalWidth || source.width
      this.h = source.naturalHeight || source.height
      const temp = canvas(this.w, this.h).getContext('2d')
      temp.drawImage(source, 0, 0)
      this.pixels = temp.getImageData(0, 0, this.w, this.h).data
      temp.canvas.width = 1
      this.ctx = canvas(1, 1).getContext('2d')
    }

    setTiles() {}
    dispose() {
      this.pixels = null
    }

    draw(ctx, cam) {
      const { width, height } = ctx.canvas
      const scale = Math.min(1, 800 / Math.max(width, height))
      const w = Math.round(width * scale),
        h = Math.round(height * scale)
      const target = this.ctx
      if (target.canvas.width !== w || target.canvas.height !== h) {
        target.canvas.width = w
        target.canvas.height = h
        this.frame = target.createImageData(w, h)
      }
      const dst = this.frame.data
      const { east: e, north: n, center: o, d, focal, cx, cy, tilt } = cam
      const c = Math.cos(tilt),
        s = Math.sin(tilt)
      const a = d * (2 * c + d)
      let i = 0
      for (let y = 0; y < h; ++y) {
        const v = (cy - ((y + 0.5) * height) / h) / focal
        const b = c + d - v * s
        const j = b * b - (1 + v * v) * a
        const dy = v * c + s,
          dz = v * s - c
        for (let x = 0; x < w; ++x) {
          const u = (((x + 0.5) * width) / w - cx) / focal
          const det = j - u * u * a
          const rim = Math.exp(-Math.abs(det) * 50)
          let red = 5,
            green = 13,
            blue = 26
          if (det >= 0 && b > 0) {
            const t = a / (b + Math.sqrt(det))
            const X = u * t,
              Y = dy * t - d * s,
              Z = dz * t + 1 + d * c
            const A = X * e[0] + Y * n[0] + Z * o[0]
            const B = X * e[1] + Y * n[1] + Z * o[1]
            const C = X * e[2] + Y * n[2] + Z * o[2]
            const col = Math.min(this.w - 1, (this.w * (0.5 + Math.atan2(B, A) / TAU)) | 0)
            const row = Math.min(
              this.h - 1,
              (this.h * (0.5 - Math.asin(Math.max(-1, Math.min(1, C))) / Math.PI)) | 0,
            )
            const k = 4 * (row * this.w + col)
            const shade = 0.88 * (1 - 0.24 * smooth(y / h, 0.72, 1))
            red = this.pixels[k] * shade
            green = this.pixels[k + 1] * shade
            blue = this.pixels[k + 2] * shade + 6
          }
          dst[i++] = red + 63 * rim
          dst[i++] = green + 116 * rim
          dst[i++] = blue + 185 * rim
          dst[i++] = 255
        }
      }
      target.putImageData(this.frame, 0, 0)
      ctx.drawImage(target.canvas, 0, 0, width, height)
    }
  }

  class SoftwareVehicles {
    constructor() {
      this.ctx = canvas(216, 216).getContext('2d')
      this.frame = this.ctx.createImageData(216, 216)
      this.depth = new Float32Array(216 * 216)
    }
    dispose() {
      this.frame = this.depth = null
    }
    paint(mode, m, elevation) {
      const v = mesh(mode),
        zbuf = this.depth,
        dst = this.frame.data
      zbuf.fill(-Infinity)
      dst.fill(0)
      const p = new Float32Array(9)
      for (let i = 0; i < v.length; i += 27) {
        for (let j = 0; j < 3; ++j) {
          const k = i + j * 9,
            a = v[k],
            b = v[k + 1],
            c = v[k + 2] - elevation
          const z = a * m[2] + b * m[5] + c * m[8]
          const scale = (108 * 1.33) / (1 - 0.11 * z)
          p[3 * j] = 108 + (a * m[0] + b * m[3] + c * m[6]) * scale
          p[3 * j + 1] = 108 - (a * m[1] + b * m[4] + c * m[7]) * scale
          p[3 * j + 2] = z
        }
        const [x0, y0, z0, x1, y1, z1, x2, y2, z2] = p
        const xb = x1 - x0,
          yb = y1 - y0,
          xc = x2 - x0,
          yc = y2 - y0
        const area = xb * yc - yb * xc
        if (Math.abs(area) < 1e-5) continue
        const nx = v[i + 3],
          ny = v[i + 4],
          nz = v[i + 5]
        const xN = nx * m[0] + ny * m[3] + nz * m[6]
        const yN = nx * m[1] + ny * m[4] + nz * m[7]
        const zN = nx * m[2] + ny * m[5] + nz * m[8]
        const shade =
          255 * (0.63 + 0.47 * Math.max(0, Math.sign(zN) * (-0.39 * xN + 0.55 * yN + 0.74 * zN)))
        const top = Math.max(0, Math.ceil(Math.min(y0, y1, y2)))
        const left = Math.max(0, Math.ceil(Math.min(x0, x1, x2)))
        const bottom = Math.min(215, Math.max(y0, y1, y2))
        const right = Math.min(215, Math.max(x0, x1, x2))
        for (let y = top; y <= bottom; ++y) {
          for (let x = left; x <= right; ++x) {
            const b = ((x - x0) * yc - (y - y0) * xc) / area
            const c = (xb * (y - y0) - yb * (x - x0)) / area
            if (b < 0 || c < 0 || b + c > 1) continue
            const z = z0 + (z1 - z0) * b + (z2 - z0) * c
            const k = y * 216 + x
            if (z < zbuf[k]) continue
            zbuf[k] = z
            dst[k * 4] = shade * v[i + 6]
            dst[k * 4 + 1] = shade * v[i + 7]
            dst[k * 4 + 2] = shade * v[i + 8]
            dst[k * 4 + 3] = 255
          }
        }
      }
      this.ctx.putImageData(this.frame, 0, 0)
      return this.ctx.canvas
    }
  }

  class TravelGlobe {
    constructor({ image }) {
      this.image = image
      try {
        this.earth = new Earth(image)
      } catch (error) {
        console.warn('Using software globe renderer', error)
        this.earth = new SoftwareEarth(image)
      }
      try {
        this.vehicles = new Vehicles()
      } catch (error) {
        console.warn('Using software vehicle renderer', error)
        this.vehicles = new SoftwareVehicles()
      }
    }

    get hardware() {
      return this.earth instanceof Earth
    }
    setTiles(tiles = []) {
      this.earth.setTiles(tiles)
    }
    draw(ctx, cam) {
      try {
        this.earth.draw(ctx, cam)
      } catch (error) {
        console.error('Map rendering failed', error)
        if (!this.hardware) throw error
        this.earth.dispose()
        this.earth = new SoftwareEarth(this.image)
        this.earth.draw(ctx, cam)
      }
    }
    vehicle(ctx, { mode, x, y, angle = 0, size, opacity = 1 }) {
      if (opacity <= 0 || size <= 0) return
      const style = vehicleStyles[mode] || vehicleStyles.Plane
      const rotation = vehicleMatrix(style.pitch, angle)
      let src
      try {
        src = this.vehicles.paint(mode, rotation, style.center)
      } catch (error) {
        console.error('Vehicle rendering failed', error)
        if (this.vehicles instanceof SoftwareVehicles) throw error
        this.vehicles.dispose()
        this.vehicles = new SoftwareVehicles()
        src = this.vehicles.paint(mode, rotation, style.center)
      }
      const side = (size * 2) / 1.33
      ctx.save()
      ctx.globalAlpha *= Math.min(1, opacity)
      ctx.shadowColor = 'rgba(2, 10, 23, 0.58)'
      ctx.shadowBlur = size * 0.054
      ctx.shadowOffsetX = size * 0.035
      ctx.shadowOffsetY = size * (mode === 'Plane' ? 0.115 : 0.063)
      ctx.drawImage(src, x - side / 2, y - side / 2, side, side)
      ctx.restore()
    }
    dispose() {
      this.earth.dispose()
      this.vehicles.dispose()
      this.image = null
    }
  }
  window.TravelGlobe = TravelGlobe
})()
