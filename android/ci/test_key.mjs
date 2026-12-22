// A throw-away signing key for the tests, made with the dashboard's own code (_andMakeKey: WebCrypto RSA 2048, PKCS#8, base64).
const k = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
console.log(Buffer.from(await crypto.subtle.exportKey('pkcs8', k.privateKey)).toString('base64'));
