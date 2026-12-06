"use strict";

const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const https = require("node:https");
const { after, beforeEach, test } = require("node:test");

const originalRequest = https.request;
const calls = [];
let upstream = { statusCode: 200, body: "[]" };

https.request = (options, callback) => {
  const call = { options, chunks: [] };
  calls.push(call);

  const req = new EventEmitter();
  req.write = (chunk) => call.chunks.push(Buffer.from(chunk));
  req.setTimeout = () => {};
  req.destroy = (error) => req.emit("error", error);
  req.end = () => {
    const res = new EventEmitter();
    res.statusCode = upstream.statusCode;
    setImmediate(() => {
      callback(res);
      if (upstream.body) res.emit("data", Buffer.from(upstream.body));
      res.emit("end");
    });
  };
  return req;
};

const { handler } = require("./data.js");

after(() => {
  https.request = originalRequest;
});

beforeEach(() => {
  calls.length = 0;
  upstream = { statusCode: 200, body: "[]" };
});

function event(httpMethod, options = {}) {
  return {
    httpMethod,
    queryStringParameters: options.queryStringParameters || {},
    body: options.body,
  };
}

test("GET reads an allowlisted collection and returns its value", async () => {
  upstream.body = JSON.stringify([{ value: [{ equipment_id: "eq-1" }], updated_at: "2026-12-06T10:00:00Z" }]);

  const response = await handler(event("GET", { queryStringParameters: { key: "equipment" } }));

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body).value, [{ equipment_id: "eq-1" }]);
  assert.equal(calls.length, 1);
  assert.match(calls[0].options.path, /key=eq\.equipment/);
  assert.equal(calls[0].options.method, "GET");
});

test("GET rejects unsupported keys before making an upstream request", async () => {
  const response = await handler(event("GET", { queryStringParameters: { key: "users_private_dump" } }));

  assert.equal(response.statusCode, 400);
  assert.equal(calls.length, 0);
});

test("POST accepts an allowlisted collection with an array payload", async () => {
  const payload = { key: "equipment", value: [{ equipment_id: "eq-2", name: "مضخة" }] };

  const response = await handler(event("POST", { body: JSON.stringify(payload) }));

  assert.equal(response.statusCode, 200);
  assert.equal(JSON.parse(response.body).count, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.method, "POST");
  assert.deepEqual(JSON.parse(Buffer.concat(calls[0].chunks).toString("utf8")), {
    ...payload,
    updated_at: JSON.parse(Buffer.concat(calls[0].chunks).toString("utf8")).updated_at,
  });
});

test("POST rejects unsupported keys before making an upstream request", async () => {
  const response = await handler(event("POST", {
    body: JSON.stringify({ key: "arbitrary_table", value: [] }),
  }));

  assert.equal(response.statusCode, 400);
  assert.equal(calls.length, 0);
});

test("POST rejects non-array values before making an upstream request", async () => {
  const response = await handler(event("POST", {
    body: JSON.stringify({ key: "equipment", value: { equipment_id: "eq-3" } }),
  }));

  assert.equal(response.statusCode, 400);
  assert.equal(calls.length, 0);
});

test("OPTIONS responds without contacting the database", async () => {
  const response = await handler(event("OPTIONS"));

  assert.equal(response.statusCode, 200);
  assert.equal(calls.length, 0);
});

test("unsupported HTTP methods return 405 without contacting the database", async () => {
  const response = await handler(event("DELETE"));

  assert.equal(response.statusCode, 405);
  assert.equal(calls.length, 0);
});

test("upstream database errors are surfaced as a gateway failure", async () => {
  upstream = { statusCode: 403, body: "permission denied" };

  const response = await handler(event("GET", { queryStringParameters: { key: "equipment" } }));

  assert.equal(response.statusCode, 502);
  assert.equal(calls.length, 1);
});
