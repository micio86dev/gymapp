import { openDatabase } from './client';
import { seedRoutines } from './seed';

const { db, sqlite } = openDatabase();
console.log(`seed: ${seedRoutines(db)} routine(s) created`);
sqlite.close();
