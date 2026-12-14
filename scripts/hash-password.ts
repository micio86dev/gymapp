// Prints an Argon2 hash for APP_PASSWORD_HASH. Usage: npm run hash-password -- "your password"
import { hashPassword } from '../src/server/auth';

const password = process.argv[2];
if (!password || password.length < 8) throw new Error('usage: npm run hash-password -- "<at least 8 chars>"');
console.log(await hashPassword(password));
