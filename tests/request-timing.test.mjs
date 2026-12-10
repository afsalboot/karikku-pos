import test from "node:test";
import assert from "node:assert/strict";
import { timed, timedSync, withRequestTiming } from "../src/lib/request-timing.js";

test("concurrent requests have separate timings, including handled conflicts", async () => {
  const handler = withRequestTiming(async request => {
    const conflict = new URL(request.url).pathname === "/conflict";
    await timed(conflict ? "checkout" : "settings_read", () => Promise.resolve());
    assert.equal(timedSync("serialize", () => 42), 42);
    return new Response(null, { status: conflict ? 409 : 200 });
  });
  const [normal, conflict] = await Promise.all([
    handler(new Request("http://localhost/settings")),
    handler(new Request("http://localhost/conflict")),
  ]);
  assert.match(normal.headers.get("Server-Timing"), /settings_read;dur=/);
  assert.match(normal.headers.get("Server-Timing"), /serialize;dur=/);
  assert.doesNotMatch(normal.headers.get("Server-Timing"), /checkout/);
  assert.match(conflict.headers.get("Server-Timing"), /checkout;dur=/);
  assert.doesNotMatch(conflict.headers.get("Server-Timing"), /settings_read/);
  assert.equal(conflict.status, 409);
  assert.equal(await timed("outside_request", () => 42), 42);
});
