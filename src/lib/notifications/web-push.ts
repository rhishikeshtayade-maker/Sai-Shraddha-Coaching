/**
 * Zero-dependency Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID ES256) sender
 * built purely on standard Web Crypto API (`crypto.subtle`) and `fetch()`.
 *
 * Works natively in Cloudflare Workers (`workerd`), Edge runtimes, and Node.js 20+
 * without Node-specific `https`/`crypto` dependencies from `web-push`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  url: string;
}

export interface WebPushDispatchItem extends WebPushPayload {
  recipientProfileId: string;
}

export interface WebPushDispatchSummary {
  attempted: number;
  sent: number;
  failed: number;
  skippedReason?: string;
}

const DEFAULT_VAPID_SUBJECT = "mailto:admin@saishraddhacoaching.in";

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function base64UrlToBytes(base64Url: string, label = "value"): Uint8Array {
  const cleaned = base64Url
    .trim()
    .replace(/^['"]+|['"]+$/g, "")
    .replace(/\s+/g, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .replace(/=+$/g, "");

  if (!cleaned || cleaned.length % 4 === 1 || !/^[A-Za-z0-9+/]+$/.test(cleaned)) {
    throw new Error(`Invalid base64url encoding for ${label} (length=${cleaned.length}).`);
  }

  const paddedLength = Math.ceil(cleaned.length / 4) * 4;
  const padded = cleaned.padEnd(paddedLength, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, a) => sum + a.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.byteLength;
  }
  return out;
}

async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, toArrayBuffer(data));
  return new Uint8Array(sig);
}

/**
 * Generates an RFC 8292 VAPID Authorization header (`vapid t=<jwt>, k=<pub>`).
 */
export async function createVapidAuthHeader(params: {
  endpoint: string;
  publicKey: string;
  privateKey: string;
  subject: string;
  expirationSeconds?: number;
}): Promise<string> {
  const origin = new URL(params.endpoint).origin;
  const pubBytes = base64UrlToBytes(params.publicKey, "VAPID_PUBLIC_KEY");
  const privBytes = base64UrlToBytes(params.privateKey, "VAPID_PRIVATE_KEY");

  if (pubBytes.byteLength !== 65 || pubBytes[0] !== 0x04) {
    throw new Error("Invalid VAPID public key format (expected 65-byte uncompressed P-256 key).");
  }
  if (privBytes.byteLength !== 32) {
    throw new Error("Invalid VAPID private key format (expected 32-byte P-256 scalar).");
  }

  const x = bytesToBase64Url(pubBytes.slice(1, 33));
  const y = bytesToBase64Url(pubBytes.slice(33, 65));
  const d = bytesToBase64Url(privBytes);

  const signingKey = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      x,
      y,
      d,
      key_ops: ["sign"],
      ext: true,
    },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );

  const encoder = new TextEncoder();
  const headerB64 = bytesToBase64Url(
    encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" }))
  );
  const exp =
    params.expirationSeconds ?? Math.floor(Date.now() / 1000) + 12 * 60 * 60;
  const payloadB64 = bytesToBase64Url(
    encoder.encode(JSON.stringify({ aud: origin, exp, sub: params.subject }))
  );
  const signingInput = `${headerB64}.${payloadB64}`;

  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      signingKey,
      toArrayBuffer(encoder.encode(signingInput))
    )
  );

  const jwt = `${signingInput}.${bytesToBase64Url(signature)}`;
  return `vapid t=${jwt}, k=${params.publicKey.trim()}`;
}

/**
 * Encrypts a JSON push payload using RFC 8291 (`aes128gcm`) content encoding.
 */
export async function encryptWebPushPayload(params: {
  payload: WebPushPayload;
  p256dh: string;
  auth: string;
}): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const uaPublicBytes = base64UrlToBytes(params.p256dh, "p256dh");
  const authSecret = base64UrlToBytes(params.auth, "auth");

  if (uaPublicBytes.byteLength !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error("Invalid subscriber p256dh key.");
  }
  if (authSecret.byteLength < 16) {
    throw new Error("Invalid subscriber auth secret.");
  }

  const uaPublicKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(uaPublicBytes),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );

  const localKeyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );

  const asPublicBytes = new Uint8Array(
    await crypto.subtle.exportKey("raw", localKeyPair.publicKey)
  );

  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: uaPublicKey },
      localKeyPair.privateKey,
      256
    )
  );

  // RFC 8291 §3.4 Key Derivation
  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concatBytes(
    encoder.encode("WebPush: info\0"),
    uaPublicBytes,
    asPublicBytes,
    new Uint8Array([0x01])
  );
  const ikm = await hmacSha256(prkKey, keyInfo);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmacSha256(salt, ikm);

  const cekInfo = concatBytes(
    encoder.encode("Content-Encoding: aes128gcm\0"),
    new Uint8Array([0x01])
  );
  const cek = (await hmacSha256(prk, cekInfo)).slice(0, 16);

  const nonceInfo = concatBytes(
    encoder.encode("Content-Encoding: nonce\0"),
    new Uint8Array([0x01])
  );
  const nonce = (await hmacSha256(prk, nonceInfo)).slice(0, 12);

  // RFC 8188 single-record plaintext + 0x02 delimiter
  const payloadBytes = encoder.encode(JSON.stringify(params.payload));
  const plaintext = concatBytes(payloadBytes, new Uint8Array([0x02]));

  const aesKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(cek),
    { name: "AES-GCM", length: 128 },
    false,
    ["encrypt"]
  );

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: toArrayBuffer(nonce) },
      aesKey,
      toArrayBuffer(plaintext)
    )
  );

  // RFC 8188 header: salt(16) || rs(4) || idlen(1) || keyid(65)
  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, 4096, false);
  const header = concatBytes(
    salt,
    recordSize,
    new Uint8Array([asPublicBytes.byteLength]),
    asPublicBytes
  );

  return concatBytes(header, ciphertext);
}

function getVapidConfig():
  | { ok: true; publicKey: string; privateKey: string; subject: string }
  | { ok: false; reason: string } {
  const publicKey = (
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
    process.env.VAPID_PUBLIC_KEY ||
    ""
  ).trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = (process.env.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT).trim();

  if (!publicKey) {
    return {
      ok: false,
      reason: "missing NEXT_PUBLIC_VAPID_PUBLIC_KEY",
    };
  }
  if (!privateKey) {
    return {
      ok: false,
      reason: "missing VAPID_PRIVATE_KEY",
    };
  }
  if (!subject.startsWith("mailto:") && !subject.startsWith("https://")) {
    return {
      ok: false,
      reason: "invalid VAPID_SUBJECT (must start with mailto: or https://)",
    };
  }

  return { ok: true, publicKey, privateKey, subject };
}

/**
 * Dispatches encrypted Web Push notifications to all saved subscriptions for
 * the given institute users using the `get_institute_push_subscriptions_for_users`
 * SECURITY DEFINER RPC. Never throws and never logs secrets.
 */
export async function dispatchWebPushNotifications(
  supabase: SupabaseClient,
  items: WebPushDispatchItem[],
  contextLabel: string
): Promise<WebPushDispatchSummary> {
  if (items.length === 0) {
    return { attempted: 0, sent: 0, failed: 0, skippedReason: "no_items" };
  }

  const vapid = getVapidConfig();
  if (!vapid.ok) {
    console.warn(`[web-push:${contextLabel}] skipped: ${vapid.reason}`);
    return {
      attempted: 0,
      sent: 0,
      failed: 0,
      skippedReason: vapid.reason,
    };
  }

  const uniqueUserIds = Array.from(
    new Set(items.map((item) => item.recipientProfileId))
  );

  const { data: subRows, error: rpcError } = await supabase.rpc(
    "get_institute_push_subscriptions_for_users",
    { p_user_ids: uniqueUserIds }
  );

  if (rpcError) {
    console.error(
      `[web-push:${contextLabel}] subscription lookup failed:`,
      rpcError.code,
      rpcError.message
    );
    return {
      attempted: 0,
      sent: 0,
      failed: 0,
      skippedReason:
        rpcError.code === "42883" || rpcError.code === "PGRST202"
          ? "missing_rpc_20261224000004"
          : `rpc_error_${rpcError.code ?? "unknown"}`,
    };
  }

  const subscriptions = (subRows ?? []) as PushSubscriptionRecord[];
  if (subscriptions.length === 0) {
    console.info(
      `[web-push:${contextLabel}] no active push subscriptions found for ${uniqueUserIds.length} user(s)`
    );
    return {
      attempted: 0,
      sent: 0,
      failed: 0,
      skippedReason: "no_subscriptions",
    };
  }

  const itemByUser = new Map<string, WebPushDispatchItem>();
  for (const item of items) {
    itemByUser.set(item.recipientProfileId, item);
  }

  let attempted = 0;
  let sent = 0;
  let failed = 0;

  await Promise.all(
    subscriptions.map(async (sub) => {
      const item = itemByUser.get(sub.user_id);
      if (!item) return;

      attempted += 1;
      try {
        const body = await encryptWebPushPayload({
          payload: {
            title: item.title,
            body: item.body,
            url: item.url,
          },
          p256dh: sub.p256dh,
          auth: sub.auth,
        });

        const authorization = await createVapidAuthHeader({
          endpoint: sub.endpoint,
          publicKey: vapid.publicKey,
          privateKey: vapid.privateKey,
          subject: vapid.subject,
        });

        const response = await fetch(sub.endpoint, {
          method: "POST",
          headers: {
            Authorization: authorization,
            "Content-Type": "application/octet-stream",
            "Content-Encoding": "aes128gcm",
            TTL: "86400",
            Urgency: "high",
          },
          body: toArrayBuffer(body),
        });

        if (response.ok) {
          sent += 1;
        } else {
          failed += 1;
          const errText = await response.text().catch(() => "");
          let endpointHost = "unknown";
          try {
            endpointHost = new URL(sub.endpoint).host;
          } catch {
            // Keep default host label
          }
          console.error(
            `[web-push:${contextLabel}] push delivery failed status=${response.status} host=${endpointHost} body=${errText.slice(0, 120)}`
          );
        }
      } catch (err) {
        failed += 1;
        console.error(
          `[web-push:${contextLabel}] dispatch error:`,
          err instanceof Error ? err.message : String(err)
        );
      }
    })
  );

  console.info(
    `[web-push:${contextLabel}] completed attempted=${attempted} sent=${sent} failed=${failed}`
  );
  return { attempted, sent, failed };
}
