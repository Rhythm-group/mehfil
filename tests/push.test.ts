import { test } from "node:test";
import assert from "node:assert/strict";
import { createDecipheriv, createECDH, createHmac, createPublicKey, randomBytes, verify } from "node:crypto";
import { NextRequest } from "next/server";
import { encryptPayload, validPushEndpoint, vapidToken } from "../server/production/push";

const hmac = (key: Buffer, data: Buffer) => createHmac("sha256", key).update(data).digest();

/** What a phone does on receipt (RFC 8291 / RFC 8188), written out independently of the sender. */
function decryptAsPhone(body: Buffer, phone: ReturnType<typeof createECDH>, authSecret: Buffer) {
  const salt = body.subarray(0, 16);
  const recordSize = body.readUInt32BE(16);
  const idLength = body.readUInt8(20);
  const serverPublic = body.subarray(21, 21 + idLength);
  const ciphertext = body.subarray(21 + idLength);
  assert.equal(recordSize, 4096);
  const shared = phone.computeSecret(serverPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), phone.getPublicKey(), serverPublic, Buffer.from([1])]);
  const ikm = hmac(hmac(authSecret, shared), keyInfo);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);
  const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(ciphertext.subarray(-16));
  const plain = Buffer.concat([decipher.update(ciphertext.subarray(0, -16)), decipher.final()]);
  assert.equal(plain[plain.length - 1], 2, "ends with the last-record delimiter");
  return plain.subarray(0, -1).toString();
}

test("push messages decrypt on the phone, and only with that phone's keys", () => {
  const phone = createECDH("prime256v1");
  phone.generateKeys();
  const auth = randomBytes(16);
  const keys = { p256dh: phone.getPublicKey("base64url"), auth: auth.toString("base64url") };
  const message = JSON.stringify({ title: "You're in: Chess evening", body: "Your place is confirmed.", url: "/r/e1/" });
  const body = encryptPayload(message, keys);
  assert.equal(decryptAsPhone(body, phone, auth), message);
  assert.notEqual(encryptPayload(message, keys).toString("hex"), body.toString("hex"), "each message uses a fresh key and salt");
  const stranger = createECDH("prime256v1");
  stranger.generateKeys();
  assert.throws(() => decryptAsPhone(body, stranger, auth), "another phone can't read it");
  assert.throws(() => encryptPayload(message, { p256dh: "short", auth: keys.auth }), /Invalid subscription keys/);
});

test("the VAPID token is a valid ES256 JWT for the push service", () => {
  const server = createECDH("prime256v1");
  server.generateKeys();
  const config = { publicKey: server.getPublicKey("base64url"), privateKey: server.getPrivateKey("base64url"), subject: "mailto:team@mehfil.example" };
  const now = Date.parse("2026-12-25T00:00:00Z");
  const token = vapidToken("https://fcm.googleapis.com", config, now);
  const [header, payload, signature] = token.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(header, "base64url").toString()), { typ: "JWT", alg: "ES256" });
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
  assert.equal(claims.aud, "https://fcm.googleapis.com");
  assert.equal(claims.sub, "mailto:team@mehfil.example");
  assert.equal(claims.exp, now / 1000 + 12 * 3600);
  const pub = Buffer.from(config.publicKey, "base64url");
  const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") } });
  assert.equal(verify("sha256", Buffer.from(`${header}.${payload}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url")), true);
});

test("only the browsers' push services are accepted as delivery addresses", () => {
  for (const ok of ["https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/abc", "https://web.push.apple.com/QK", "https://wns2-par02p.notify.windows.com/w/?token=x"]) {
    assert.equal(validPushEndpoint(ok), true, ok);
  }
  for (const bad of ["http://fcm.googleapis.com/x", "https://evil.example/fcm.googleapis.com", "https://fcm.googleapis.com.evil.example/x", "https://localhost/x", "https://169.254.169.254/latest", "https://fcm.googleapis.com:8443/x", 42, ""]) {
    assert.equal(validPushEndpoint(bad), false, String(bad));
  }
});

test("push subscription routes require sign-in", async () => {
  const route = await import("../app/api/v1/push/subscription/route");
  const body = JSON.stringify({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "x", auth: "y" } });
  assert.equal((await route.POST(new NextRequest("http://localhost/api/v1/push/subscription", { method: "POST", body }))).status, 401);
  assert.equal((await route.DELETE(new NextRequest("http://localhost/api/v1/push/subscription", { method: "DELETE", body }))).status, 401);
});
