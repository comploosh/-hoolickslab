import firebaseConfig from '../../firebase-applet-config.json';
import { AUTHORIZED_OWNER_EMAIL } from './googleDocsParser';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/documents.readonly',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
] as const;

export interface WorkspaceUser {
  email: string | null;
  displayName: string | null;
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    hint?: string;
    callback: (response: GoogleTokenResponse) => void;
    error_callback?: (err: { type?: string; message?: string }) => void;
  }) => GoogleTokenClient;
  revoke?: (token: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2;
      };
    };
  }
}

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

// In-memory cache ONLY for the OAuth access token & active profile (never stored in localStorage/sessionStorage).
let cachedAccessToken: string | null = null;
let cachedUser: WorkspaceUser | null = null;
let gsiLoadPromise: Promise<GoogleAccountsOAuth2> | null = null;

function getOAuthClientId(): string {
  const fromEnv =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_GOOGLE_CLIENT_ID === 'string'
      ? import.meta.env.VITE_GOOGLE_CLIENT_ID.trim()
      : '';
  return fromEnv || firebaseConfig.oAuthClientId || '';
}

function loadGoogleIdentityServices(): Promise<GoogleAccountsOAuth2> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Identity Services requires a browser environment.'));
  }

  const existing = window.google?.accounts?.oauth2;
  if (existing) {
    return Promise.resolve(existing);
  }

  if (gsiLoadPromise) {
    return gsiLoadPromise;
  }

  gsiLoadPromise = new Promise<GoogleAccountsOAuth2>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      const oauth2 = window.google?.accounts?.oauth2;
      if (oauth2) {
        resolve(oauth2);
      } else {
        gsiLoadPromise = null;
        reject(new Error('Google OAuth client failed to initialize.'));
      }
    };
    script.onerror = () => {
      gsiLoadPromise = null;
      reject(new Error('Failed to load Google Identity Services script.'));
    };
    document.head.appendChild(script);
  });

  return gsiLoadPromise;
}

async function fetchGoogleUserInfo(accessToken: string): Promise<WorkspaceUser> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      return { email: null, displayName: null };
    }
    const data = (await res.json()) as { email?: string; name?: string };
    return {
      email: typeof data.email === 'string' ? data.email : null,
      displayName: typeof data.name === 'string' ? data.name : null,
    };
  } catch {
    return { email: null, displayName: null };
  }
}

export const initAuth = (
  onAuthSuccess?: (user: WorkspaceUser, token: string) => void,
  onAuthFailure?: () => void
) => {
  if (cachedAccessToken && cachedUser) {
    onAuthSuccess?.(cachedUser, cachedAccessToken);
  } else {
    onAuthFailure?.();
  }
  return () => {};
};

export const googleSignIn = async (): Promise<{ user: WorkspaceUser; accessToken: string } | null> => {
  const clientId = getOAuthClientId();
  if (!clientId) {
    throw new Error('Google OAuth client ID is not configured.');
  }

  const oauth2 = await loadGoogleIdentityServices();

  const token = await new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: ['openid', 'email', 'profile', ...WORKSPACE_SCOPES].join(' '),
      hint: AUTHORIZED_OWNER_EMAIL,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error_description || response.error || 'Google OAuth cancelled'));
          return;
        }
        resolve(response.access_token);
      },
      error_callback: (err) => {
        reject(new Error(err.message || err.type || 'Google OAuth popup error'));
      },
    });

    client.requestAccessToken({ prompt: 'select_account', hint: AUTHORIZED_OWNER_EMAIL });
  });

  const user = await fetchGoogleUserInfo(token);
  cachedAccessToken = token;
  cachedUser = user;
  return { user, accessToken: token };
};

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const getCurrentUserEmail = (): string | null => {
  return cachedUser?.email ?? null;
};

export const clearCachedAccessToken = () => {
  cachedAccessToken = null;
  cachedUser = null;
};

export const logout = async () => {
  const token = cachedAccessToken;
  cachedAccessToken = null;
  cachedUser = null;
  if (token && typeof window !== 'undefined' && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token);
    } catch {
      // Ignore revoke failure during logout
    }
  }
};
