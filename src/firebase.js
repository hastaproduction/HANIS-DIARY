import { initializeApp as initializeWebApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getApp as getNativeApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';

const firebaseConfig = {
  apiKey: "AIzaSyCQsSZ_SZQ6_bYfx21BVJT-0EyehZbks7I",
  authDomain: "hani-ai-private-960fd.firebaseapp.com",
  projectId: "hani-ai-private-960fd",
  storageBucket: "hani-ai-private-960fd.firebasestorage.app",
  messagingSenderId: "273147479300",
  appId: "1:273147479300:web:69232750c659ae7846bc51"
};

// The web SDK remains available for Firestore data already used by the app.
const webApp = initializeWebApp(firebaseConfig);

// Native Firebase uses google-services.json and shares the Android app's
// Firebase project configuration with AI Logic and native Authentication.
const nativeApp = getNativeApp();

export const auth = getAuth(nativeApp);
export const db = getFirestore(webApp);
