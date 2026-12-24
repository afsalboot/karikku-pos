// Renders the launch splash images (src/components/native/splash/*.webp) from scene.glsl with
// headless Chrome: node capacitor/splash/render.cjs [samples]
// Only needed after changing the scene. The image boxes below must match the
// positions in src/components/native/launch-splash.jsx.
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const { chromium } = require("playwright");

const SAMPLES = Number(process.argv[2] || 32);
const OUT = path.join(__dirname, "../../src/components/native/splash");
const UNIT = 70; // viewBox units per world unit
const PITCH = 0.47;
const CX = 200, CY = 226; // viewBox position of the world origin

// A viewBox rectangle to canvas uniforms.
const box = (x, y, w, h, scale) => ({
  w: Math.round(w * scale), h: Math.round(h * scale), px: UNIT * scale,
  min: [(x - CX) / UNIT, (CY - (y + h)) / UNIT],
});

// Column-major rotation about an axis.
function rot([x, y, z], a) {
  const l = Math.hypot(x, y, z), c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  x /= l; y /= l; z /= l;
  return [t*x*x+c, t*x*y+s*z, t*x*z-s*y, t*x*y-s*z, t*y*y+c, t*y*z+s*x, t*x*z+s*y, t*y*z-s*x, t*z*z+c];
}
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=vulkan", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage();
  await page.evaluate((frag) => {
    const cv = document.createElement("canvas");
    const gl = cv.getContext("webgl", { preserveDrawingBuffer: true, premultipliedAlpha: false });
    const pr = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(pr, s);
    }
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error("link: " + gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, "p");
    gl.vertexAttribPointer(gl.getAttribLocation(pr, "p"), 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.SCISSOR_TEST);
    const u = (n) => gl.getUniformLocation(pr, n);
    const halton = (i, b) => { let f = 1, r = 0; while (i) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
    window.shot = ({ w, h, px, min }, mode, m, samples) => {
      cv.width = w; cv.height = h; gl.viewport(0, 0, w, h);
      gl.uniform2f(u("uSize"), w, h); gl.uniform2f(u("uMin"), ...min); gl.uniform1f(u("uPx"), px);
      gl.uniform1i(u("uMode"), mode); gl.uniformMatrix3fv(u("uRot"), false, m);
      const acc = new Float32Array(w * h * 4), buf = new Uint8Array(w * h * 4);
      for (let s = 1; s <= samples; s++) {
        gl.uniform2f(u("uJit"), halton(s, 2) - 0.5, halton(s, 3) - 0.5); gl.uniform1f(u("uSeed"), s * 1.37);
        for (let y = 0; y < h; y += 128) { gl.scissor(0, y, w, 128); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.flush(); }
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        for (let i = 0; i < buf.length; i++) acc[i] += buf[i];
      }
      if (gl.isContextLost() || gl.getError()) throw new Error("GPU context lost");
      const out = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const a = ((h - 1 - y) * w + x) * 4, b = (y * w + x) * 4, al = acc[a + 3];
        for (let k = 0; k < 3; k++) out[b + k] = al ? (acc[a + k] / al) * 255 : 0;
        out[b + 3] = al / samples;
      }
      let str = ""; for (let i = 0; i < out.length; i += 32768) str += String.fromCharCode(...out.subarray(i, i + 32768));
      return btoa(str);
    };
  }, fs.readFileSync(path.join(__dirname, "scene.glsl"), "utf8"));

  const shot = async (b, mode, m = ID) =>
    Buffer.from(await page.evaluate(([b, mode, m, s]) => window.shot(b, mode, m, s), [b, mode, m, SAMPLES]), "base64");
  const raw = (data, w, h) => sharp(data, { raw: { width: w, height: h, channels: 4 } });
  const save = async (img, name, quality = 80) => {
    const { size } = await img.webp({ quality, alphaQuality: 90, effort: 6 }).toFile(path.join(OUT, name));
    console.log(name, Math.round(size / 1024) + "KB");
  };

  // Karikku on the block: whole, then cut.
  const nut = box(80, 120, 240, 276, 3);
  await save(raw(await shot(nut, 0), nut.w, nut.h), "whole.webp");
  await save(raw(await shot(nut, 1), nut.w, nut.h), "cut.webp");

  // The top tumbling: 20 frames in a 5 x 4 sheet, turning about its own centre.
  const N = 20, S = 160, capY = CY - 0.8 * Math.cos(PITCH) * UNIT;
  const cap = box(CX - S / 2, capY - S / 2, S, S, 2.25);
  const layers = [];
  for (let i = 0; i < N; i++) {
    const data = await shot(cap, 2, rot([-0.75, 0.15, 0.65], (i / (N - 1)) * 4.4));
    layers.push({ input: data, raw: { width: cap.w, height: cap.h, channels: 4 }, left: (i % 5) * cap.w, top: Math.floor(i / 5) * cap.h });
  }
  await save(sharp({ create: { width: cap.w * 5, height: cap.h * 4, channels: 4, background: "#0000" } }).composite(layers), "cap.webp", 72);

  // Knife and arm; the arm fades into the dark at the far end.
  const arm = box(90, 90, 560, 150, 2.5);
  const a = await shot(arm, 3);
  for (let y = 0; y < arm.h; y++) for (let x = 0; x < arm.w; x++) {
    const f = Math.min(1, Math.max(0, (arm.w - x) / (arm.w * 0.3)));
    a[(y * arm.w + x) * 4 + 3] *= f * f * (3 - 2 * f);
  }
  await save(raw(a, arm.w, arm.h), "knife.webp");

  // The same smeared along the stroke, for the frames where it moves fastest.
  const k = 5, bw = arm.w / k, bh = arm.h / k, pad = 24; // 24px = 48 viewBox units
  const small = await raw(a, arm.w, arm.h).resize(bw, bh).raw().toBuffer();
  const W = bw + pad * 2, H = bh + pad * 2, acc = new Float32Array(W * H * 4), steps = 48;
  for (let s = 0; s < steps; s++) {
    const t = s / (steps - 1) - 0.5, dx = pad + Math.round(t * 40), dy = pad - Math.round(t * 22);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const i = (y * bw + x) * 4, o = ((y + dy) * W + x + dx) * 4, al = small[i + 3];
      for (let c = 0; c < 3; c++) acc[o + c] += small[i + c] * al;
      acc[o + 3] += al;
    }
  }
  const blur = Buffer.alloc(W * H * 4);
  for (let i = 0; i < acc.length; i += 4) {
    for (let c = 0; c < 3; c++) blur[i + c] = acc[i + 3] ? acc[i + c] / acc[i + 3] : 0;
    blur[i + 3] = acc[i + 3] / steps;
  }
  await save(raw(blur, W, H), "knife-blur.webp", 70);
  await browser.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
