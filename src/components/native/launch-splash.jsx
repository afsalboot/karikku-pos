// Animated launch splash for the Android app. It is in every page's HTML but
// shows only when launchSplashScript marks <html data-splash> (inside the app,
// once per launch). It starts as the same still logo as the native splash, so
// the hand-over is invisible; NativeBridge then switches it to "play".
// Android 12+ shows the app icon (a ~95dp badge) rather than splash.png, so
// there the logo starts at that size ("icon") and springs up to full size.
export const SPLASH_KEY = "karikku-splash";

export const launchSplashScript = `(function(){try{var C=window.Capacitor;if(C&&C.isNativePlatform&&C.isNativePlatform()&&!sessionStorage.getItem("${SPLASH_KEY}")){sessionStorage.setItem("${SPLASH_KEY}","1");var r=document.documentElement,v=/Android (\\d+)/.exec(navigator.userAgent);r.setAttribute("data-splash","hold");if(v&&+v[1]>=12)r.setAttribute("data-splash-from","icon")}}catch(e){}})()`;

// Juice drops that burst out of the logo: angle, size and delay.
const drops = [
  [0, 2.4, 0], [40, 1.6, 0.06], [80, 2, 0.02], [125, 1.4, 0.08],
  [165, 2.2, 0.03], [205, 1.5, 0.07], [245, 2.1, 0.01], [285, 1.6, 0.05], [325, 1.9, 0.04],
];

export default function LaunchSplash() {
  return (
    <div className="launch-splash" aria-hidden="true">
      <div className="launch-splash-stage">
        <span className="launch-splash-glow" />
        <span className="launch-splash-ring" />
        <span className="launch-splash-ring" />
        {drops.map(([angle, size, delay]) => (
          <span
            key={angle}
            className="launch-splash-drop"
            style={{ "--a": `${angle}deg`, "--s": `${size}vmin`, "--d": `${delay}s` }}
          />
        ))}
        {/* eslint-disable-next-line @next/next/no-img-element -- must be in the first HTML, unoptimised, to match the native splash */}
        <img src="/logo.png" alt="" fetchPriority="high" decoding="sync" draggable="false" />
      </div>
      <span className="launch-splash-bar" />
    </div>
  );
}
