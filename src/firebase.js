import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { initializeAuth, getReactNativePersistence } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';

const firebaseConfig = {
  apiKey: "AIzaSyCQsSZ_SZQ6_bYfx21BVJT-0EyehZbks7I",
  authDomain: "hani-ai-private-960fd.firebaseapp.com",
  projectId: "hani-ai-private-960fd",
  storageBucket: "hani-ai-private-960fd.firebasestorage.app",
  messagingSenderId: "273147479300",
  appId: "1:273147479300:web:69232750c659ae7846bc51"
};

const app = initializeApp(firebaseConfig);

export const auth = initializeAuth(app, {
  persistence: getReactNativePersistence(AsyncStorage)
});

export const db = getFirestore(app);
export const functions = getFunctions(app, 'europe-west1');
