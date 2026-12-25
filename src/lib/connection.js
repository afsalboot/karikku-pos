// How well the server can be reached, judged by the app's own requests. A phone
// with one bar still says it is online, so navigator.onLine is not enough.
//   good   replies come quickly
//   weak   replies come, but slowly
//   lost   the last request got no answer
const SLOW_MS = 4000, QUICK_MS = 2500, AGAIN_MS = 5000;
let state = "good", slow = 0, told = 0, timer;
const watchers = new Set(), returns = new Set();

function set(next) {
  if (next === state) return;
  const back = state === "lost";
  state = next;
  watchers.forEach((watch) => watch());
  if (back) cameBack();
}
// Not more often than every few seconds, for a signal that comes and goes.
function cameBack() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    told = Date.now();
    returns.forEach((run) => run());
  }, Math.max(0, told + AGAIN_MS - Date.now()));
}
if (typeof window !== "undefined") window.addEventListener?.("online", cameBack);

export function noteReply(ms) {
  slow = ms > SLOW_MS ? slow + 1 : ms < QUICK_MS ? 0 : slow;
  // One slow reply can be a big report; two in a row is the connection.
  set(slow >= 2 ? "weak" : slow ? (state === "lost" ? "weak" : state) : "good");
}
export const noteLost = () => set("lost");
export const connection = () => state;
export const onConnection = (watch) => { watchers.add(watch); return () => watchers.delete(watch); };
// Runs when the server answers again, or the device gets its network back.
export const onBack = (run) => { returns.add(run); return () => returns.delete(run); };
