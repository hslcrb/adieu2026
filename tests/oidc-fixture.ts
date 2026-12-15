import { generateKeyPairSync, randomUUID, sign } from "node:crypto";

// Each test process stands in for one provider. No private key leaves memory.
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const kid = randomUUID();
export const fixtureEmail = "oidc-fixture@example.invalid";
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

export function oidcKeys() {
  const key = { ...publicKey.export({ format: "jwk" }), use: "sig", alg: "RS256", kid };
  return Response.json({ keys: [key] }, { headers: { "Cache-Control": "public, max-age=3600" } });
}

type Claims = { sub: string; aud: string; nonce: string; iss?: string; azp?: string; iat?: number; exp?: number };
export function signIdentity(claims: Claims, corruptSignature = false) {
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: "RS256", typ: "JWT", kid });
  const payload = encode({ iss: "https://accounts.google.com", iat: now, exp: now + 3600, email: fixtureEmail, email_verified: true, ...claims });
  const input = header + "." + payload;
  const signature = sign("RSA-SHA256", Buffer.from(input), privateKey);
  if (corruptSignature) signature[0] ^= 1;
  return input + "." + signature.toString("base64url");
}
