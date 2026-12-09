// Gera a chave privada VAPID. Rode uma vez e cole o resultado em "wrangler secret put VAPID_PRIVATE_KEY".
// Não salve a saída em arquivo nem envie para o GitHub.
const { privateKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
console.log(JSON.stringify(await crypto.subtle.exportKey("jwk", privateKey)));
