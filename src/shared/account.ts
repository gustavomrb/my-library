import { z } from 'zod';

export const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Informe seu nome.')
    .max(100, 'O nome pode ter no máximo 100 caracteres.'),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export interface AccountProfile {
  id: string;
  name: string;
  email: string;
}

export interface AccountProfileResponse {
  user: AccountProfile;
}
