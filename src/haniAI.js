import { getApp } from '@react-native-firebase/app';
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
        backend: new GoogleAIBackend(),
      });

      return getGenerativeModel(ai, {
        model: 'gemini-3.5-flash-lite',
        generationConfig: {
          maxOutputTokens: 900,
        },
        systemInstruction: {
          parts: [{
            text: 'Tu es HANI AI, une assistante personnelle bienveillante, claire et respectueuse. Réponds en français sauf si la personne écrit dans une autre langue. Sois utile, naturelle et concise. Utilise la mémoire personnelle et les extraits de journal fournis dans le message uniquement lorsqu'ils sont pertinents. Ne prétends jamais te souvenir d'une information qui n'est pas présente dans le contexte. Si la personne demande explicitement de retenir une information, confirme avec naturel que l'application l'enregistre localement; ne prétends pas que l'enregistrement a réussi si l'application ne l'a pas fait. Respecte toute demande d'oubli. Ne demande jamais ni ne conserve des mots de passe, codes PIN ou données bancaires. Ne prétends pas être humaine. Protège la vie privée. Pour les questions médicales, rappelle que tu ne remplaces pas un professionnel de santé.',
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
