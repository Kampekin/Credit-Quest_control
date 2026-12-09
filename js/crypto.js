const privacyError = () =>
  new Error('Player names need a secure connection. Open the game over HTTPS or localhost.');
export async function createVault(cryptoApi = globalThis.crypto) {
  try {
    let key = await cryptoApi.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt'
    ]);
    return {
      async seal(name) {
        const bytes = new TextEncoder().encode(name);
        try {
          const iv = cryptoApi.getRandomValues(new Uint8Array(12));
          const data = await cryptoApi.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
          return { iv, bytes: new Uint8Array(data) };
        } catch {
          throw privacyError();
        } finally {
          bytes.fill(0);
        }
      },
      async open(value) {
        try {
          const data = new Uint8Array(
            await cryptoApi.subtle.decrypt({ name: 'AES-GCM', iv: value.iv }, key, value.bytes)
          );
          try {
            return new TextDecoder().decode(data);
          } finally {
            data.fill(0);
          }
        } catch {
          throw privacyError();
        }
      },
      dispose() {
        key = null;
      }
    };
  } catch {
    throw privacyError();
  }
}
