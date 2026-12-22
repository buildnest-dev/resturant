// Makes a fresh RS256 key pair and sets JWT_PRIVATE_KEY and JWKS on the PRODUCTION Convex deployment.
// Nothing secret is printed. Run once:  node scripts/set-prod-jwt.mjs
import { generateKeyPair, exportPKCS8, exportJWK } from 'jose';
import { execFileSync } from 'node:child_process';

const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
const pem = (await exportPKCS8(privateKey)).trimEnd().replace(/\n/g, ' ');
const jwk = await exportJWK(publicKey);
const jwks = JSON.stringify({ keys: [{ use: 'sig', ...jwk }] });

// The value goes in through stdin, so it never appears in a command line or shell history.
const run = (name, value) =>
  execFileSync('npx convex env set --prod ' + name, {
    input: value,
    stdio: ['pipe', 'ignore', 'inherit'],
    shell: true,
  });
run('JWT_PRIVATE_KEY', pem);
run('JWKS', jwks);
console.log('Production JWT_PRIVATE_KEY and JWKS are set.');
