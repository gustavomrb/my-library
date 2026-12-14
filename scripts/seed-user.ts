import 'dotenv/config';
import { seedUser } from '../src/server/cli/seed-user.js';
import { createDatabase } from '../src/server/db/client.js';
import { readServerEnv } from '../src/server/env.js';

function readArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function main() {
  const env = readServerEnv();
  const password = readArg('--password') ?? process.env.SEED_PASSWORD ?? '';
  const name = readArg('--name') ?? process.env.SEED_NAME ?? 'Leitora';
  const email = readArg('--email') ?? env.allowedEmail;

  const { db, close } = createDatabase(env.databaseUrl);
  try {
    const result = await seedUser({
      db,
      env,
      email,
      password,
      name,
    });

    if (result.status === 'already_exists') {
      console.log(`Conta já existente para ${result.email} (nenhuma alteração feita).`);
    } else {
      console.log(`Conta criada com sucesso para ${result.email}.`);
    }
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error('Erro ao provisionar conta:', err instanceof Error ? err.message : err);
  process.exit(1);
});
