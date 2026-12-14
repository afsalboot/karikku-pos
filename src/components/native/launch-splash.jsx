// Animated launch splash for the Android app: a close-up of a Kerala vendor's
// hand taking the top off a karikku (tender coconut) with a vettukathi, three
// chops, then a straw. It is in every page's HTML but shows only when
// launchSplashScript marks <html data-splash> (inside the app, once per
// launch). "hold" is the plain green of the native launch screen, so the
// hand-over is invisible. startSplashScript runs as soon as the splash is
// parsed, without waiting for the app to load: it hides the native screen
// (200ms fade), then plays. Keep PLAY_MS in step with the exit in globals.css.
export const SPLASH_KEY = "karikku-splash";

export const launchSplashScript = `(function(){try{var C=window.Capacitor;if(C&&C.isNativePlatform&&C.isNativePlatform()&&!sessionStorage.getItem("${SPLASH_KEY}")){sessionStorage.setItem("${SPLASH_KEY}","1");document.documentElement.setAttribute("data-splash","hold")}}catch(e){}})()`;

const PLAY_MS = 4850;
const startSplashScript = `(function(){var r=document.documentElement;if(!r.dataset.splash)return;try{var C=window.Capacitor,p=C.Plugins&&C.Plugins.SplashScreen;Promise.resolve(p?p.hide():C.nativePromise("SplashScreen","hide",{})).catch(function(){})}catch(e){}function end(){r.removeAttribute("data-splash");window.dispatchEvent(new Event("karikku-splash-end"))}if(matchMedia("(prefers-reduced-motion: reduce)").matches){setTimeout(end,250);return}setTimeout(function(){r.setAttribute("data-splash","play")},250);setTimeout(end,250+${PLAY_MS})})()`;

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

// Husk fibres thrown by each chop: end x, peak height, spin, colour.
const chips = [
  [-70, -70, -260, "url(#ls-husk)"], [-38, -95, 300, "#7cc04a"], [-92, -40, -180, "url(#ls-husk)"],
  [-24, -84, 240, "url(#ls-husk)"], [-54, -52, -300, "#5c9e2e"], [-12, -110, 200, "#efe4c2"],
];
// Coconut water drops from the opening: end x, peak height, size.
const drops = [[-44, -58, 4.2], [-20, -82, 3.2], [4, -70, 3.8], [28, -60, 3], [46, -40, 2.6], [-6, -96, 2.4], [16, -88, 2.8]];

export default function LaunchSplash() {
  return (
    <div className="launch-splash" aria-hidden="true">
      <svg className="ls-backdrop" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice">
        {fronds.map((d, i) => (
          <path key={i} className={`ls-frond ls-frond-${i}`} d={d} />
        ))}
      </svg>
      <svg className="ls-scene" viewBox="60 20 300 380">
        <defs>
          <radialGradient id="ls-body" cx="36%" cy="32%" r="75%">
            <stop offset="0" stopColor="#a7e06a" />
            <stop offset="0.35" stopColor="#6db536" />
            <stop offset="0.75" stopColor="#3a7c1c" />
            <stop offset="1" stopColor="#1f4a0f" />
          </radialGradient>
          <linearGradient id="ls-husk" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fbf4dc" />
            <stop offset="0.55" stopColor="#e8dbb0" />
            <stop offset="1" stopColor="#c7b47c" />
          </linearGradient>
          <linearGradient id="ls-cone" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#d6c690" />
            <stop offset="0.4" stopColor="#f7efd2" />
            <stop offset="1" stopColor="#bfa96e" />
          </linearGradient>
          <radialGradient id="ls-water" cx="45%" cy="40%" r="60%">
            <stop offset="0" stopColor="#f2fbe8" />
            <stop offset="0.6" stopColor="#cfe8b4" />
            <stop offset="1" stopColor="#a9cf88" />
          </radialGradient>
          <linearGradient id="ls-wood-side" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#3b2210" />
            <stop offset="0.45" stopColor="#6e4423" />
            <stop offset="1" stopColor="#2e1a0b" />
          </linearGradient>
          <radialGradient id="ls-wood-top" cx="45%" cy="40%" r="70%">
            <stop offset="0" stopColor="#b98653" />
            <stop offset="1" stopColor="#7a4d27" />
          </radialGradient>
          <linearGradient id="ls-blade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#5d686c" />
            <stop offset="0.35" stopColor="#aab5b9" />
            <stop offset="0.7" stopColor="#e9eef0" />
            <stop offset="1" stopColor="#ffffff" />
          </linearGradient>
          <linearGradient id="ls-handle" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6b3f1d" />
            <stop offset="1" stopColor="#2b170a" />
          </linearGradient>
          <linearGradient id="ls-skin" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#b98260" />
            <stop offset="0.5" stopColor="#94603f" />
            <stop offset="1" stopColor="#5e3922" />
          </linearGradient>
          <linearGradient id="ls-gold" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#8a6418" />
            <stop offset="0.5" stopColor="#f3d27a" />
            <stop offset="1" stopColor="#9c7420" />
          </linearGradient>
          <linearGradient id="ls-trail" x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.5" />
          </linearGradient>
          <radialGradient id="ls-drop" cx="35%" cy="30%" r="70%">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.5" stopColor="#e3f5d2" stopOpacity="0.9" />
            <stop offset="1" stopColor="#a9d488" stopOpacity="0.7" />
          </radialGradient>
          <radialGradient id="ls-flash">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.4" stopColor="#fff6d6" stopOpacity="0.8" />
            <stop offset="1" stopColor="#fff6d6" stopOpacity="0" />
          </radialGradient>
          <filter id="ls-soft" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
          <filter id="ls-blur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.5" />
          </filter>
          {/* The cut runs at a slight angle through the shaved top. */}
          <clipPath id="ls-above"><path d="M0 0H400V144L250 144L150 154L0 154Z" /></clipPath>
          <clipPath id="ls-below"><path d="M0 154L150 154L250 144L400 144V400H0Z" /></clipPath>
        </defs>

        <g className="ls-stage">
          {/* Chopping block */}
          <ellipse cx="200" cy="372" rx="150" ry="14" fill="#06110b" opacity="0.7" filter="url(#ls-soft)" />
          <path d="M78 318 V358 Q200 392 322 358 V318 Z" fill="url(#ls-wood-side)" />
          <path d="M96 330 V364 M132 336 V376 M176 338 V382 M228 338 V381 M270 335 V374 M304 329 V362" stroke="#24140a" strokeWidth="1.5" opacity="0.55" />
          <ellipse cx="200" cy="318" rx="122" ry="24" fill="url(#ls-wood-top)" />
          <ellipse cx="200" cy="318" rx="92" ry="17" fill="none" stroke="#8f6034" strokeWidth="1.2" opacity="0.7" />
          <ellipse cx="200" cy="318" rx="58" ry="11" fill="none" stroke="#8f6034" strokeWidth="1.2" opacity="0.6" />
          <ellipse cx="200" cy="318" rx="26" ry="5" fill="none" stroke="#8f6034" strokeWidth="1.2" opacity="0.5" />
          <path d="M120 322 l26 -6 M270 326 l24 -8 M250 306 l20 4" stroke="#5a3719" strokeWidth="1.4" opacity="0.6" />
          <ellipse cx="200" cy="316" rx="56" ry="9" fill="#1c0f05" opacity="0.55" filter="url(#ls-soft)" />

          {/* The karikku */}
          <g className="ls-coconut">
            <path d="M138 248 C138 198 164 176 200 174 C236 176 262 198 262 248 C262 292 236 316 200 318 C164 316 138 292 138 248 Z" fill="url(#ls-body)" />
            <path d="M150 230 C154 202 170 188 186 184 C170 198 164 222 166 262 C156 256 150 244 150 230 Z" fill="#d6f5ad" opacity="0.35" />
            <path d="M232 214 C244 236 244 270 230 296" stroke="#1d4510" strokeWidth="2" fill="none" opacity="0.35" />
            <path d="M200 176 C206 210 206 280 200 316" stroke="#1d4510" strokeWidth="1.5" fill="none" opacity="0.25" />
            <g clipPath="url(#ls-below)">
              <path className="ls-cone" d="M158 196 C168 168 184 132 200 118 C216 132 232 168 242 196 L232 190 L222 198 L211 191 L200 199 L189 191 L178 198 L168 190 Z" fill="url(#ls-cone)" />
              <path d="M172 190 L194 126 M186 194 L198 122 M200 196 V120 M214 194 L203 122 M228 190 L206 126" stroke="#b7a165" strokeWidth="0.8" opacity="0.5" />
            </g>
            <g className="ls-opening">
              <ellipse cx="200" cy="149" rx="18.5" ry="5" fill="#e6d8ad" />
              <ellipse cx="200" cy="149.2" rx="13" ry="3.5" fill="#fffdf4" />
              <ellipse cx="200" cy="149.5" rx="9" ry="2.4" fill="url(#ls-water)" />
              <ellipse className="ls-shimmer" cx="197" cy="149" rx="3.5" ry="0.9" fill="#ffffff" />
            </g>
            <g className="ls-cap">
              <g clipPath="url(#ls-above)">
                <path d="M158 196 C168 168 184 132 200 118 C216 132 232 168 242 196 Z" fill="url(#ls-cone)" />
                <path d="M186 150 L194 126 M200 148 V120 M214 146 L206 126" stroke="#b7a165" strokeWidth="0.8" opacity="0.5" />
              </g>
            </g>
            <g className="ls-straw">
              <rect x="196" y="58" width="9" height="94" rx="4.5" fill="#fbfaf5" />
              <path d="M196 70 l9 -6 M196 86 l9 -6 M196 102 l9 -6 M196 118 l9 -6 M196 134 l9 -6" stroke="#3f8f2a" strokeWidth="4" />
              <rect x="196" y="58" width="3" height="94" rx="1.5" fill="#ffffff" opacity="0.8" />
            </g>
          </g>

          {chips.map(([x, y, spin, fill], i) =>
            [0, 1, 2].map((hit) => (
              <path
                key={`${i}-${hit}`}
                className={`ls-chip ls-hit-${hit}`}
                d="M200 147 l9 -2 l2 3 l-10 3 z"
                fill={fill}
                style={{ "--x": `${x * (1 + hit * 0.1)}px`, "--y": `${y}px`, "--r": `${spin}deg` }}
              />
            )),
          )}
          {drops.map(([x, y, size], i) => (
            <circle
              key={i}
              className="ls-drop"
              cx="200"
              cy="146"
              r={size}
              fill="url(#ls-drop)"
              style={{ "--x": `${x}px`, "--y": `${y}px`, "--d": `${i * 0.03}s` }}
            />
          ))}
          {[0, 1, 2].map((hit) => (
            <circle key={hit} className={`ls-flash ls-hit-${hit}`} cx="204" cy="148" r="26" fill="url(#ls-flash)" />
          ))}

          {/* Motion streak of the side slash, then the forearm and
              vettukathi (drawn at the moment of the cut; CSS draws them
              back to the right and slashes them across the top). */}
          <path
            className="ls-trail"
            d="M150 128 Q240 110 340 96 L340 128 Q240 140 150 154 Z"
            fill="url(#ls-trail)"
            filter="url(#ls-blur)"
          />
          <g className="ls-hand-wrap">
            <g className="ls-arm">
              <path d="M290 134 Q420 140 900 200 L900 270 Q420 196 292 162 Z" fill="url(#ls-skin)" />
              <path d="M320 150 Q420 160 600 186" stroke="#d9a07c" strokeWidth="2" opacity="0.35" fill="none" />
              <path d="M314 136 Q318 150 316 162 L326 165 Q328 150 324 138 Z" fill="url(#ls-gold)" />
              <path d="M258 129 Q206 119 160 121 Q139 124 140 140 Q142 152 155 152 Q206 155 258 149 Z" fill="url(#ls-blade)" />
              <path d="M155 151 Q206 154 256 148" stroke="#ffffff" strokeWidth="1.3" opacity="0.85" fill="none" />
              <path d="M165 125 Q212 121 252 130" stroke="#3e474a" strokeWidth="1.1" opacity="0.55" fill="none" />
              <path d="M143 132 Q147 124 160 122" stroke="#2f3739" strokeWidth="1" opacity="0.4" fill="none" />
              <path className="ls-glint" d="M196 138 l22 -1 l-2 3 l-22 1 z" fill="#ffffff" />
              <path d="M256 135 L300 136 Q307 142 300 150 L256 151 Z" fill="url(#ls-handle)" />
              <circle cx="268" cy="143" r="1.8" fill="#d8b46a" />
              <circle cx="288" cy="143" r="1.8" fill="#d8b46a" />
              {/* Fist: four fingers wrapped round the handle, thumb over the top */}
              <path d="M292 130 Q306 128 310 140 Q312 156 300 162 L294 160 Z" fill="url(#ls-skin)" />
              {[265, 273.5, 282, 290.5].map((x, i) => (
                <rect key={x} x={x} y={132 + i * 0.6} width="9" height={28 - i * 0.8} rx="4.5" fill="url(#ls-skin)" stroke="#5e3922" strokeWidth="0.7" strokeOpacity="0.55" />
              ))}
              <path d="M266 150 Q286 154 299 151" stroke="#5e3922" strokeWidth="0.8" opacity="0.4" fill="none" />
              <path d="M302 134 Q288 126 268 131" stroke="url(#ls-skin)" strokeWidth="7.5" strokeLinecap="round" fill="none" />
              <path d="M300 132 Q287 125 270 129" stroke="#d9a07c" strokeWidth="1.2" opacity="0.5" strokeLinecap="round" fill="none" />
            </g>
          </g>
        </g>
      </svg>
      <div className="ls-title">
        <p className="ls-name">Karikku</p>
        <p className="ls-tagline">Tender coconut · Fresh juice</p>
      </div>
      <script dangerouslySetInnerHTML={{ __html: startSplashScript }} />
    </div>
  );
}
