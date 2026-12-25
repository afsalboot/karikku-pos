import test from "node:test";
import assert from "node:assert/strict";
import { closingDueAt, closingNote } from "../src/lib/closing-time.js";
import { settingSchema } from "../src/lib/validation.js";
import { settingsWithDefaults } from "../src/lib/settings-config.js";

const at = (text) => Date.parse(`${text}:00+05:30`);
const due = (opened, time) => new Date(closingDueAt(new Date(at(opened)), time)).toISOString();
const iso = (text) => new Date(at(text)).toISOString();

test("the register is due at the first closing time after it was opened", () => {
  assert.equal(due("2026-12-25T09:00", "22:00"), iso("2026-12-25T22:00"));
  assert.equal(due("2026-12-25T00:10", "22:00"), iso("2026-12-25T22:00"));
  assert.equal(due("2026-12-25T10:00", "01:00"), iso("2026-12-26T01:00"), "Closing after midnight");
  assert.equal(due("2026-12-25T22:30", "22:00"), iso("2026-12-26T22:00"), "Opened again after closing time");
  assert.equal(due("2026-12-31T10:00", "00:00"), iso("2027-01-01T00:00"));
});

test("the reminder waits for closing time and names a forgotten day", () => {
  const data = { dueAt: at("2026-12-25T21:30"), time: "21:30", openedOn: "2026-12-25" };
  assert.equal(closingNote(data, at("2026-12-25T21:29")), "");
  assert.equal(closingNote(data, at("2026-12-25T21:30")), "Closing time was 9:30 pm");
  assert.equal(closingNote(data, at("2026-12-26T08:00")), "Still open from 25 Dec 2026");
  assert.equal(closingNote({}, at("2026-12-25T23:00")), "", "Off, or already closed");
});

test("closing time is off until chosen and must be a real time", () => {
  assert.deepEqual(settingsWithDefaults({}).closing, { remind: false, time: "22:00" });
  const shape = settingSchema.shape.closing;
  assert.equal(shape.safeParse({ remind: true, time: "23:15" }).success, true);
  assert.equal(shape.safeParse({ remind: true, time: "" }).success, false);
  assert.equal(shape.safeParse(undefined).success, true, "A page opened before the update still saves");
});
