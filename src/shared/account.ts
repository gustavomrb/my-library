export type { UpdateProfileInput } from './account.schemas.js';

export interface AccountProfile {
  id: string;
  name: string;
  email: string;
}

export interface AccountProfileResponse {
  user: AccountProfile;
}
