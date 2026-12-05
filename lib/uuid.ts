// Frontend UUID generation for the local-first migration's device-generated
// ids (closet items, uploaded images, AI usage entries, sketch job ids).
//
// Does NOT use the global `crypto.randomUUID()` -- confirmed directly on a
// real device build that it does not exist in this app's Hermes runtime
// (Expo SDK 54, this project's exact RN version) despite being a
// reasonable assumption for "a recent Hermes." A Math.random()-based v4
// UUID is fine here: every use is a local, device-only primary key, never
// a security token (the one thing that genuinely needs cryptographic
// randomness, the BYOK API key, already goes through Keychain via
// expo-secure-store, untouched by this).
export function randomUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
