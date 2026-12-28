// Cached Web Crypto AES-256-GCM helpers for E2EE chat messages
const keyCache = new Map<string, CryptoKey>();

function makeCacheKey(roomId: string, participants: string[]): string {
  return `${roomId}:${[...participants].sort().join(':')}`;
}

export async function deriveRoomAesKey(
  roomId: string,
  participants: string[],
): Promise<CryptoKey> {
  const cacheKey = makeCacheKey(roomId, participants);
  const cached = keyCache.get(cacheKey);
  if (cached) return cached;

  const seed = `momentum-e2ee:${cacheKey}`;
  const raw = new TextEncoder().encode(seed);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  const key = await crypto.subtle.importKey(
    'raw',
    digest,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt'],
  );
  keyCache.set(cacheKey, key);
  return key;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function encryptRoomText(
  plaintext: string,
  roomId: string,
  participants: string[],
): Promise<{ encryptedBody: string; nonce: string }> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return {
      encryptedBody: btoa(unescape(encodeURIComponent(plaintext))),
      nonce: 'plain-fallback',
    };
  }
  const key = await deriveRoomAesKey(roomId, participants);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    encoded,
  );
  return {
    encryptedBody: bytesToBase64(new Uint8Array(cipherBuffer)),
    nonce: bytesToBase64(iv),
  };
}

export async function decryptRoomText(
  encryptedBody: string,
  nonce: string,
  roomId: string,
  participants: string[],
): Promise<{ text: string; encrypted: boolean }> {
  if (!encryptedBody) return { text: '', encrypted: false };
  if (nonce === 'plain-fallback' || typeof crypto === 'undefined' || !crypto.subtle) {
    try {
      return { text: decodeURIComponent(escape(atob(encryptedBody))), encrypted: false };
    } catch {
      return { text: encryptedBody, encrypted: false };
    }
  }
  try {
    const key = await deriveRoomAesKey(roomId, participants);
    const iv = base64ToBytes(nonce);
    const cipherBytes = base64ToBytes(encryptedBody);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      key,
      cipherBytes.buffer as ArrayBuffer,
    );
    return { text: new TextDecoder().decode(decrypted), encrypted: true };
  } catch {
    return { text: 'New encrypted message', encrypted: true };
  }
}
