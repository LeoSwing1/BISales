import {createECDH} from 'node:crypto';
const key=createECDH('prime256v1');key.generateKeys();const privateKey=Buffer.alloc(32);const raw=key.getPrivateKey();raw.copy(privateKey,32-raw.length);
console.log('BI_PUSH_PUBLIC_KEY='+key.getPublicKey().toString('base64url'));
console.log('BI_PUSH_PRIVATE_KEY='+privateKey.toString('base64url'));
console.log('Keep the private key secret; enter it directly into Vercel.');
