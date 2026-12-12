import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import {
  ReactNativeFirebaseAppCheckProvider,
  initializeAppCheck,
} from '@react-native-firebase/app-check';
import {
  GoogleAIBackend,
  getAI,
  getGenerativeModel,
} from '@react-native-firebase/ai';

let modelPromise;

export function getHaniModel() {
  if (!modelPromise) {
    modelPromise = (async () => {
      const app = getApp();
      const auth = getAuth(app);

      const provider = new ReactNativeFirebaseAppCheckProvider();
      provider.configure({
        android: {
          // Debug builds use a registered Firebase App Check debug token.
          // Release builds use Play Integrity and must be distributed through
          // Google Play to obtain production attestation tokens.
          provider: (__DEV__ || process.env.EXPO_PUBLIC_APP_CHECK_DEBUG === 'true') ? 'debug' : 'playIntegrity',
          debugToken: process.env.EXPO_PUBLIC_APP_CHECK_DEBUG_TOKEN || undefined,
        },
      });

      const appCheck = await initializeAppCheck(app, {
        provider,
        isTokenAutoRefreshEnabled: true,
      });

      const ai = getAI(app, {
        appCheck,
        auth,
        backend: new GoogleAIBackend(),
      });

      return getGenerativeModel(ai, {
        model: 'gemini-3.5-flash-lite',
        generationConfig: {
          maxOutputTokens: 900,
        },
        systemInstruction: {
          parts: [{
            text: 'Tu es HANI AI, une assistante personnelle bienveillante, claire et respectueuse. Réponds en français sauf si la personne écrit dans une autre langue. Sois utile, naturelle et concise. Ne prétends pas être humaine. Protège la vie privée. Pour les questions médicales, rappelle que tu ne remplaces pas un professionnel de santé.',
          }],
        },
      });
    })().catch((error) => {
      modelPromise = null;
      throw error;
    });
  }

  return modelPromise;
}
