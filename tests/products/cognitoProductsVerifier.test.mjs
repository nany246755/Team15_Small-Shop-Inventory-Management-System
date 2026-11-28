import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { createTokenVerifier } from "../../backend/shared/auth/cognito.js";

const base64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

test("Floci access-token verifier checks cryptographic signature, issuer, client, token use and JWKS network URL", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "RS256", use: "sig" };
  const paths = [];
  globalThis.fetch = async (url) => {
    paths.push(url);
    return {
      ok: true,
      arrayBuffer: async () => Buffer.from(JSON.stringify({ keys: [jwk] }))
    };
  };
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    sub: "example-user", iss: "http://cognito-public-host/us-east-1_example",
    token_use: "access", client_id: "client-123", iat: now, exp: now + 120
  };
  function signedToken(payload) {
    const data = `${base64({ alg: "RS256", kid: "test-key", typ: "JWT" })}.${base64(payload)}`;
    const signature = createSign("RSA-SHA256").update(data).end().sign(privateKey).toString("base64url");
    return `${data}.${signature}`;
  }
  const verify = createTokenVerifier({
    userPoolId: "us-east-1_example", clientId: "client-123",
    endpoint: "http://cognito-public-host", jwksEndpoint: "http://floci-reachable-host"
  });
  assert.equal((await verify(signedToken(claims))).sub, "example-user");
  assert.deepEqual(paths, ["http://floci-reachable-host/us-east-1_example/.well-known/jwks.json"]);
  await assert.rejects(() => verify(signedToken({ ...claims, client_id: "another-app" })));
  await assert.rejects(() => verify(signedToken({ ...claims, token_use: "id" })));
  await assert.rejects(() => verify(signedToken({ ...claims, iss: "http://spoofed-host/pool" })));
  await assert.rejects(() => verify(signedToken({ ...claims, exp: now - 1 })));
});
