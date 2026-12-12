import React, { useEffect, useState } from 'react';
import { SafeAreaView, View, Text, TextInput, Pressable, ScrollView, StyleSheet, StatusBar, Modal, Alert, KeyboardAvoidingView, Platform, Switch } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import { auth } from './src/firebase';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from '@react-native-firebase/auth';
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from '@react-native-firebase/firestore';
import { getHaniModel } from './src/haniAI';
import { stories } from './src/stories';

const PINK = '#F7DCE7';
const DEEP = '#7D4059';
const PALE = '#FFF7FA';

export default function App() {
  const [tab, setTab] = useState('Accueil');
  const [entries, setEntries] = useState([]);
  const [draft, setDraft] = useState('');
  const [title, setTitle] = useState('');
  const [selectedStory, setSelectedStory] = useState(null);
  const [search, setSearch] = useState('');
  const [mood, setMood] = useState('');
  const [moodHistory, setMoodHistory] = useState([]);
  const [authMode, setAuthMode] = useState('loading');
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [savedPin, setSavedPin] = useState('');
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [goals, setGoals] = useState([]);
  const [goalDraft, setGoalDraft] = useState('');
  const [letterTitle, setLetterTitle] = useState('');
  const [letterDraft, setLetterDraft] = useState('');
  const [letters, setLetters] = useState([]);
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [chatMessages, setChatMessages] = useState([{ id: 'welcome', role: 'assistant', text: 'Bonjour 💗 Je suis HANI AI. Tu peux me parler de tes idées, de tes journées ou me poser tes questions.' }]);
  const [chatDraft, setChatDraft] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState('');
  const [haniMemory, setHaniMemory] = useState('');
  const [memoryDraft, setMemoryDraft] = useState('');
  const [memoryModalVisible, setMemoryModalVisible] = useState(false);
  const [chatHistoryReady, setChatHistoryReady] = useState(false);
  const [useDiaryContext, setUseDiaryContext] = useState(false);
  const [cloudSyncReady, setCloudSyncReady] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState('Connexion au cloud…');
  const OWNER_UID = 'CvDT82yyJ9Rzu4bvrwd1T2Cy5FG2';

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user && user.uid === OWNER_UID) {
        setFirebaseUser(user);
      } else {
        setFirebaseUser(null);
        if (user) {
          try { await signOut(auth); } catch (error) {}
          setLoginError("Ce compte n'est pas autorisé à utiliser HANI'S DIARY.");
        }
      }
      setFirebaseReady(true);
    });
    return unsubscribe;
  }, []);

  const saveCloudHaniData = async (data) => {
    if (!firebaseUser) return;
    try {
      const reference = doc(getFirestore(), 'users', firebaseUser.uid, 'hani_ai', 'memory');
      await setDoc(reference, { ...data, updatedAt: serverTimestamp() }, { merge: true });
      setCloudSyncStatus('Mémoire synchronisée');
    } catch (error) {
      setCloudSyncStatus('Synchronisation en attente');
    }
  };

  useEffect(() => {
    if (!firebaseUser || !chatHistoryReady) return;
    let active = true;
    const syncFromCloud = async () => {
      setCloudSyncReady(false);
      setCloudSyncStatus('Synchronisation…');
      try {
        const reference = doc(getFirestore(), 'users', firebaseUser.uid, 'hani_ai', 'memory');
        const snapshot = await getDoc(reference);
        if (!active) return;
        if (snapshot.exists()) {
          const cloud = snapshot.data() || {};
          const localChat = chatMessages.filter(item => item.id !== 'welcome').slice(-60);
          const remoteChat = Array.isArray(cloud.chatHistory) ? cloud.chatHistory.slice(-60) : localChat;
          const remoteMemory = typeof cloud.personalMemory === 'string' ? cloud.personalMemory : haniMemory;
          const remoteDiary = typeof cloud.useDiaryContext === 'boolean' ? cloud.useDiaryContext : useDiaryContext;
          if (!Array.isArray(cloud.chatHistory) || typeof cloud.personalMemory !== 'string' || typeof cloud.useDiaryContext !== 'boolean') {
            await setDoc(reference, {
              chatHistory: remoteChat,
              personalMemory: remoteMemory,
              useDiaryContext: remoteDiary,
              updatedAt: serverTimestamp()
            }, { merge: true });
          }
          setChatMessages([{ id: 'welcome', role: 'assistant', text: 'Bonjour 💗 Je suis HANI AI. Je garde le fil de nos échanges pour mieux t’accompagner.' }, ...remoteChat]);
          setHaniMemory(remoteMemory);
          setMemoryDraft(remoteMemory);
          setUseDiaryContext(remoteDiary);
          await Promise.all([
            AsyncStorage.setItem('hani_ai_chat_history', JSON.stringify(remoteChat)),
            AsyncStorage.setItem('hani_ai_personal_memory', remoteMemory),
            AsyncStorage.setItem('hani_ai_use_diary_context', remoteDiary ? 'true' : 'false')
          ]);
        } else {
          const localChat = chatMessages.filter(item => item.id !== 'welcome').slice(-60);
          await setDoc(reference, {
            chatHistory: localChat,
            personalMemory: haniMemory,
            useDiaryContext,
            updatedAt: serverTimestamp()
          });
        }
        if (active) {
          setCloudSyncStatus('Mémoire synchronisée');
          setCloudSyncReady(true);
        }
      } catch (error) {
        if (active) {
          setCloudSyncStatus('Cloud indisponible · données locales conservées');
          setCloudSyncReady(true);
        }
      }
    };
    syncFromCloud();
    return () => { active = false; };
  }, [firebaseUser, chatHistoryReady]);

  const handleLogin = async () => {
    if (!loginEmail.trim() || !loginPassword) {
      setLoginError('Entre ton adresse e-mail et ton mot de passe.');
      return;
    }
    setLoginBusy(true);
    setLoginError('');
    try {
      const credential = await signInWithEmailAndPassword(auth, loginEmail.trim(), loginPassword);
      if (credential.user.uid !== OWNER_UID) {
        await signOut(auth);
        setLoginError("Ce compte n'est pas autorisé à utiliser HANI'S DIARY.");
      }
    } catch (error) {
      const messages = {
        'auth/invalid-credential': 'Adresse e-mail ou mot de passe incorrect.',
        'auth/invalid-email': 'Adresse e-mail invalide.',
        'auth/user-disabled': 'Ce compte a été désactivé.',
        'auth/too-many-requests': 'Trop de tentatives. Réessaie plus tard.',
        'auth/network-request-failed': 'Connexion Internet indisponible.'
      };
      setLoginError(`${messages[error.code] || 'Connexion impossible.'} (Code technique : ${error.code || 'inconnu'})`);
    } finally {
      setLoginBusy(false);
    }
  };

  useEffect(() => {
    const restoreHaniMemory = async () => {
      try {
        const [savedChat, savedMemory, savedDiaryContext] = await Promise.all([
          AsyncStorage.getItem('hani_ai_chat_history'),
          AsyncStorage.getItem('hani_ai_personal_memory'),
          AsyncStorage.getItem('hani_ai_use_diary_context')
        ]);
        if (savedChat) {
          const parsed = JSON.parse(savedChat);
          if (Array.isArray(parsed)) setChatMessages([{ id: 'welcome', role: 'assistant', text: 'Bonjour 💗 Je suis HANI AI. Je garde le fil de nos échanges pour mieux t’accompagner.' }, ...parsed.slice(-60)]);
        }
        if (savedMemory) setHaniMemory(savedMemory);
        setUseDiaryContext(savedDiaryContext === 'true');
      } catch (error) {
        setChatError('La mémoire locale n’a pas pu être restaurée.');
      } finally {
        setChatHistoryReady(true);
      }
    };
    restoreHaniMemory();
  }, []);

  const saveHaniMemory = async () => {
    try {
      const cleanMemory = memoryDraft.trim().slice(0, 5000);
      await AsyncStorage.setItem('hani_ai_personal_memory', cleanMemory);
      setHaniMemory(cleanMemory);
      await saveCloudHaniData({ personalMemory: cleanMemory });
      setMemoryModalVisible(false);
      Alert.alert('Mémoire mise à jour', 'HANI AI utilisera ces informations dans ses prochaines réponses. 💗');
    } catch (error) {
      Alert.alert('Erreur', 'Impossible d’enregistrer la mémoire sur ce téléphone.');
    }
  };

  const clearHaniMemory = async () => {
    Alert.alert('Effacer la mémoire ?', 'Les informations personnelles retenues par HANI AI seront supprimées de ce téléphone.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Effacer', style: 'destructive', onPress: async () => {
        await AsyncStorage.removeItem('hani_ai_personal_memory');
        setHaniMemory('');
        setMemoryDraft('');
        await saveCloudHaniData({ personalMemory: '' });
      }}
    ]);
  };

  const clearHaniChat = async () => {
    Alert.alert('Effacer la conversation ?', 'L’historique des échanges avec HANI AI sera supprimé de ce téléphone.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Effacer', style: 'destructive', onPress: async () => {
        await AsyncStorage.removeItem('hani_ai_chat_history');
        setChatMessages([{ id: 'welcome', role: 'assistant', text: 'Bonjour 💗 Je suis HANI AI. Tu peux me parler de tes idées, de tes journées ou me poser tes questions.' }]);
        await saveCloudHaniData({ chatHistory: [] });
      }}
    ]);
  };

  const sendHaniMessage = async () => {
    const message = chatDraft.trim();
    if (!message || chatBusy || !chatHistoryReady || !cloudSyncReady) return;
    const userMessage = { id: String(Date.now()), role: 'user', text: message };
    const updated = [...chatMessages, userMessage];
    setChatMessages(updated);
    try { await AsyncStorage.setItem('hani_ai_chat_history', JSON.stringify(updated.filter(item => item.id !== 'welcome').slice(-60))); } catch (error) {}
    await saveCloudHaniData({ chatHistory: updated.filter(item => item.id !== 'welcome').slice(-60) });
    setChatDraft('');
    setChatError('');
    setChatBusy(true);
    try {
      const conversation = updated.filter(item => item.id !== 'welcome').slice(-20);
      const model = await getHaniModel();
      const history = conversation.slice(0, -1).map(item => ({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: item.text }],
      }));
      const chat = model.startChat({ history });
      const memoryContext = haniMemory.trim()
        ? 'INFORMATIONS PERSONNELLES QUE L’UTILISATRICE A CHOISI DE TE FAIRE RETENIR (à utiliser avec discernement, sans les répéter inutilement) :\n' + haniMemory.trim() + '\n\n'
        : '';
      const diaryContext = useDiaryContext
        ? 'EXTRAITS DU JOURNAL QUE L’UTILISATRICE A AUTORISÉ À UTILISER POUR CET ÉCHANGE :\n' + entries.slice(0, 5).map(item => (item.date || '') + ' — ' + (item.title || 'Souvenir') + ' : ' + (item.text || '').slice(0, 700)).join('\n') + '\n\n'
        : '';
      const result = await chat.sendMessage(memoryContext + diaryContext + message);
      const reply = result.response.text();
      if (!reply || typeof reply !== 'string') throw new Error('Réponse invalide de Gemini.');
      const nextMessages = [...updated, { id: String(Date.now()) + '-ai', role: 'assistant', text: reply }].slice(-61);
      const savedHistory = nextMessages.filter(item => item.id !== 'welcome').slice(-60);
      setChatMessages(nextMessages);
      AsyncStorage.setItem('hani_ai_chat_history', JSON.stringify(savedHistory)).catch(() => {});
      await saveCloudHaniData({ chatHistory: savedHistory });
    } catch (error) {
      const code = error && error.code ? error.code : '';
      if (code.includes('unauthenticated') || code.includes('permission-denied')) {
        setChatError('Accès refusé. Reconnecte-toi avec le compte propriétaire.');
      } else if (code.includes('app-check') || code.includes('appcheck') || code.includes('attestation')) {
        setChatError('La vérification de sécurité Firebase App Check doit être configurée pour cette version de test.');
      } else {
        setChatError('HANI AI ne peut pas répondre pour le moment. Vérifie la connexion Internet et la configuration Firebase AI Logic.');
      }
    } finally {
      setChatBusy(false);
    }
  };
  useEffect(() => {
    const prepareSecurity = async () => {
      try {
        const storedPin = await SecureStore.getItemAsync('hanis_diary_pin');
        setSavedPin(storedPin || '');
        setAuthMode(storedPin ? 'unlock' : 'setup');
        const hardware = await LocalAuthentication.hasHardwareAsync();
        const enrolled = await LocalAuthentication.isEnrolledAsync();
        setBiometricAvailable(hardware && enrolled);
      } catch (error) {
        setAuthMode('setup');
      }
    };
    prepareSecurity();
  }, []);

  const submitPin = async () => {
    if (!/^\d{4}$/.test(pinInput)) {
      Alert.alert('Code invalide', 'Entre exactement 4 chiffres.');
      return;
    }
    if (authMode === 'setup') {
      if (pinInput !== pinConfirm) {
        Alert.alert('Codes différents', 'Les deux codes ne correspondent pas.');
        setPinConfirm('');
        return;
      }
      try {
        await SecureStore.setItemAsync('hanis_diary_pin', pinInput);
        setSavedPin(pinInput);
        setAuthMode('unlocked');
        setPinInput('');
        setPinConfirm('');
      } catch (error) {
        Alert.alert('Erreur', 'Impossible d’enregistrer le code sur ce téléphone.');
      }
      return;
    }
    if (pinInput === savedPin) {
      setAuthMode('unlocked');
      setPinInput('');
    } else {
      setPinInput('');
      Alert.alert('Code incorrect', 'Réessaie avec ton code PIN.');
    }
  };

  const unlockWithBiometrics = async () => {
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Déverrouiller HANI\'S DIARY',
        cancelLabel: 'Utiliser mon code PIN',
        disableDeviceFallback: true
      });
      if (result.success) setAuthMode('unlocked');
    } catch (error) {
      Alert.alert('Indisponible', 'Le déverrouillage biométrique n’est pas disponible.');
    }
  };

  useEffect(() => {
    const loadPersonalData = async () => {
      try {
        const [entryData, goalData, letterData] = await Promise.all([
          AsyncStorage.getItem('hanis_diary_entries'),
          AsyncStorage.getItem('hanis_diary_goals'),
          AsyncStorage.getItem('hanis_diary_letters')
        ]);
        if (entryData) setEntries(JSON.parse(entryData));
        if (goalData) setGoals(JSON.parse(goalData));
        if (letterData) setLetters(JSON.parse(letterData));
        const moodData = await AsyncStorage.getItem('hanis_diary_moods');
        if (moodData) {
          const savedMoods = JSON.parse(moodData);
          setMoodHistory(savedMoods);
          const today = new Date().toLocaleDateString('fr-FR');
          const todayMood = savedMoods.find(item => item.date === today);
          if (todayMood) setMood(todayMood.mood);
        }
      } catch (error) {
        Alert.alert('Données', 'Certaines données enregistrées n’ont pas pu être chargées.');
      }
    };
    loadPersonalData();
  }, []);

  const saveEntry = async () => {
    if (!draft.trim()) {
      Alert.alert('Petit rappel', 'Écris quelques mots avant d’enregistrer.');
      return;
    }
    const next = [{ id: String(Date.now()), title: title.trim() || 'Mon journal', text: draft.trim(), date: new Date().toLocaleDateString('fr-FR') }, ...entries];
    setEntries(next);
    await AsyncStorage.setItem('hanis_diary_entries', JSON.stringify(next));
    setDraft('');
    setTitle('');
    Alert.alert('Enregistré', 'Ton souvenir est conservé sur ce téléphone.');
  };

  const addGoal = async () => {
    if (!goalDraft.trim()) {
      Alert.alert('Objectif vide', 'Écris un objectif avant de l’ajouter.');
      return;
    }
    const next = [{ id: String(Date.now()), text: goalDraft.trim(), done: false, date: new Date().toLocaleDateString('fr-FR') }, ...goals];
    setGoals(next);
    await AsyncStorage.setItem('hanis_diary_goals', JSON.stringify(next));
    setGoalDraft('');
  };

  const toggleGoal = async (id) => {
    const next = goals.map(goal => goal.id === id ? { ...goal, done: !goal.done } : goal);
    setGoals(next);
    await AsyncStorage.setItem('hanis_diary_goals', JSON.stringify(next));
  };

  const deleteGoal = async (id) => {
    const next = goals.filter(goal => goal.id !== id);
    setGoals(next);
    await AsyncStorage.setItem('hanis_diary_goals', JSON.stringify(next));
  };

  const saveLetter = async () => {
    if (!letterDraft.trim()) {
      Alert.alert('Lettre vide', 'Écris quelques mots avant d’enregistrer.');
      return;
    }
    const next = [{ id: String(Date.now()), title: letterTitle.trim() || 'À mon futur moi', text: letterDraft.trim(), date: new Date().toLocaleDateString('fr-FR') }, ...letters];
    setLetters(next);
    await AsyncStorage.setItem('hanis_diary_letters', JSON.stringify(next));
    setLetterTitle('');
    setLetterDraft('');
    Alert.alert('Lettre conservée', 'Ta lettre est enregistrée sur ce téléphone.');
  };

  const filteredStories = stories.filter(item => (item.title + ' ' + item.category + ' ' + item.text).toLowerCase().includes(search.toLowerCase()));

  const Header = ({ subtitle }) => (
    <View style={styles.header}>
      <Text style={styles.brand}>HANI'S DIARY</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
      <Text style={styles.flower}>✿</Text>
    </View>
  );

  const renderHome = () => (
    <ScrollView contentContainerStyle={styles.content}>
      <Header subtitle="Ton jardin secret, tes souvenirs, tes rêves." />
      <View style={styles.welcome}>
        <Text style={styles.eyebrow}>BIENVENUE DANS TON ESPACE</Text>
        <Text style={styles.welcomeTitle}>Chaque jour mérite{ '\n' }une belle page.</Text>
        <Text style={styles.body}>Prends un instant pour toi. Écris, garde tes souvenirs et rappelle-toi tout le chemin que tu as parcouru.</Text>
        <Pressable style={styles.primaryButton} onPress={() => setTab('Journal')}><Text style={styles.primaryText}>Écrire dans mon journal  →</Text></Pressable>
      </View>
      <View style={styles.statRow}>
        <View style={styles.stat}><Text style={styles.statNumber}>{entries.length}</Text><Text style={styles.statLabel}>Souvenirs</Text></View>
        <View style={styles.stat}><Text style={styles.statNumber}>30</Text><Text style={styles.statLabel}>Histoires inspirantes</Text></View>
      </View>
      <Pressable style={styles.featureCard} onPress={() => setTab('Motivation')}>
        <Text style={styles.featureIcon}>🌷</Text><View style={{flex:1}}><Text style={styles.cardTitle}>Une dose de motivation</Text><Text style={styles.body}>Découvre 30 histoires pour nourrir ton courage et ton espoir.</Text></View><Text style={styles.arrow}>›</Text>
      </Pressable>
      <Pressable style={[styles.featureCard, {marginTop:12}]} onPress={() => setTab('HANI AI')}><Text style={styles.featureIcon}>🤖</Text><View style={{flex:1}}><Text style={styles.cardTitle}>Discuter avec HANI AI</Text><Text style={styles.body}>Ton assistante personnelle est à portée de main.</Text></View><Text style={styles.arrow}>›</Text></Pressable>
      <Text style={styles.sectionTitle}>Ton espace personnel</Text>
      <View style={styles.quickGrid}>
        {['Journal','Humeur','Mes rêves','Lettres'].map((name, i) => <Pressable key={name} style={styles.quick} onPress={() => setTab(name)}><Text style={styles.quickIcon}>{['📖','🌈','✨','💌'][i]}</Text><Text style={styles.quickText}>{name}</Text></Pressable>)}
      </View>
    </ScrollView>
  );

  const renderJournal = () => (
    <ScrollView contentContainerStyle={styles.content}>
      <Header subtitle="Les mots que tu gardes pour toi." />
      <Text style={styles.sectionTitle}>Nouvelle page</Text>
      <TextInput value={title} onChangeText={setTitle} placeholder="Donne un titre à ta journée..." placeholderTextColor="#A98796" style={styles.input} />
      <TextInput value={draft} onChangeText={setDraft} placeholder="Raconte ta journée, tes pensées, tes petites victoires..." placeholderTextColor="#A98796" multiline textAlignVertical="top" style={[styles.input, styles.textArea]} />
      <Pressable style={styles.primaryButton} onPress={saveEntry}><Text style={styles.primaryText}>Enregistrer mon souvenir</Text></Pressable>
      <Text style={styles.sectionTitle}>Mes pages précédentes</Text>
      {entries.length === 0 ? <Text style={styles.empty}>Tes écrits apparaîtront ici. Ta première page t'attend.</Text> : entries.map(item => <View key={item.id} style={styles.entryCard}><Text style={styles.entryDate}>{item.date}</Text><Text style={styles.cardTitle}>{item.title}</Text><Text style={styles.body}>{item.text}</Text></View>)}
    </ScrollView>
  );

  const renderMotivation = () => (
    <ScrollView contentContainerStyle={styles.content}>
      <Header subtitle="Trente petites histoires pour te rappeler ta force." />
      <View style={styles.motivationBanner}><Text style={styles.bannerEmoji}>🌸</Text><Text style={styles.bannerTitle}>Un pas après l'autre.</Text><Text style={styles.body}>Choisis une histoire, prends le temps de la lire et garde la pensée qui te parle.</Text></View>
      <TextInput value={search} onChangeText={setSearch} placeholder="Rechercher une histoire ou un thème..." placeholderTextColor="#A98796" style={styles.input} />
      <Text style={styles.count}>{filteredStories.length} histoire(s) à découvrir</Text>
      {filteredStories.map((item, index) => <Pressable key={item.id} style={styles.storyCard} onPress={() => setSelectedStory(item)}>
        <View style={styles.storyNumber}><Text style={styles.storyNumberText}>{String(item.id).padStart(2,'0')}</Text></View>
        <View style={{flex:1}}><Text style={styles.category}>{item.category.toUpperCase()}</Text><Text style={styles.cardTitle}>{item.title}</Text><Text style={styles.body} numberOfLines={2}>{item.text}</Text></View><Text style={styles.arrow}>›</Text>
      </Pressable>)}
    </ScrollView>
  );

  const saveMood = async (item) => {
    const today = new Date().toLocaleDateString('fr-FR');
    const record = { id: today, mood: item.t, emoji: item.e, date: today };
    const next = [record, ...moodHistory.filter(entry => entry.date !== today)];
    setMood(item.t);
    setMoodHistory(next);
    try {
      await AsyncStorage.setItem('hanis_diary_moods', JSON.stringify(next));
      Alert.alert('Humeur enregistrée', 'Ton humeur du jour a été conservée. 💗');
    } catch (error) {
      Alert.alert('Erreur', 'Impossible d’enregistrer ton humeur.');
    }
  };

  const renderMood = () => (
    <ScrollView contentContainerStyle={styles.content}>
      <Header subtitle="Accueille tes émotions avec douceur." />
      <View style={styles.welcome}>
        <Text style={styles.welcomeTitle}>Ton humeur compte.</Text>
        <Text style={styles.body}>Choisis ce qui décrit le mieux ton ressenti aujourd’hui. Tu peux modifier ton choix à tout moment.</Text>
      </View>
      <Text style={styles.sectionTitle}>Comment te sens-tu aujourd'hui ?</Text>
      <View style={styles.moodGrid}>{[{e:'😊',t:'Heureuse'},{e:'🥰',t:'Reconnaissante'},{e:'😌',t:'Paisible'},{e:'😔',t:'Triste'},{e:'😣',t:'Stressée'},{e:'😴',t:'Fatiguée'}].map(x => <Pressable key={x.t} onPress={() => saveMood(x)} style={[styles.moodOption, mood===x.t && styles.moodSelected]}><Text style={styles.moodEmoji}>{x.e}</Text><Text style={styles.quickText}>{x.t}</Text></Pressable>)}</View>
      <Text style={styles.body}>Toutes les émotions ont leur place ici. Tu peux les reconnaître sans te juger.</Text>
      <Text style={styles.sectionTitle}>Mon humeur aujourd’hui</Text>
      <View style={styles.moodToday}><Text style={styles.moodTodayEmoji}>{mood ? ({Heureuse:'😊',Reconnaissante:'🥰',Paisible:'😌',Triste:'😔',Stressée:'😣',Fatiguée:'😴'}[mood]) : '🌷'}</Text><Text style={styles.moodTodayText}>{mood || 'Pas encore renseignée'}</Text></View>
      <Text style={styles.sectionTitle}>Mon historique émotionnel</Text>
      {moodHistory.length === 0 ? <Text style={styles.empty}>Tes humeurs enregistrées apparaîtront ici, jour après jour.</Text> : moodHistory.map(item => <View key={item.id} style={styles.moodHistoryCard}><Text style={styles.moodHistoryEmoji}>{item.emoji}</Text><View style={{flex:1}}><Text style={styles.cardTitle}>{item.mood}</Text><Text style={styles.entryDate}>{item.date}</Text></View></View>)}
    </ScrollView>
  );

  const renderDreams = () => (
    <ScrollView contentContainerStyle={styles.content}>
      <Header subtitle="Tes rêves méritent une place dans ta vie." />
      <View style={styles.welcome}>
        <Text style={styles.welcomeTitle}>Un rêve devient un projet quand tu fais le premier pas.</Text>
        <Text style={styles.body}>Note ce que tu souhaites accomplir, puis avance à ton rythme. Chaque objectif peut être coché lorsqu’il est réalisé.</Text>
      </View>
      <Text style={styles.sectionTitle}>Ajouter un objectif</Text>
      <TextInput value={goalDraft} onChangeText={setGoalDraft} placeholder="Ex. Lire un livre, apprendre une compétence..." placeholderTextColor="#A98796" style={styles.input} />
      <Pressable style={styles.primaryButton} onPress={addGoal}><Text style={styles.primaryText}>Ajouter à mes rêves +</Text></Pressable>
      <View style={styles.goalSummary}><Text style={styles.goalSummaryText}>{goals.filter(g => g.done).length} réalisé(s) sur {goals.length} objectif(s)</Text></View>
      <Text style={styles.sectionTitle}>Mes objectifs</Text>
      {goals.length === 0 ? <Text style={styles.empty}>Tes objectifs apparaîtront ici. Commence par en ajouter un, même tout petit. 🌱</Text> : goals.map(goal => (
        <View key={goal.id} style={styles.goalCard}>
          <Pressable style={styles.goalMain} onPress={() => toggleGoal(goal.id)}>
            <Text style={styles.goalCheck}>{goal.done ? '☑' : '○'}</Text>
            <View style={{flex:1}}><Text style={[styles.goalText, goal.done && styles.goalDone]}>{goal.text}</Text><Text style={styles.entryDate}>Ajouté le {goal.date}</Text></View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Supprimer cet objectif" onPress={() => deleteGoal(goal.id)} style={styles.deleteButton}><Text style={styles.deleteText}>Supprimer</Text></Pressable>
        </View>
      ))}
    </ScrollView>
  );

  const renderLetters = () => (
    <ScrollView contentContainerStyle={styles.content}>
      <Header subtitle="Quelques mots pour la personne que tu deviendras." />
      <View style={styles.welcome}>
        <Text style={styles.welcomeTitle}>Une lettre à mon futur moi 💌</Text>
        <Text style={styles.body}>Écris tes espoirs, tes promesses et ce que tu souhaites ne jamais oublier. Tes lettres resteront privées sur ce téléphone.</Text>
      </View>
      <Text style={styles.sectionTitle}>Écrire une nouvelle lettre</Text>
      <TextInput value={letterTitle} onChangeText={setLetterTitle} placeholder="Titre de ma lettre (facultatif)" placeholderTextColor="#A98796" style={styles.input} />
      <TextInput value={letterDraft} onChangeText={setLetterDraft} placeholder="Cher moi du futur...\n\nAujourd'hui, je veux te dire..." placeholderTextColor="#A98796" multiline textAlignVertical="top" style={[styles.input, styles.textArea]} />
      <Pressable style={styles.primaryButton} onPress={saveLetter}><Text style={styles.primaryText}>Conserver ma lettre</Text></Pressable>
      <Text style={styles.sectionTitle}>Mes lettres conservées</Text>
      {letters.length === 0 ? <Text style={styles.empty}>Tu n’as pas encore écrit de lettre. La première t’attend. 🌷</Text> : letters.map(letter => (
        <View key={letter.id} style={styles.entryCard}>
          <Text style={styles.entryDate}>{letter.date}</Text>
          <Text style={styles.cardTitle}>{letter.title}</Text>
          <Text style={styles.body}>{letter.text}</Text>
        </View>
      ))}
    </ScrollView>
  );

  const renderHaniAI = () => (
    <KeyboardAvoidingView
      style={styles.chatScreen}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={0}
    >
      <View style={{ flex: 1 }}>
      <View style={styles.chatHeader}>
        <View style={{flex:1}}>
          <Text style={styles.chatTitle}>HANI AI ✿</Text>
          <Text style={styles.chatSubtitle}>{!chatHistoryReady ? 'Restauration de ta mémoire…' : cloudSyncStatus}</Text>
        </View>
        <Pressable style={styles.memoryButton} onPress={() => { setMemoryDraft(haniMemory); setMemoryModalVisible(true); }}>
          <Text style={styles.memoryButtonText}>🧠 Mémoire</Text>
        </Pressable>
      </View>
      <ScrollView style={styles.chatList} contentContainerStyle={styles.chatContent} keyboardShouldPersistTaps="handled">
        {chatMessages.map(item => (
          <View key={item.id} style={[styles.chatBubble, item.role === 'user' ? styles.userBubble : styles.assistantBubble]}>
            <Text style={[styles.chatBubbleText, item.role === 'user' && styles.userBubbleText]}>{item.text}</Text>
          </View>
        ))}
        {chatBusy && <View style={[styles.chatBubble, styles.assistantBubble]}><Text style={styles.chatBubbleText}>HANI AI réfléchit…</Text></View>}
      </ScrollView>
      {!!chatError && <Text style={styles.chatError}>{chatError}</Text>}
      <View style={styles.chatComposer}>
        <TextInput value={chatDraft} onChangeText={setChatDraft} placeholder="Écris ton message à HANI AI…" placeholderTextColor="#A98796" multiline style={styles.chatInput} accessibilityLabel="Message à HANI AI" />
        <Pressable onPress={sendHaniMessage} disabled={chatBusy || !chatDraft.trim() || !chatHistoryReady || !cloudSyncReady} style={[styles.chatSend, (chatBusy || !chatDraft.trim()) && styles.disabledButton]}><Text style={styles.chatSendText}>➤</Text></Pressable>
      </View>
      </View>
      <Modal visible={memoryModalVisible} animationType="slide" transparent onRequestClose={() => setMemoryModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.memorySheet}>
            <Pressable style={styles.close} onPress={() => setMemoryModalVisible(false)}><Text style={styles.closeText}>Fermer ✕</Text></Pressable>
            <Text style={styles.storyTitle}>La mémoire de HANI AI 🧠</Text>
            <Text style={styles.body}>Écris ici les informations que tu souhaites que HANI AI retienne : tes préférences, tes projets, tes habitudes ou les détails importants. Tu peux les modifier ou les effacer quand tu veux.</Text>
            <TextInput value={memoryDraft} onChangeText={setMemoryDraft} multiline textAlignVertical="top" maxLength={5000} placeholder="Ex. J'aime les réponses courtes et douces..." placeholderTextColor="#A98796" style={[styles.input, styles.memoryInput]} />
            <Text style={styles.memoryCounter}>{memoryDraft.length}/5000 caractères · Synchronisé avec ton compte privé</Text>
            <View style={styles.memoryToggleRow}>
              <View style={{flex:1}}>
                <Text style={styles.memoryToggleTitle}>Autoriser l’accès à mon journal</Text>
                <Text style={styles.body}>Si activé, les cinq dernières pages de ton journal seront envoyées à Gemini avec tes messages pour aider HANI AI à se souvenir du contexte. Désactivé par défaut.</Text>
              </View>
              <Switch value={useDiaryContext} onValueChange={async value => {
                setUseDiaryContext(value);
                try { await AsyncStorage.setItem('hani_ai_use_diary_context', value ? 'true' : 'false'); } catch (error) {}
                await saveCloudHaniData({ useDiaryContext: value });
              }} trackColor={{false:'#DCC8D1',true:'#D88EAC'}} thumbColor="#FFFFFF" />
            </View>
            <Pressable style={styles.primaryButton} onPress={saveHaniMemory}><Text style={styles.primaryText}>Enregistrer ma mémoire</Text></Pressable>
            <Pressable style={styles.memoryClearButton} onPress={clearHaniMemory}><Text style={styles.memoryClearText}>Effacer les informations mémorisées</Text></Pressable>
            <Pressable style={styles.memoryClearButton} onPress={clearHaniChat}><Text style={styles.memoryClearText}>Effacer l’historique des conversations</Text></Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
  const screens = {'Accueil':renderHome, 'Journal':renderJournal, 'Motivation':renderMotivation, 'Humeur':renderMood, 'Mes rêves':renderDreams, 'Lettres':renderLetters, 'HANI AI':renderHaniAI};

  if (!firebaseReady) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="dark-content" backgroundColor={PALE} />
        <View style={styles.authScreen}>
          <Text style={styles.authFlower}>✿</Text>
          <Text style={styles.brand}>HANI'S DIARY</Text>
          <Text style={styles.authTitle}>Connexion sécurisée...</Text>
          <Text style={styles.authDescription}>Préparation de ton espace personnel.</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!firebaseUser) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="dark-content" backgroundColor={PALE} />
        <View style={styles.authScreen}>
          <Text style={styles.authFlower}>✿</Text>
          <Text style={styles.brand}>HANI'S DIARY</Text>
          <Text style={styles.authTitle}>Ton jardin secret t'attend.</Text>
          <Text style={styles.authDescription}>Connecte-toi avec le compte privé autorisé.</Text>
          <Text style={styles.loginLabel}>Adresse e-mail</Text>
          <TextInput
            value={loginEmail}
            onChangeText={setLoginEmail}
            placeholder="Adresse e-mail"
            placeholderTextColor="#A98796"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="emailAddress"
            style={styles.input}
            accessibilityLabel="Adresse e-mail"
          />
          <Text style={styles.loginLabel}>Mot de passe</Text>
          <TextInput
            value={loginPassword}
            onChangeText={setLoginPassword}
            placeholder="Mot de passe"
            placeholderTextColor="#A98796"
            secureTextEntry
            autoCapitalize="none"
            textContentType="password"
            style={styles.input}
            accessibilityLabel="Mot de passe"
            onSubmitEditing={handleLogin}
            returnKeyType="go"
          />
          {!!loginError && <Text style={styles.loginError}>{loginError}</Text>}
          <Pressable
            style={[styles.primaryButton, loginBusy && styles.disabledButton]}
            onPress={handleLogin}
            disabled={loginBusy}
          >
            <Text style={styles.primaryText}>{loginBusy ? 'Connexion...' : 'Se connecter'}</Text>
          </Pressable>
          <Text style={styles.authFootnote}>Accès privé. La création de compte n'est pas disponible dans l'application.</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (authMode !== 'unlocked') {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="dark-content" backgroundColor={PALE} />
        <View style={styles.authScreen}>
          <Text style={styles.authFlower}>✿</Text>
          <Text style={styles.brand}>HANI'S DIARY</Text>
          <Text style={styles.authTitle}>{authMode === 'loading' ? 'Préparation de ton espace...' : authMode === 'setup' ? 'Protège ton jardin secret' : 'Heureuse de te retrouver'}</Text>
          <Text style={styles.authDescription}>{authMode === 'setup' ? 'Crée un code personnel à 4 chiffres pour protéger tes souvenirs.' : 'Entre ton code PIN pour retrouver ton journal.'}</Text>
          {authMode !== 'loading' && <>
            <TextInput
              value={pinInput}
              onChangeText={value => setPinInput(value.replace(/[^0-9]/g, '').slice(0, 4))}
              placeholder="••••"
              placeholderTextColor="#C49AAA"
              keyboardType="number-pad"
              secureTextEntry
              maxLength={4}
              style={styles.pinInput}
              accessibilityLabel="Code PIN à quatre chiffres"
            />
            {authMode === 'setup' && <TextInput
              value={pinConfirm}
              onChangeText={value => setPinConfirm(value.replace(/[^0-9]/g, '').slice(0, 4))}
              placeholder="Confirmer le code"
              placeholderTextColor="#A98796"
              keyboardType="number-pad"
              secureTextEntry
              maxLength={4}
              style={styles.input}
              accessibilityLabel="Confirmation du code PIN"
            />}
            <Pressable style={styles.primaryButton} onPress={submitPin}>
              <Text style={styles.primaryText}>{authMode === 'setup' ? 'Activer mon code' : 'Déverrouiller'}</Text>
            </Pressable>
            {authMode === 'unlock' && biometricAvailable && <Pressable style={styles.biometricButton} onPress={unlockWithBiometrics}>
              <Text style={styles.biometricText}>♧  Déverrouiller avec mon empreinte</Text>
            </Pressable>}
          </>}
          <Text style={styles.authFootnote}>Tes données restent enregistrées sur ce téléphone.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor={PALE} />
      <View style={styles.main}>{screens[tab]()}</View>
      <View style={styles.nav}>{[{n:'Accueil',i:'⌂'},{n:'Journal',i:'▤'},{n:'HANI AI',i:'✿'},{n:'Humeur',i:'♡'},{n:'Mes rêves',i:'✧'}].map(x => <Pressable key={x.n} onPress={() => setTab(x.n)} style={styles.navItem}><Text style={[styles.navIcon, tab===x.n && styles.navActive]}>{x.i}</Text><Text style={[styles.navLabel, tab===x.n && styles.navActive]}>{x.n}</Text></Pressable>)}</View>
      <Modal visible={!!selectedStory} animationType="slide" transparent onRequestClose={() => setSelectedStory(null)}>
        <View style={styles.modalBackdrop}><View style={styles.modalSheet}>
          <Pressable style={styles.close} onPress={() => setSelectedStory(null)}><Text style={styles.closeText}>Fermer ✕</Text></Pressable>
          {selectedStory && <ScrollView><Text style={styles.category}>{selectedStory.category.toUpperCase()} · HISTOIRE {selectedStory.id}/30</Text><Text style={styles.storyTitle}>{selectedStory.title}</Text><Text style={styles.storyText}>{selectedStory.text}</Text><Text style={styles.endNote}>Garde cette pensée près de ton cœur. 🌷</Text></ScrollView>}
        </View></View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:PALE}, main:{flex:1}, content:{padding:20,paddingBottom:30},
  authScreen:{flex:1,justifyContent:'center',padding:28,backgroundColor:PALE},
  loginLabel:{fontSize:12,fontWeight:'800',color:'#63364A',marginBottom:7,marginTop:8}, loginError:{fontSize:12,lineHeight:18,color:'#B42345',marginTop:3}, disabledButton:{opacity:0.6},
  authFlower:{fontSize:58,color:'#D88EAC',textAlign:'center',marginBottom:14},
  authTitle:{fontSize:25,fontWeight:'900',color:'#63364A',textAlign:'center',marginTop:22},
  authDescription:{fontSize:14,lineHeight:22,color:'#806675',textAlign:'center',marginTop:10,marginBottom:22},
  pinInput:{backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#EED5E0',borderRadius:16,padding:17,color:'#593A49',fontSize:25,letterSpacing:12,textAlign:'center',marginBottom:12},
  biometricButton:{padding:15,borderRadius:15,alignItems:'center',borderWidth:1,borderColor:'#DDB7C7',marginTop:12},
  biometricText:{color:DEEP,fontWeight:'700',fontSize:13},
  authFootnote:{fontSize:11,color:'#A98796',textAlign:'center',marginTop:28},
  header:{paddingTop:18,paddingBottom:22,position:'relative'}, brand:{fontSize:22,fontWeight:'900',letterSpacing:2,color:DEEP}, subtitle:{fontSize:13,color:'#987080',marginTop:6}, flower:{position:'absolute',right:4,top:12,fontSize:34,color:'#D88EAC'},
  welcome:{backgroundColor:PINK,borderRadius:25,padding:22,marginBottom:18}, eyebrow:{fontSize:10,fontWeight:'800',letterSpacing:1.5,color:DEEP}, welcomeTitle:{fontSize:27,fontWeight:'800',color:'#63364A',marginTop:10,lineHeight:34}, body:{fontSize:13,lineHeight:21,color:'#806675',marginTop:7}, primaryButton:{backgroundColor:DEEP,padding:15,borderRadius:15,alignItems:'center',marginTop:17}, primaryText:{color:'#FFFFFF',fontWeight:'700',fontSize:14},
  statRow:{flexDirection:'row',gap:12,marginBottom:18}, stat:{flex:1,backgroundColor:'#FFFFFF',borderRadius:18,padding:16,borderWidth:1,borderColor:'#F2DFE7'},statNumber:{fontSize:25,fontWeight:'800',color:DEEP},statLabel:{fontSize:11,color:'#987080',marginTop:3},
  featureCard:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#FFFFFF',padding:17,borderRadius:19,borderWidth:1,borderColor:'#F2DFE7'},featureIcon:{fontSize:30},cardTitle:{fontSize:15,fontWeight:'800',color:'#63364A',marginTop:3},arrow:{fontSize:27,color:'#C17F9D',paddingHorizontal:5},sectionTitle:{fontSize:18,fontWeight:'800',color:'#63364A',marginTop:23,marginBottom:13},quickGrid:{flexDirection:'row',flexWrap:'wrap',gap:10},quick:{width:'48%',backgroundColor:'#FFFFFF',borderRadius:17,padding:17,borderWidth:1,borderColor:'#F2DFE7'},quickIcon:{fontSize:23},quickText:{fontSize:12,fontWeight:'700',color:DEEP,marginTop:7},
  input:{backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#EED5E0',borderRadius:15,padding:15,color:'#593A49',fontSize:14,marginBottom:12},textArea:{minHeight:155},empty:{color:'#987080',fontSize:13,lineHeight:21,backgroundColor:'#FFFFFF',padding:18,borderRadius:16,marginTop:8},entryCard:{backgroundColor:'#FFFFFF',padding:17,borderRadius:17,marginBottom:12,borderWidth:1,borderColor:'#F2DFE7'},entryDate:{fontSize:10,color:'#B17D94',fontWeight:'700',marginBottom:5},
  moodToday:{flexDirection:'row',alignItems:'center',gap:14,backgroundColor:'#F7DCE7',padding:17,borderRadius:17},moodTodayEmoji:{fontSize:34},moodTodayText:{fontSize:16,fontWeight:'800',color:'#7D4059'},moodHistoryCard:{flexDirection:'row',alignItems:'center',gap:13,backgroundColor:'#FFFFFF',padding:15,borderRadius:16,marginBottom:9,borderWidth:1,borderColor:'#F2DFE7'},moodHistoryEmoji:{fontSize:27},
  motivationBanner:{backgroundColor:PINK,borderRadius:22,padding:20,marginBottom:18},bannerEmoji:{fontSize:28},bannerTitle:{fontSize:21,fontWeight:'800',color:'#63364A',marginTop:8},count:{fontSize:11,color:'#A27A8B',marginBottom:10,fontWeight:'700'},storyCard:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#FFFFFF',padding:14,borderRadius:17,marginBottom:10,borderWidth:1,borderColor:'#F2DFE7'},storyNumber:{width:42,height:42,borderRadius:14,backgroundColor:PINK,alignItems:'center',justifyContent:'center'},storyNumberText:{fontSize:14,fontWeight:'900',color:DEEP},category:{fontSize:9,fontWeight:'900',letterSpacing:1.2,color:'#B36F8C'},moodGrid:{flexDirection:'row',flexWrap:'wrap',gap:10},moodOption:{width:'31%',backgroundColor:'#FFFFFF',borderRadius:16,padding:13,alignItems:'center',borderWidth:1,borderColor:'#F2DFE7'},moodSelected:{backgroundColor:PINK,borderColor:'#D88EAC'},moodEmoji:{fontSize:27},nav:{flexDirection:'row',justifyContent:'space-around',backgroundColor:'#FFFFFF',paddingTop:10,paddingBottom:9,borderTopWidth:1,borderColor:'#F1DFE7'},navItem:{alignItems:'center',minWidth:55},navIcon:{fontSize:20,color:'#B99AA8'},navLabel:{fontSize:9,color:'#A78A98',marginTop:3},navActive:{color:DEEP,fontWeight:'900'},
  goalSummary:{backgroundColor:'#F7DCE7',padding:13,borderRadius:14,marginTop:14},goalSummaryText:{color:'#7D4059',fontWeight:'800',fontSize:12,textAlign:'center'},goalCard:{backgroundColor:'#FFFFFF',padding:15,borderRadius:17,marginBottom:10,borderWidth:1,borderColor:'#F2DFE7'},goalMain:{flexDirection:'row',alignItems:'center',gap:12},goalCheck:{fontSize:25,color:'#7D4059',width:30,textAlign:'center'},goalText:{fontSize:14,lineHeight:21,color:'#63364A',fontWeight:'700',flex:1},goalDone:{textDecorationLine:'line-through',color:'#A98796'},deleteButton:{alignSelf:'flex-end',paddingVertical:8,paddingHorizontal:10,marginTop:5},deleteText:{fontSize:11,color:'#B36F8C',fontWeight:'700'},
  chatScreen:{flex:1,backgroundColor:PALE},chatHeader:{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:20,paddingTop:18,paddingBottom:14,borderBottomWidth:1,borderColor:'#F1DFE7',backgroundColor:'#FFFFFF'},chatTitle:{fontSize:22,fontWeight:'900',letterSpacing:1,color:DEEP},chatSubtitle:{fontSize:12,color:'#987080',marginTop:4},chatList:{flex:1},chatContent:{padding:16,paddingBottom:22},chatBubble:{maxWidth:'88%',padding:13,borderRadius:17,marginBottom:10},assistantBubble:{alignSelf:'flex-start',backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#F2DFE7',borderBottomLeftRadius:5},userBubble:{alignSelf:'flex-end',backgroundColor:DEEP,borderBottomRightRadius:5},chatBubbleText:{fontSize:14,lineHeight:21,color:'#634B57'},userBubbleText:{color:'#FFFFFF'},chatError:{color:'#B42345',fontSize:11,lineHeight:16,paddingHorizontal:15,paddingBottom:7},chatComposer:{flexDirection:'row',alignItems:'flex-end',gap:8,padding:12,backgroundColor:'#FFFFFF',borderTopWidth:1,borderColor:'#F1DFE7'},chatInput:{flex:1,maxHeight:110,minHeight:45,backgroundColor:'#FFF7FA',borderWidth:1,borderColor:'#EED5E0',borderRadius:16,paddingHorizontal:13,paddingVertical:11,color:'#593A49',fontSize:14},chatSend:{width:46,height:46,borderRadius:15,backgroundColor:DEEP,alignItems:'center',justifyContent:'center'},chatSendText:{fontSize:22,color:'#FFFFFF',fontWeight:'900'},
  modalBackdrop:{flex:1,backgroundColor:'rgba(50,20,35,0.35)',justifyContent:'flex-end'},modalSheet:{backgroundColor:PALE,borderTopLeftRadius:28,borderTopRightRadius:28,padding:23,maxHeight:'88%',minHeight:'65%'},close:{alignSelf:'flex-end',padding:8},closeText:{color:DEEP,fontWeight:'700'},storyTitle:{fontSize:27,fontWeight:'900',color:'#63364A',marginTop:12,marginBottom:17},storyText:{fontSize:16,lineHeight:29,color:'#634B57'},endNote:{fontSize:14,fontWeight:'700',color:DEEP,marginTop:24,marginBottom:30}
});