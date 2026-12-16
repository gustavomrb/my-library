import type { AccountProfile, AccountProfileResponse } from '@shared/account';

export interface ApiErrorResult {
  ok: false;
  message: string;
}

export interface ApiSuccessResult<T = void> {
  ok: true;
  data: T;
}

export type ApiResult<T = void> = ApiSuccessResult<T> | ApiErrorResult;

interface BetterAuthSessionResponse {
  user?: {
    id: string;
    name: string;
    email: string;
  };
}

export async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string; message?: string; code?: string };
    if (body.code === 'INVALID_EMAIL_OR_PASSWORD') {
      return 'E-mail ou senha incorretos.';
    }
    if (body.code === 'INVALID_PASSWORD') {
      return 'Senha atual incorreta.';
    }
    if (body.code === 'PASSWORD_TOO_SHORT') {
      return 'A nova senha deve ter pelo menos 8 caracteres.';
    }
    if (typeof body.error === 'string' && body.error.trim()) {
      return body.error;
    }
    if (typeof body.message === 'string' && body.message.trim()) {
      return body.message;
    }
  } catch {
    // fallback abaixo
  }
  return fallback;
}

export async function requestJson<T>(
  url: string,
  init: RequestInit,
  fallbackError: string,
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      credentials: 'include',
      ...init,
    });
    if (!res.ok) {
      const message = await parseErrorMessage(res, fallbackError);
      return { ok: false, message };
    }
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch {
    return { ok: false, message: 'Não foi possível conectar ao servidor.' };
  }
}

export type ProfileFetchStatus =
  | { status: 'authenticated'; profile: AccountProfile }
  | { status: 'unauthenticated' }
  | { status: 'offline' };

export async function fetchCurrentProfileStatus(): Promise<ProfileFetchStatus> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 'offline' };
  }
  try {
    const res = await fetch('/api/auth/get-session', {
      method: 'GET',
      credentials: 'include',
    });
    if (res.status === 401 || res.status === 403) {
      return { status: 'unauthenticated' };
    }
    if (!res.ok) {
      return { status: 'offline' };
    }
    const data = (await res.json()) as BetterAuthSessionResponse | null;
    if (!data?.user) {
      return { status: 'unauthenticated' };
    }
    return {
      status: 'authenticated',
      profile: {
        id: data.user.id,
        name: data.user.name,
        email: data.user.email,
      },
    };
  } catch {
    return { status: 'offline' };
  }
}

export async function fetchCurrentProfile(): Promise<AccountProfile | null> {
  const result = await fetchCurrentProfileStatus();
  return result.status === 'authenticated' ? result.profile : null;
}

export async function signInWithEmail(
  email: string,
  password: string,
): Promise<ApiResult<AccountProfile>> {
  const res = await fetch('/api/auth/sign-in/email', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  if (!res.ok) {
    const message = await parseErrorMessage(res, 'E-mail ou senha incorretos.');
    return { ok: false, message };
  }

  const profile = await fetchCurrentProfile();
  if (!profile) {
    return { ok: false, message: 'Não foi possível carregar sua conta.' };
  }
  return { ok: true, data: profile };
}

export async function updateAccountName(name: string): Promise<ApiResult<AccountProfile>> {
  const res = await fetch('/api/account/profile', {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });

  if (!res.ok) {
    const message = await parseErrorMessage(res, 'Não foi possível atualizar seu nome.');
    return { ok: false, message };
  }

  const data = (await res.json()) as AccountProfileResponse;
  return { ok: true, data: data.user };
}

export async function changeAccountPassword(
  currentPassword: string,
  newPassword: string,
): Promise<ApiResult> {
  const res = await fetch('/api/auth/change-password', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      currentPassword,
      newPassword,
      revokeOtherSessions: false,
    }),
  });

  if (!res.ok) {
    const message = await parseErrorMessage(res, 'Não foi possível alterar a senha.');
    return { ok: false, message };
  }

  return { ok: true, data: undefined };
}

export async function signOutAccount(): Promise<ApiResult> {
  const res = await fetch('/api/auth/sign-out', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({}),
  });

  if (!res.ok) {
    const message = await parseErrorMessage(res, 'Não foi possível encerrar a sessão.');
    return { ok: false, message };
  }

  return { ok: true, data: undefined };
}

export type ExportLibraryResult =
  | { ok: true; filename: string }
  | { ok: false; offline: boolean; message: string };

const OFFLINE_EXPORT_MESSAGE =
  'Você está sem conexão. A exportação da Biblioteca em JSON exige conexão com a internet.';

function extractFilenameFromDisposition(header: string | null): string {
  if (header) {
    const quotedMatch = header.match(/filename="([^"]+)"/i);
    if (quotedMatch?.[1]) {
      return quotedMatch[1];
    }
    const bareMatch = header.match(/filename=([^;\s]+)/i);
    if (bareMatch?.[1]) {
      return bareMatch[1];
    }
  }
  const today = new Date().toISOString().slice(0, 10);
  return `biblioteca-pessoal-${today}.json`;
}

export async function downloadLibraryExport(): Promise<ExportLibraryResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, offline: true, message: OFFLINE_EXPORT_MESSAGE };
  }

  let res: Response;
  try {
    res = await fetch('/api/export', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });
  } catch {
    return { ok: false, offline: true, message: OFFLINE_EXPORT_MESSAGE };
  }

  if (!res.ok) {
    const message = await parseErrorMessage(
      res,
      'Não foi possível exportar sua Biblioteca no momento.',
    );
    return { ok: false, offline: false, message };
  }

  const filename = extractFilenameFromDisposition(res.headers.get('content-disposition'));
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1000);

  return { ok: true, filename };
}
