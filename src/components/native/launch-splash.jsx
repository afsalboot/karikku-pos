import cap from "./splash/cap.webp";
import cut from "./splash/cut.webp";
import knife from "./splash/knife.webp";
import knifeBlur from "./splash/knife-blur.webp";
import whole from "./splash/whole.webp";

// Animated launch splash for the Android app: one slash of a vettukathi takes
// the top off a karikku (tender coconut), then a straw drops in. The pictures
// are 3D renders (capacitor/splash/render.cjs); CSS only moves and fades them,
// so it stays smooth while the app loads underneath.
// It is in every page's HTML but shows only when launchSplashScript marks
// <html data-splash> (inside the app, once per launch), and only then are the
// pictures fetched. "hold" is the plain green of the native launch screen, so
// the hand-over is invisible. startSplashScript runs as soon as the splash is
// parsed, without waiting for the app to load: it hides the native screen
// (200ms fade), waits for the pictures (LOAD_MS at most), then plays. Keep
// PLAY_MS in step with the exit in globals.css.
export const SPLASH_KEY = "karikku-splash";

export const launchSplashScript = `(function(){try{var C=window.Capacitor;if(C&&C.isNativePlatform&&C.isNativePlatform()&&!sessionStorage.getItem("${SPLASH_KEY}")){sessionStorage.setItem("${SPLASH_KEY}","1");document.documentElement.setAttribute("data-splash","hold")}}catch(e){}})()`;

const PLAY_MS = 4200;
const LOAD_MS = 2500;
const startSplashScript = `(function(){var r=document.documentElement;if(!r.dataset.splash)return;try{var C=window.Capacitor,p=C.Plugins&&C.Plugins.SplashScreen;Promise.resolve(p?p.hide():C.nativePromise("SplashScreen","hide",{})).catch(function(){})}catch(e){}function end(){r.removeAttribute("data-splash");window.dispatchEvent(new Event("karikku-splash-end"))}if(matchMedia("(prefers-reduced-motion: reduce)").matches){setTimeout(end,250);return}var wait=function(ms){return new Promise(function(f){setTimeout(f,ms)})},pics=[].map.call(document.querySelectorAll(".launch-splash img"),function(i){i.src=i.dataset.src;return i.decode().catch(function(){})});Promise.all([wait(250),Promise.race([Promise.all(pics),wait(${LOAD_MS})])]).then(function(){r.setAttribute("data-splash","play");setTimeout(end,${PLAY_MS})})})()`;

const r = (n) => Math.round(n * 10) / 10;

// A palm frond as one stroked path: a curved rib with drooping leaflets.
function frond(x0, y0, x1, y1, bend, leaflets, length) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
  const nx = -dy / len, ny = dx / len;
  const cx = (x0 + x1) / 2 + nx * bend, cy = (y0 + y1) / 2 + ny * bend;
  const at = (t) => [
    (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1,
    (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1,
  ];
  let d = `M${x0} ${y0}Q${r(cx)} ${r(cy)} ${x1} ${y1}`;
  for (let i = 1; i <= leaflets; i++) {
    const t = 0.06 + (i / leaflets) * 0.9;
    const [px, py] = at(t);
    const [qx, qy] = at(Math.min(1, t + 0.02));
    const tl = Math.hypot(qx - px, qy - py) || 1;
    const tx = (qx - px) / tl, ty = (qy - py) / tl;
    const size = length * (1 - t * 0.55);
    for (const side of [1, -1]) {
      const ex = px + (tx * 0.55 + -ty * side) * size;
      const ey = py + (ty * 0.55 + tx * side) * size + size * 0.35;
      d += `M${r(px)} ${r(py)}Q${r(px + (ex - px) * 0.5 - ty * side * 6)} ${r(py + (ey - py) * 0.3)} ${r(ex)} ${r(ey)}`;
    }
  }
  return d;
}
const fronds = [
  frond(-40, 80, 330, 250, -60, 26, 120),
  frond(-30, 260, 260, 420, -40, 20, 90),
  frond(1040, 60, 680, 230, 60, 26, 120),
  frond(1030, 880, 720, 720, -50, 20, 100),
];

// Thrown by the cut: end x, peak height, size, delay (ms), in scene units.
const drops = [
  [-88, 34, 4.5, 0], [-64, 58, 3.4, 20], [-46, 40, 5.2, 0], [-30, 74, 3, 30], [-16, 50, 4.2, 10],
  [6, 66, 2.8, 40], [20, 38, 3.8, 20], [40, 52, 2.6, 30], [-104, 52, 2.4, 40], [-56, 82, 2.2, 50],
  [-74, 22, 3, 30], [58, 30, 2.2, 50],
];
// The same for husk scraps, with their spin and colour.
const chips = [
  [-96, 46, 7, 0, -420, "#e6d7a6"], [-58, 70, 5, 20, 380, "#8dbb35"], [-120, 28, 6, 10, -300, "#d9c68f"],
  [-28, 60, 4, 30, 460, "#efe4c2"], [34, 44, 5, 20, 340, "#7fae2c"],
];

// data-src: startSplashScript loads it only when the splash will play, which
// can be before React hydrates (hence suppressHydrationWarning).
const Pic = ({ image, className }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img className={className} data-src={image.src} alt="" suppressHydrationWarning />
);

export default function LaunchSplash() {
  return (
    <div className="launch-splash" aria-hidden="true">
      <svg className="ls-backdrop" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice">
        {fronds.map((d, i) => (
          <path key={i} className={`ls-frond ls-frond-${i}`} d={d} />
        ))}
      </svg>
      <div className="ls-scene">
        <div className="ls-shadow" />
        <div className="ls-nut">
          <Pic image={cut} className="ls-cut" />
          <div className="ls-drip" />
          <div className="ls-straw" />
        </div>
        {/* Over the cut nut but under the whole one: the blade comes in from
            behind, and after the cut passes out in front, below the top. */}
        <div className="ls-knife">
          <Pic image={knife} className="ls-knife-sharp" />
          <Pic image={knifeBlur} className="ls-knife-blur" />
        </div>
        <div className="ls-nut">
          <Pic image={whole} className="ls-whole" />
        </div>
        {[...drops, ...chips].map(([x, y, size, delay, spin, fill], i) => (
          <span
            key={i}
            className={fill ? "ls-fly ls-chip" : "ls-fly"}
            style={{ "--x": x, "--y": -y, "--s": fill ? size : size * 1.5, "--d": `${delay}ms`, "--r": `${spin || 0}deg`, "--c": fill }}
          >
            <i />
          </span>
        ))}
        {/* The top, tumbling: a 5 x 4 sheet of rendered frames. */}
        <div className="ls-cap-x">
          <div className="ls-cap-y">
            <div className="ls-cap-row">
              <Pic image={cap} className="ls-cap-sheet" />
            </div>
          </div>
        </div>
      </div>
      <div className="ls-title">
        <p className="ls-name">Karikku</p>
        <p className="ls-tagline">Tender coconut · Fresh juice</p>
      </div>
      <script dangerouslySetInnerHTML={{ __html: startSplashScript }} />
    </div>
  );
}
