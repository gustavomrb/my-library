import { z } from 'zod';
import { METADATA_PROVIDERS } from './metadata-providers.js';

export const optionalExternalRatingSourceSchema = z
  .union([
    z.enum(METADATA_PROVIDERS, {
      error: 'Informe uma fonte de Média externa válida.',
    }),
    z.null(),
  ])
  .optional();
