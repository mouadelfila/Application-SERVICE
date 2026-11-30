import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  CustomProvider,
  initializeAppCheck,
  ReCaptchaV3Provider,
  type AppCheck,
} from 'firebase/app-check';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

let cachedApp: FirebaseApp | null = null;
let cachedAppCheck: AppCheck | null = null;
let cachedAi: AI | null = null;

export function isFirebaseConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.projectId &&
      firebaseConfig.appId,
  );
}

export function getFirebaseAiClient(): AI {
  if (!isFirebaseConfigured()) {
    throw new Error(
      'Configuration Firebase manquante dans .env (VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID).',
    );
  }

  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }

  if (!cachedAppCheck && typeof window !== 'undefined') {
    const debugToken = (import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN || '').trim();
    if (debugToken) {
      (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
    }

    const recaptchaSiteKey = (import.meta.env.VITE_FIREBASE_RECAPTCHA_SITE_KEY || '').trim();
    const provider = recaptchaSiteKey
      ? new ReCaptchaV3Provider(recaptchaSiteKey)
      : new CustomProvider({
          getToken: async () => ({
            token: '',
            expireTimeMillis: Date.now() + 60 * 60 * 1000,
          }),
        });

    cachedAppCheck = initializeAppCheck(cachedApp, {
      provider,
      isTokenAutoRefreshEnabled: true,
    });
  }

  if (!cachedAi) {
    cachedAi = getAI(cachedApp, { backend: new GoogleAIBackend() });
  }

  return cachedAi;
}