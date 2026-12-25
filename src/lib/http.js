import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { fail } from "./auth.js";
import { COOKIE } from "./jwt.js";
import { DB_UNAVAILABLE_CODES } from "./db.js";
import { withRequestTiming, timedSync } from "./request-timing.js";
export const ok = (data, message = "Success", status = 200) =>
  timedSync("serialize", () => NextResponse.json(
    { success: true, message, data },
    { status, headers: { "Cache-Control": "no-store" } },
  ));
// For something large that is asked for again and again: a device that says it
// already has this version gets a few bytes instead of the whole answer.
export function okIfNew(request, data) {
  const version = createHash("sha1").update(JSON.stringify(data)).digest("base64url");
  const response = request.headers.get("x-known-version") === version
    ? NextResponse.json({ success: true, unchanged: true }, { headers: { "Cache-Control": "no-store" } })
    : ok(data);
  response.headers.set("X-Version", version);
  return response;
}
export function endpoint(handler, { multipart = false } = {}) {
  return withRequestTiming(async (request, context) => {
    try {
      if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
        if (request.headers.get("origin") !== new URL(request.url).origin)
          fail(403, "Request origin is not allowed");
        if (
          !request.headers
            .get("content-type")
            ?.includes(multipart ? "multipart/form-data" : "application/json")
        )
          fail(
            415,
            multipart
              ? "Send an image as multipart form data"
              : "Send JSON content",
          );
      }
      return await handler(request, context);
    } catch (error) {
      let status = error.status || 500;
      let message =
        status < 500 ? error.message : "Unable to complete the request";
      if (error instanceof ZodError) {
        status = 400;
        message = error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .slice(0, 3)
          .join("; ");
      }
      if (error instanceof SyntaxError) {
        status = 400;
        message = "Invalid JSON";
      }
      if (DB_UNAVAILABLE_CODES.has(error.code)) {
        status = 503;
        message = "Database is unavailable. Check the database connection.";
      }
      // Postgres unique_violation.
      if (error.code === "23505") {
        status = 409;
        message =
          "A record with those details already exists. Refresh and try again.";
      }
      if (status >= 500)
        console.error("API failure", error.name, error.code || "internal");
      const response = NextResponse.json(
        // `reason` lets the app tell apart refusals it can act on.
        { success: false, message, ...(status < 500 && error.reason ? { reason: error.reason } : {}) },
        { status, headers: { "Cache-Control": "no-store" } },
      );
      if (status === 401) response.cookies.delete(COOKIE);
      return response;
    }
  });
}
export async function body(request) {
  const raw = await request.text();
  if (raw.length > 400000) fail(413, "Request is too large");
  return JSON.parse(raw);
}
export function pagination(url, maxLimit = 100) {
  const page = Math.max(
    1,
    Math.min(100000, Number(url.searchParams.get("page")) || 1),
  );
  const limit = Math.max(
    1,
    Math.min(maxLimit, Number(url.searchParams.get("limit")) || 20),
  );
  return {
    page: Math.floor(page),
    limit: Math.floor(limit),
    skip: (Math.floor(page) - 1) * Math.floor(limit),
  };
}
export const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 200);
