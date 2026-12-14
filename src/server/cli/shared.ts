import { normalizeEmail } from '../auth.js';

export function resolveAllowedEmail(allowedEmailInput: string, targetEmailInput?: string): string {
  const allowedEmail = normalizeEmail(allowedEmailInput);
  if (!allowedEmail) {
    throw new Error('ALLOWED_EMAIL deve estar configurado.');
  }

  const targetEmail = normalizeEmail(targetEmailInput ?? allowedEmail);
  if (targetEmail !== allowedEmail) {
    throw new Error(
      `E-mail "${targetEmail}" não corresponde ao ALLOWED_EMAIL configurado ("${allowedEmail}").`,
    );
  }

  return targetEmail;
}

export function readCliFlag(flag: string, argv: string[] = process.argv): string | undefined {
  const idx = argv.indexOf(flag);
  if (idx !== -1 && argv[idx + 1]) {
    return argv[idx + 1];
  }
  return undefined;
}
