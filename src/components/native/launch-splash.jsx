// Animated launch splash for the Android app: a Kerala vendor chops the top
// off a karikku (tender coconut) with a vettukathi and drops a straw in.
// It is in every page's HTML but shows only when launchSplashScript marks
// <html data-splash> (inside the app, once per launch). "hold" is the plain
// green of the native launch screen, so the hand-over is invisible;
// NativeBridge then switches it to "play".
export const SPLASH_KEY = "karikku-splash";

export const launchSplashScript = `(function(){try{var C=window.Capacitor;if(C&&C.isNativePlatform&&C.isNativePlatform()&&!sessionStorage.getItem("${SPLASH_KEY}")){sessionStorage.setItem("${SPLASH_KEY}","1");document.documentElement.setAttribute("data-splash","hold")}}catch(e){}})()`;

// Husk chips thrown by each chop: end offset (x, y), spin, colour.
const chips = [
  [-46, -38, -220, "#e9dfb6"],
  [-20, -58, 160, "#6cbf35"],
  [-58, -8, -120, "#e9dfb6"],
  [10, -50, 260, "#d7cc9c"],
  [-34, -66, 200, "#4f9a26"],
];
// Coconut water splashing out of the opening: end offset (x, y) and size.
const splashes = [
  [-26, -34, 4], [-10, -46, 3], [6, -40, 3.5], [22, -30, 3], [-2, -56, 2.5],
];

export default function LaunchSplash() {
  return (
    <div className="launch-splash" aria-hidden="true">
      <svg className="ls-scene" viewBox="0 0 400 360" role="presentation">
        {/* Ground shadow and the wooden chopping block */}
        <ellipse cx="185" cy="334" rx="150" ry="10" fill="#0a1812" />
        <path d="M100 272 h150 v52 q-75 14 -150 0 z" fill="#7a4a26" />
        <path d="M118 282 v34 M150 286 v34 M200 286 v34 M232 282 v34" stroke="#653b1d" strokeWidth="3" />
        <ellipse cx="175" cy="272" rx="75" ry="14" fill="#b07a45" />
        <ellipse cx="175" cy="272" rx="52" ry="9" fill="none" stroke="#956335" strokeWidth="2" />
        <ellipse cx="175" cy="272" rx="28" ry="5" fill="none" stroke="#956335" strokeWidth="2" />

        {/* The karikku: green body, shaved cream cone, the cap that flies off */}
        <g className="ls-coconut">
          <path d="M127 214 q0 -40 48 -46 q48 6 48 46 q0 52 -48 58 q-48 -6 -48 -58 z" fill="#4f9a26" />
          <path d="M140 205 q4 -26 30 -32 q-20 16 -18 60 q-12 -8 -12 -28 z" fill="#7cc44a" opacity="0.8" />
          <path d="M146 172 q29 -12 58 0 l-12 -14 q-17 -6 -34 0 z" fill="#e9dfb6" />
          <path d="M152 170 l8 -12 M175 166 v-13 M198 170 l-8 -12" stroke="#cfc392" strokeWidth="2" />
          <g className="ls-opening">
            <ellipse cx="175" cy="157" rx="17" ry="5.5" fill="#f8f3df" />
            <ellipse cx="175" cy="157.5" rx="11" ry="3.2" fill="#cdeaa9" />
          </g>
          <path className="ls-cap" d="M158 158 q17 -6 34 0 l-9 -22 q-8 -5 -16 0 z" fill="#e9dfb6" stroke="#cfc392" strokeWidth="1.5" />
          <g className="ls-straw">
            <rect x="171" y="96" width="7" height="64" rx="3.5" fill="#ffffff" />
            <path d="M171 104 h7 M171 116 h7 M171 128 h7 M171 140 h7" stroke="#e85d4a" strokeWidth="4" />
          </g>
        </g>
        {chips.map(([x, y, spin, fill], i) =>
          [0, 1, 2].map((hit) => (
            <path
              key={`${i}-${hit}`}
              className={`ls-chip ls-hit-${hit}`}
              d="M183 152 l7 -3 l3 6 l-8 3 z"
              fill={fill}
              style={{ "--x": `${x + hit * 6}px`, "--y": `${y - hit * 4}px`, "--r": `${spin}deg` }}
            />
          )),
        )}
        {splashes.map(([x, y, r], i) => (
          <circle
            key={i}
            className="ls-drop"
            cx="175"
            cy="154"
            r={r}
            fill="#d9f2c4"
            style={{ "--x": `${x}px`, "--y": `${y}px` }}
          />
        ))}

        {/* The vendor: banyan, mundu, thorthu round the head */}
        <g className="ls-vendor">
          <path d="M268 330 q-4 -70 10 -118 q30 -22 70 -10 q22 50 16 128 z" fill="#f4f1e6" />
          <path d="M268 300 h96 v30 h-96 z" fill="#efe7cf" />
          <path d="M268 306 h96" stroke="#c9a640" strokeWidth="3" />
          <path d="M306 196 q6 10 16 10 q10 0 14 -10 z" fill="#8d5a3b" />
          <circle cx="322" cy="152" r="30" fill="#8d5a3b" />
          <path d="M292 146 q-6 6 -2 12 q4 0 5 -4" fill="#8d5a3b" />
          <path d="M296 136 q24 -26 56 -4 q0 -26 -28 -30 q-26 0 -28 34 z" fill="#1d1410" />
          <path d="M292 132 q30 -12 62 2 l-1 10 q-30 -12 -60 -2 z" fill="#f4efe0" />
          <path d="M293 138 q30 -11 60 2" stroke="#d9534f" strokeWidth="2" fill="none" />
          <path d="M350 132 q14 4 12 18 q-8 -6 -14 -8 z" fill="#f4efe0" />
          <circle cx="306" cy="150" r="3" fill="#1d1410" />
          <path d="M297 164 q8 -5 16 0 q-8 3 -16 0 z" fill="#1d1410" />
        </g>
        {/* Arm and vettukathi, drawn at the moment of the cut; CSS raises it */}
        <g className="ls-arm">
          <path d="M296 214 q-34 -4 -60 -30" stroke="#8d5a3b" strokeWidth="17" strokeLinecap="round" fill="none" />
          <path d="M244 192 l-16 -8 l6 -10 l16 8 z" fill="#5b3a1e" />
          <path d="M229 180 l-62 -28 q-12 0 -8 12 l64 24 z" fill="#cfd6d8" />
          <path d="M159 164 l66 24" stroke="#8b979b" strokeWidth="2" />
          <circle cx="238" cy="186" r="9" fill="#8d5a3b" />
        </g>
      </svg>
      <p className="ls-name">Karikku</p>
    </div>
  );
}
