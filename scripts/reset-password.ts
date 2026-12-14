import 'dotenv/config';
import { resetPassword } from '../src/server/cli/reset-password.js';
import { readCliFlag } from '../src/server/cli/shared.js';
import { createDatabase } from '../src/server/db/client.js';
import { readServerEnv } from '../src/server/env.js';

async function main() {
  const env = readServerEnv();
  const newPassword =
    readCliFlag('--password') ?? process.env.NEW_PASSWORD ?? process.env.SEED_PASSWORD ?? '';
  const email = readCliFlag('--email') ?? env.allowedEmail;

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
