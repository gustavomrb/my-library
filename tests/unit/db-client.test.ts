import { NeonDatabase } from 'drizzle-orm/neon-serverless';
import { describe, expect, it } from 'vitest';
import { createDatabase, isNeonUrl } from '../../src/server/db/client.js';

describe('createDatabase', () => {
  it('detecta URLs do Neon e usa o driver neon-serverless (com suporte a transações)', async () => {
    const neonUrl = 'postgresql://user:pass@ep-cool-123.us-east-2.aws.neon.tech/neondb?sslmode=require';
    expect(isNeonUrl(neonUrl)).toBe(true);

    const handle = createDatabase(neonUrl);
    try {
      expect(handle.db).toBeInstanceOf(NeonDatabase);
    } finally {
      await handle.close();
    }
  });
});
