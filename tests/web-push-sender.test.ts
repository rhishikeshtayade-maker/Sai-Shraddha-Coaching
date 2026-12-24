import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  base64UrlToBytes,
  bytesToBase64Url,
  createVapidAuthHeader,
  encryptWebPushPayload,
} from "../src/lib/notifications/web-push";

test("createVapidAuthHeader signs a valid RFC 8292 ES256 JWT verifiable with Web Crypto", async () => {
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const pubRaw = new Uint8Array(
    await crypto.subtle.exportKey("raw", keyPair.publicKey)
  );
  const privJwk = await crypto.subtle.exportKey("jwk", keyPair.privateKey);
  assert.ok(privJwk.d, "Expected JWK private scalar d");

  const publicKey = bytesToBase64Url(pubRaw);
  const privateKey = privJwk.d;

  const header = await createVapidAuthHeader({
    endpoint: "https://fcm.googleapis.com/fcm/send/sample-token",
    publicKey,
    privateKey,
    subject: "mailto:admin@saishraddhacoaching.in",
    expirationSeconds: 1800000000,
  });

  assert.match(header, /^vapid t=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+, k=/);
  const jwt = header.slice("vapid t=".length, header.indexOf(", k="));
  const [h, p, s] = jwt.split(".");

  const claims = JSON.parse(new TextDecoder().decode(base64UrlToBytes(p)));
  assert.equal(claims.aud, "https://fcm.googleapis.com");
  assert.equal(claims.sub, "mailto:admin@saishraddhacoaching.in");
  assert.equal(claims.exp, 1800000000);

  const sigBytes = base64UrlToBytes(s);
  const valid = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    keyPair.publicKey,
    sigBytes as BufferSource,
    new TextEncoder().encode(`${h}.${p}`)
  );
  assert.equal(valid, true);
});

test("encryptWebPushPayload produces valid RFC 8291 aes128gcm framed ciphertext", async () => {
  const uaKeyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const uaPubRaw = new Uint8Array(
    await crypto.subtle.exportKey("raw", uaKeyPair.publicKey)
  );
  const authSecret = crypto.getRandomValues(new Uint8Array(16));

  const body = await encryptWebPushPayload({
    payload: {
      title: "Attendance Marked: Absent",
      body: "You were marked Absent for Class 10 on 24 Dec 2026.",
      url: "/student/attendance",
    },
    p256dh: bytesToBase64Url(uaPubRaw),
    auth: bytesToBase64Url(authSecret),
  });

  // Header: salt(16) + rs(4) + idlen(1) + asPublic(65) = 86 bytes
  assert.ok(body.byteLength > 86 + 16);
  const rs = new DataView(body.buffer, body.byteOffset + 16, 4).getUint32(0, false);
  assert.equal(rs, 4096);
  assert.equal(body[20], 65);
  assert.equal(body[21], 0x04);
});

test("base64UrlToBytes decodes unpadded strings with '-', '_', whitespace, and surrounding quotes", () => {
  // Raw bytes containing values that encode to '+' and '/' in standard base64
  const raw = new Uint8Array([0xfb, 0xff, 0xfe, 0x3e, 0xff, 0xef, 0x41]);
  const b64url = bytesToBase64Url(raw);
  assert.ok(b64url.includes("-") || b64url.includes("_"));

  const decoded = base64UrlToBytes(`  "${b64url}\n"  `, "test_key");
  assert.deepEqual(decoded, raw);

  assert.throws(
    () => base64UrlToBytes("!!!invalid!!!", "bad_key"),
    /Invalid base64url encoding for bad_key/
  );
});

test("push dispatch RPC migration and server action wiring are properly configured", () => {
  const sql = fs.readFileSync(
    path.resolve("supabase/migrations/20261224000004_push_subscriptions_dispatch_rpc.sql"),
    "utf8"
  );
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_institute_push_subscriptions_for_users/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /v_caller_role NOT IN \('admin', 'tutor'\)/);
  assert.match(sql, /ps\.institute_id = v_caller_institute_id/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.get_institute_push_subscriptions_for_users/);

  for (const file of [
    "src/lib/actions/attendance.ts",
    "src/lib/actions/fees.ts",
    "src/lib/actions/tests.ts",
  ]) {
    const src = fs.readFileSync(path.resolve(file), "utf8");
    assert.match(src, /dispatchWebPushNotifications/);
  }
});
