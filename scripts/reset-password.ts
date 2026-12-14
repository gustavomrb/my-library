import 'dotenv/config';
import { resetPassword } from '../src/server/cli/reset-password.js';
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
  const newPassword = readArg('--password') ?? process.env.NEW_PASSWORD ?? process.env.SEED_PASSWORD ?? '';
  const email = readArg('--email') ?? env.allowedEmail;

  const { db, close } = createDatabase(env.databaseUrl);
  try {
    const result = await resetPassword({
      db,
      env,
      email,
      newPassword,
    });

    console.log(`Senha redefinida com sucesso para ${result.email}. Sessões anteriores encerradas.`);
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error('Erro ao redefinir senha:', err instanceof Error ? err.message : err);
  process.exit(1);
});
