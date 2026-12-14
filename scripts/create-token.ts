// Creates an API token for Muse. The raw token is printed ONCE; only its hash is stored.
// Usage: npm run token -- "muse"
import { openDatabase } from '../src/db/client';
import { createApiToken } from '../src/server/auth';
import { tokenNameSchema } from '../src/lib/schemas';

const { name } = tokenNameSchema.parse({ name: process.argv[2] ?? 'muse' });
const { db, sqlite } = openDatabase();
const token = createApiToken(db, name);
sqlite.close();
console.log(token);
