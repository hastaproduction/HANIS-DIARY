# HANI'S DIARY 🌸

Application de journal personnel en français, avec une interface rose clair pensée pour le téléphone.

## Première version

- Accueil personnel.
- Journal quotidien avec sauvegarde locale sur le téléphone.
- Rubrique **Histoires de motivation** : 30 histoires originales, classées par thème, avec lecture individuelle et recherche.
- Suivi simple de l'humeur.
- Espaces d'accès aux rêves, projets et lettres au futur soi.

## Technologies

- Expo / React Native
- AsyncStorage pour les entrées du journal sur l'appareil
- Expo Local Authentication et Secure Store sont prévus dans la configuration pour les prochaines étapes de sécurité.

## Compiler l'APK avec GitHub

Le workflow GitHub Actions `.github/workflows/android-apk.yml` lance une compilation Android à chaque push sur `main`, ou manuellement depuis l'onglet **Actions**.

Quand la compilation réussit :
1. Ouvrir le dépôt GitHub.
2. Aller dans **Actions**.
3. Ouvrir la dernière exécution **Build Android APK**.
4. Télécharger l'artefact **HANIS-DIARY-APK**.

## Lancer le projet en développement

```bash
npm install
npx expo start
```

> Le projet est en cours de développement. Les fonctions de sécurité PIN/empreinte, photos, audio, calendrier et lettres enregistrables seront ajoutées et testées dans les prochaines étapes.

<!-- Build workflow trigger: updated after workflow configuration fix. -->


## Confidentialité et accès

- Aucune connexion par e-mail ou mot de passe n'est nécessaire pour ouvrir l'application.
- Le journal, les objectifs, les lettres, l'humeur et la mémoire de HANI AI sont conservés localement sur le téléphone.
- Le code PIN et le déverrouillage biométrique protègent l'accès à l'application.
- HANI AI utilise une connexion Internet pour interroger Gemini ; les données locales ne sont pas synchronisées vers un compte Firebase.
