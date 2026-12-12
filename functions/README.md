# HANI AI — déploiement sécurisé

L’interface de discussion est intégrée à l’application. Le serveur Firebase Functions doit être déployé pour que les réponses Gemini fonctionnent.

## Prérequis
- Le projet Firebase `hani-ai-private-960fd`
- Firebase Authentication activé
- Un compte Google AI Studio avec une clé Gemini
- Le projet Firebase doit être sur le forfait Blaze pour déployer Cloud Functions et utiliser les services requis. Vérifie les coûts et limites dans Firebase avant activation.

## Déploiement (ordinateur ou terminal compatible)
À la racine du dépôt :

```bash
npm install
cd functions
npm install
cd ..
npx firebase-tools login
npx firebase-tools use hani-ai-private-960fd
npx firebase-tools functions:secrets:set GEMINI_API_KEY
npx firebase-tools deploy --only functions:chatWithHani
```

Quand la commande demande la valeur du secret, colle la clé Gemini dans le terminal. Ne la mets jamais dans `App.js`, `src/firebase.js`, GitHub, ni dans un fichier de l’application.

La fonction vérifie le compte Firebase et n’accepte que l’UID propriétaire configuré dans le code. Elle limite aussi la taille et le nombre de messages transmis.

## Vérification
Après le déploiement, reconstruis l’APK Android depuis GitHub Actions et installe le nouvel APK. Connecte-toi avec le compte propriétaire, déverrouille le PIN, puis ouvre « HANI AI ».
