import { AsyncLocalStorage } from "node:async_hooks";

const timings = new AsyncLocalStorage();

export function timedSync(name, work) {
  const entries = timings.getStore();
  if (!entries) return work();
  const start = performance.now();
  try { return work(); }
  finally { entries.push({ name, duration: performance.now() - start }); }
}

export async function timed(name, work) {
  const entries = timings.getStore();
  if (!entries) return work();
  const start = performance.now();
  try {
    return await work();
  } finally {
    entries.push({ name, duration: performance.now() - start });
  }
}

export function withRequestTiming(handler) {
  return (request, context) => timings.run([], async () => {
    const start = performance.now();
    const response = await handler(request, context);
    const entries = timings.getStore();
    entries.push({ name: "total", duration: performance.now() - start });
    const header = entries.map(({ name, duration }) => `${name};dur=${duration.toFixed(1)}`).join(", ");
    response.headers.set("Server-Timing", header);
    // Only labels and durations: never log request bodies, credentials or query strings.
    if ((process.env.NODE_ENV !== "production" || process.env.POS_PERFORMANCE_LOG === "1") && entries.at(-1).duration >= 1000) {
      console.info("Slow API", request.method, new URL(request.url).pathname, response.status, header);
    }
    return response;
  });
}
