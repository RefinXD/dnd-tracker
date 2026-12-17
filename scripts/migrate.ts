// Applies the SQL migrations in ./drizzle (created by `npm run db:generate`).
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { db } from '../src/lib/server/db/index.ts';

migrate(db, { migrationsFolder: './drizzle' });
console.log('Migrations applied.');
