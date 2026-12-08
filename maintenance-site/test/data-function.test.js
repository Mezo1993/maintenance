"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const https = require("node:https");
const { EventEmitter } = require("node:events");

const fs = require("node:fs");
const path = require("node:path");

// Unit tests use a synthetic test-mode configuration and mocked transport only.
const TEST_ENV = {
  MAINTENANCE_ENV: "test",
  SUPABASE_URL: "https://fjmjvehivjcodevqhihe.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_unit_test_placeholder",
};
for (const [key, value] of Object.entries(TEST_ENV)) process.env[key] = value;

const { handler } = require("../netlify/functions/data.js");

async function withEnv(overrides, run) {
  const keys = new Set([...Object.keys(TEST_ENV), ...Object.keys(overrides)]);
  const previous = new Map([...keys].map((key) => [key, process.env[key]]));
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(overrides, key)) {
      if (overrides[key] === undefined) delete process.env[key];
      else process.env[key] = overrides[key];
    } else if (Object.prototype.hasOwnProperty.call(TEST_ENV, key)) {
      process.env[key] = TEST_ENV[key];
    }
  }
  try {
    return await run();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("static publish copy stays byte-for-byte identical to the Netlify function", () => {
  const staticCopy = fs.readFileSync(path.join(__dirname, "../data.js"));
  const functionCopy = fs.readFileSync(path.join(__dirname, "../netlify/functions/data.js"));
  assert.deepEqual(staticCopy, functionCopy);
});

function withMockedHttps(statusCode, responseBody, run) {
  const originalRequest = https.request;
  let captured = null;
  https.request = (options, callback) => {
    captured = { options, body: "" };
    const req = new EventEmitter();
    req.setTimeout = () => req;
    req.write = (chunk) => { captured.body += chunk; };
    req.end = () => {
      const res = new EventEmitter();
      res.statusCode = statusCode;
      callback(res);
      queueMicrotask(() => {
        if (responseBody) res.emit("data", Buffer.from(responseBody, "utf8"));
        res.emit("end");
      });
    };
    return req;
  };

  return Promise.resolve()
    .then(() => run(() => captured))
    .finally(() => { https.request = originalRequest; });
}

function event(method, { key, body } = {}) {
  return {
    httpMethod: method,
    queryStringParameters: key === undefined ? {} : { key },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

test("OPTIONS preflight returns without contacting Supabase", async () => {
  await withMockedHttps(200, "", async (getRequest) => {
    const result = await handler(event("OPTIONS"));
    assert.equal(result.statusCode, 200);
    assert.equal(getRequest(), null);
  });
});

test("GET rejects a collection key outside the application allowlist", async () => {
  await withMockedHttps(200, "[]", async (getRequest) => {
    const result = await handler(event("GET", { key: "unrecognized_collection" }));
    assert.equal(result.statusCode, 400);
    assert.deepEqual(JSON.parse(result.body), { error: "unsupported key" });
    assert.equal(getRequest(), null);
  });
});

test("POST rejects a collection key outside the application allowlist", async () => {
  await withMockedHttps(201, "", async (getRequest) => {
    const result = await handler(event("POST", {
      body: { key: "unrecognized_collection", value: [] },
    }));
    assert.equal(result.statusCode, 400);
    assert.deepEqual(JSON.parse(result.body), { error: "unsupported key" });
    assert.equal(getRequest(), null);
  });
});

test("GET returns valid collection data and preserves Arabic UTF-8", async () => {
  const payload = JSON.stringify([{ value: [{ label: "معدة اختبار" }], updated_at: "2026-12-06T00:00:00Z" }]);
  await withMockedHttps(200, payload, async (getRequest) => {
    const result = await handler(event("GET", { key: "equipment" }));
    assert.equal(result.statusCode, 200);
    assert.deepEqual(JSON.parse(result.body).value, [{ label: "معدة اختبار" }]);
    assert.equal(JSON.parse(result.body).fn_version, 4);
    assert.equal(getRequest().options.method, "GET");
    assert.equal(getRequest().options.hostname, "fjmjvehivjcodevqhihe.supabase.co");
  });
});

test("POST accepts a known collection and sends the requested array", async () => {
  await withMockedHttps(201, "", async (getRequest) => {
    const value = [{ equipment_id: "EQ-001", name: "مضخة" }];
    const result = await handler(event("POST", { body: { key: "equipment", value } }));
    assert.equal(result.statusCode, 200);
    assert.equal(JSON.parse(result.body).count, 1);
    const request = getRequest();
    assert.equal(request.options.method, "POST");
    assert.equal(request.options.hostname, "fjmjvehivjcodevqhihe.supabase.co");
    assert.deepEqual(JSON.parse(request.body).value, value);
    assert.equal(JSON.parse(request.body).key, "equipment");
  });
});

test("POST rejects non-array values before contacting Supabase", async () => {
  await withMockedHttps(201, "", async (getRequest) => {
    const result = await handler(event("POST", {
      body: { key: "equipment", value: { unexpected: true } },
    }));
    assert.equal(result.statusCode, 400);
    assert.deepEqual(JSON.parse(result.body), { error: "value must be an array" });
    assert.equal(getRequest(), null);
  });
});

test("unsupported HTTP methods return 405", async () => {
  await withMockedHttps(200, "", async (getRequest) => {
    const result = await handler(event("DELETE"));
    assert.equal(result.statusCode, 405);
    assert.equal(getRequest(), null);
  });
});

test("GET accepts existing per-record invoice and spare-part image keys", async () => {
  await withMockedHttps(200, JSON.stringify([{ value: ["data:image/jpeg;base64,AA=="] }]), async (getRequest) => {
    for (const key of ["invimg-INV-0KR76N1", "spimg-SP-2R9NKL5"]) {
      const result = await handler(event("GET", { key }));
      assert.equal(result.statusCode, 200);
      assert.equal(getRequest().options.method, "GET");
    }
  });
});

test("POST accepts generated per-record image keys but rejects malformed image namespaces", async () => {
  await withMockedHttps(201, "", async (getRequest) => {
    for (const key of ["invimg-INV-0KR76N1", "spimg-SP-2R9NKL5"]) {
      const result = await handler(event("POST", { body: { key, value: ["data:image/jpeg;base64,AA=="] } }));
      assert.equal(result.statusCode, 200);
      assert.equal(JSON.parse(getRequest().body).key, key);
    }

    for (const key of ["invimg-anything", "spimg-SP-../../x", "invimg-INV-TOO-LONG-123"]) {
      const result = await handler(event("POST", { body: { key, value: [] } }));
      assert.equal(result.statusCode, 400);
    }
  });
});


test("GET does not expose upstream database error details", async () => {
  const secretDetail = "permission denied for relation app_storage internal_schema_detail";
  await withMockedHttps(403, secretDetail, async () => {
    const result = await handler(event("GET", { key: "equipment" }));
    assert.equal(result.statusCode, 502);
    assert.deepEqual(JSON.parse(result.body), { error: "database request failed" });
    assert.equal(result.body.includes(secretDetail), false);
  });
});

test("POST does not expose upstream database error details", async () => {
  const secretDetail = "duplicate key detail with internal constraint name";
  await withMockedHttps(409, secretDetail, async () => {
    const result = await handler(event("POST", { body: { key: "equipment", value: [] } }));
    assert.equal(result.statusCode, 502);
    assert.deepEqual(JSON.parse(result.body), { error: "database request failed" });
    assert.equal(result.body.includes(secretDetail), false);
  });
});

test("POST rejects malformed JSON as a client error without contacting Supabase", async () => {
  await withMockedHttps(201, "", async (getRequest) => {
    const result = await handler({ httpMethod: "POST", body: "{not-json" });
    assert.equal(result.statusCode, 400);
    assert.deepEqual(JSON.parse(result.body), { error: "invalid JSON body" });
    assert.equal(getRequest(), null);
  });
});

test("unexpected handler errors return a generic message", async () => {
  const originalRequest = https.request;
  https.request = () => { throw new Error("internal host and request details"); };
  try {
    const result = await handler(event("GET", { key: "equipment" }));
    assert.equal(result.statusCode, 500);
    assert.deepEqual(JSON.parse(result.body), { error: "internal server error" });
    assert.equal(result.body.includes("internal host"), false);
  } finally {
    https.request = originalRequest;
  }
});


test("test mode refuses the production project before any upstream request", async () => {
  await withEnv({
    MAINTENANCE_ENV: "test",
    SUPABASE_URL: "https://ccypshhswmzsyevprzyt.supabase.co",
  }, async () => {
    await withMockedHttps(200, "[]", async (getRequest) => {
      const get = await handler(event("GET", { key: "equipment" }));
      const post = await handler(event("POST", { body: { key: "equipment", value: [] } }));
      assert.equal(get.statusCode, 500);
      assert.equal(post.statusCode, 500);
      assert.equal(getRequest(), null);
    });
  });
});

test("missing environment, URL, or publishable key fails closed", async () => {
  const invalidConfigs = [
    { MAINTENANCE_ENV: undefined },
    { SUPABASE_URL: undefined },
    { SUPABASE_PUBLISHABLE_KEY: undefined },
    { SUPABASE_PUBLISHABLE_KEY: "service_role_or_secret_key_not_allowed" },
    { SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test key" },
    { SUPABASE_PUBLISHABLE_KEY: "sb_publishable_" },
  ];
  for (const overrides of invalidConfigs) {
    await withEnv(overrides, async () => {
      await withMockedHttps(200, "[]", async (getRequest) => {
        const result = await handler(event("GET", { key: "equipment" }));
        assert.equal(result.statusCode, 500);
        assert.equal(getRequest(), null);
      });
    });
  }
});

test("production mode refuses the isolated test project", async () => {
  await withEnv({
    MAINTENANCE_ENV: "production",
    SUPABASE_URL: "https://fjmjvehivjcodevqhihe.supabase.co",
  }, async () => {
    await withMockedHttps(200, "[]", async (getRequest) => {
      const result = await handler(event("GET", { key: "equipment" }));
      assert.equal(result.statusCode, 500);
      assert.equal(getRequest(), null);
    });
  });
});

test("invalid protocol, URL path, and unknown project hosts fail closed", async () => {
  for (const SUPABASE_URL of [
    "http://fjmjvehivjcodevqhihe.supabase.co",
    "https://fjmjvehivjcodevqhihe.supabase.co.evil.example",
    "https://fjmjvehivjcodevqhihe.supabase.co/other",
  ]) {
    await withEnv({ SUPABASE_URL }, async () => {
      await withMockedHttps(200, "[]", async (getRequest) => {
        const result = await handler(event("GET", { key: "equipment" }));
        assert.equal(result.statusCode, 500);
        assert.equal(getRequest(), null);
      });
    });
  }
});
