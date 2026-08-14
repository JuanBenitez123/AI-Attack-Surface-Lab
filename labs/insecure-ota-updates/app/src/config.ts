export const PORT = Number(process.env.PORT ?? 3000);
export const UPDATE_ORIGIN = process.env.UPDATE_ORIGIN ?? 'http://localhost:3001';
export const RUNTIME_VERSION = '1';

// The client is the app binary. It ships with the developer's PUBLIC key pinned
// inside it — the only thing that can prove a bundle was authored by the
// developer rather than merely served by whoever answers at the update origin.
// The matching private key exists only on the author's machine and is never part
// of this lab. The vulnerable apply path does not use this key; the patched one
// does. It is NEVER fetched from the origin — publisher identity and delivery
// must not collapse into the same untrusted party.
export const DEVELOPER_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAXALwEGr8XxCLT3himeNTSQh18kjWxQB/H39xUxpoJ+g=
-----END PUBLIC KEY-----`;
