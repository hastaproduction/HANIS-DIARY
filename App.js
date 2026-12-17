import React, { useEffect, useRef, useState } from 'react';
import { SafeAreaView, View, Text, TextInput, Pressable, ScrollView, StyleSheet, StatusBar, Modal, Alert, KeyboardAvoidingView, Keyboard, Platform, findNodeHandle, Switch, BackHandler, Animated, Image, AppState, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import { getHaniModel } from './src/haniAI';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import * as Speech from 'expo-speech';
import * as Notifications from 'expo-notifications';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Location from 'expo-location';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import MapView, { Marker, UrlTile } from 'react-native-maps';
import { Audio, Video, ResizeMode } from 'expo-av';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { stories } from './src/stories';

const PINK = '#F7DCE7';
const DEEP = '#7D4059';
const PALE = '#FFF7FA';

const parseDiaryDate = (value) => {
  const match = String(value || '').match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
  if (!match) return 0;
  return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1])).getTime();
};
const escapeHtml = (value) => String(value || '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));

const DIARY_THEMES = {
  rose: { label: 'Rose poudré', background: '#FFF7FA', surface: '#FFFFFF', accent: '#7D4059', soft: '#F7DCE7', border: '#F2DFE7' },
  lavande: { label: 'Lavande', background: '#F8F5FF', surface: '#FFFFFF', accent: '#5D4A7D', soft: '#EAE2FA', border: '#E4DCF3' },
  ocean: { label: 'Bleu lagon', background: '#F1FAFC', surface: '#FFFFFF', accent: '#245D68', soft: '#DDF1F3', border: '#D3E9EC' }
};

// Les souvenirs explicites sont prioritaires. Les préférences et projets stables
// peuvent aussi être retenus automatiquement, sans enregistrer de données sensibles.
const extractExplicitMemory = (message) => {
  const match = String(message || '').trim().match(/^(?:hani(?:\s+ai)?[,:;\s-]*)?(?:souviens[- ]toi(?:\s+(?:que|de))?|mémorise(?:\s+(?:que|de))?|memorise(?:\s+(?:que|de))?|retiens(?:\s+(?:que|de))?|n['’]oublie pas(?:\s+(?:que|de))?|garde en mémoire(?:\s+(?:que|de))?|garde en memoire(?:\s+(?:que|de))?)\s*[:,-]?\s*(.+)$/i);
  if (!match || !match[1] || match[1].length < 3) return null;
  const fact = match[1].trim().replace(/[.!?]+$/, '');
  if (/mot de passe|code pin|code secret|numéro de carte|numero de carte|donnée médicale|donnee medicale|diagnostic|religion|orientation sexuelle|opinion politique/i.test(fact)) return null;
  return fact.slice(0, 600);
};

const extractStableMemory = (message) => {
  const value = String(message || '').trim().replace(/\\s+/g, ' ');
  if (value.length < 12 || value.length > 260) return null;
  // Ne mémoriser automatiquement que les préférences, projets et objectifs
  // formulés clairement, jamais les confidences sensibles.
  const stablePattern = /^(?:je préfère|je prefere|j'aime|j’aime|je n'aime pas|je n’aime pas|mon objectif est|mon projet est|je travaille sur|je développe|je developpe|je suis en train de (?:développer|developper|créer|creer|construire|préparer|preparer)|je prépare|je prepare|je souhaite apprendre|je veux apprendre|j'apprends|j’apprends|je compte (?:créer|creer|développer|developper|lancer)|je cherche à apprendre|je cherche a apprendre)\\b/i;
  if (!stablePattern.test(value)) return null;
  if (/mot de passe|code pin|code secret|numéro de carte|numero de carte|donnée médicale|donnee medicale|santé|sante|maladie|médicament|medicament|diagnostic|religion|politique|orientation sexuelle|vie sexuelle|traumatisme/i.test(value)) return null;
  return value.replace(/[.!?]+$/, '').slice(0, 260);
};

const cleanHaniReply = (value) => String(value || '')
  .replace(/^\s{0,3}#{1,6}\s*/gm, '')
  .replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1')
  .replace(/\*{1,3}/g, '')
  .replace(/(^|\s)#+(?=\S)/g, '$1')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

export default function App() {
  const [tab, setTab] = useState('Accueil');
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [launchVisible, setLaunchVisible] = useState(true);
  const launchOpacity = useRef(new Animated.Value(0)).current;
  const launchScale = useRef(new Animated.Value(0.72)).current;
  const launchGlow = useRef(new Animated.Value(0.35)).current;
  const [tabHistory, setTabHistory] = useState([]);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const drawerTranslateX = useRef(new Animated.Value(-340)).current;
  const drawerBackdropOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const glow = Animated.loop(Animated.sequence([
      Animated.timing(launchGlow, { toValue: 0.9, duration: 850, useNativeDriver: true }),
      Animated.timing(launchGlow, { toValue: 0.35, duration: 850, useNativeDriver: true })
    ]));
    glow.start();
    Animated.sequence([
      Animated.parallel([
        Animated.timing(launchOpacity, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.spring(launchScale, { toValue: 1, damping: 12, stiffness: 90, mass: 0.8, useNativeDriver: true })
      ]),
      Animated.delay(1650),
      Animated.timing(launchOpacity, { toValue: 0, duration: 450, useNativeDriver: true })
    ]).start(({ finished }) => {
      if (finished) setLaunchVisible(false);
      glow.stop();
    });
    return () => glow.stop();
  }, [launchOpacity, launchScale, launchGlow]);

  useEffect(() => {
    if (!drawerVisible) return;
    drawerTranslateX.setValue(-340);
    drawerBackdropOpacity.setValue(0);
    Animated.parallel([
      Animated.spring(drawerTranslateX, { toValue: 0, useNativeDriver: true, damping: 22, stiffness: 180, mass: 0.8 }),
      Animated.timing(drawerBackdropOpacity, { toValue: 1, duration: 260, useNativeDriver: true })
    ]).start();
  }, [drawerVisible, drawerTranslateX, drawerBackdropOpacity]);

  const navigateTo = (nextTab) => {
    setDrawerVisible(false);
    if (nextTab === tab) return;
    setTabHistory(previous => [...previous, tab]);
    setTab(nextTab);
  };


  const [entries, setEntries] = useState([]);
  const [editingEntry, setEditingEntry] = useState(null);
  const [entryAttachments, setEntryAttachments] = useState([]);
  const [placeDraft, setPlaceDraft] = useState('');
  const [placeCoordsDraft, setPlaceCoordsDraft] = useState(null);
  const [mapSelectedEntryId, setMapSelectedEntryId] = useState(null);
  const [reminderModalVisible, setReminderModalVisible] = useState(false);
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderTime, setReminderTime] = useState('20:00');
  const [reminderFrequency, setReminderFrequency] = useState('daily');
  const [reminderWeekday, setReminderWeekday] = useState(2);
  const [recording, setRecording] = useState(null);
  const [journalDictation, setJournalDictation] = useState(false);
  const [writingAssistBusy, setWritingAssistBusy] = useState(false);
  const journalDictationPendingRef = useRef(false);
  const journalDictationActiveRef = useRef(false);
  const journalDictationBaseRef = useRef('');
  const [playingAudioId, setPlayingAudioId] = useState(null);
  const audioPlaybackRef = useRef(null);
  const [musicPlaylist, setMusicPlaylist] = useState([]);
  const [musicCurrentIndex, setMusicCurrentIndex] = useState(-1);
  const [musicModalVisible, setMusicModalVisible] = useState(false);
  const [musicShuffle, setMusicShuffle] = useState(false);
  const [musicRepeat, setMusicRepeat] = useState(false);
  const musicShuffleRef = useRef(false);
  const musicRepeatRef = useRef(false);
  const musicIndexRef = useRef(-1);
  const chatScrollRef = useRef(null);
  const [draft, setDraft] = useState('');
  const journalScrollRef = useRef(null);
  const journalDraftInputRef = useRef(null);
  const [draftInputHeight, setDraftInputHeight] = useState(155);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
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
  const [themeChoice, setThemeChoice] = useState('rose');
  const [appearanceModalVisible, setAppearanceModalVisible] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [vaultModalVisible, setVaultModalVisible] = useState(false);
  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [vaultPinInput, setVaultPinInput] = useState('');
  const [vaultDraft, setVaultDraft] = useState('');
  const [vaultItems, setVaultItems] = useState([]);
  const themePalette = DIARY_THEMES[themeChoice] || DIARY_THEMES.rose;
  const autoLockTimerRef = useRef(null);
  const [goals, setGoals] = useState([]);
  const [goalDraft, setGoalDraft] = useState('');
  const [letterTitle, setLetterTitle] = useState('');
  const [letterDraft, setLetterDraft] = useState('');
  const [letters, setLetters] = useState([]);
  const [chatMessages, setChatMessages] = useState([{ id: 'welcome', role: 'assistant', text: 'Bonjour 💗 Je suis HANI AI. Tu peux me parler de tes idées, de tes journées ou me poser tes questions.' }]);
  const [chatDraft, setChatDraft] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [summaryModalVisible, setSummaryModalVisible] = useState(false);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [personalSummary, setPersonalSummary] = useState('');
  const [chatError, setChatError] = useState('');
  const [haniMemory, setHaniMemory] = useState('');
  const [memoryDraft, setMemoryDraft] = useState('');
  const [memoryModalVisible, setMemoryModalVisible] = useState(false);
  const [chatHistoryReady, setChatHistoryReady] = useState(false);
  const [chatSessions, setChatSessions] = useState([]);
  const [chatHistoryVisible, setChatHistoryVisible] = useState(false);
  const [useDiaryContext, setUseDiaryContext] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [continuousConversation, setContinuousConversation] = useState(false);
  const [voiceStudioVisible, setVoiceStudioVisible] = useState(false);
  const [haniGuideVisible, setHaniGuideVisible] = useState(false);
  const [availableSpeechVoices, setAvailableSpeechVoices] = useState([]);
  const [voiceSettings, setVoiceSettings] = useState({ voice: null, language: 'fr-FR', rate: 0.94, pitch: 1.02, tone: 'douce' });
  const [voiceFinalTranscript, setVoiceFinalTranscript] = useState('');
  const continuousConversationRef = useRef(false);
  useEffect(() => { continuousConversationRef.current = continuousConversation; }, [continuousConversation]);

  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardVisible(true);
    });
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { showSubscription.remove(); hideSubscription.remove(); };
  }, [tab]);

  useSpeechRecognitionEvent('start', () => {
    if (journalDictationPendingRef.current) {
      journalDictationPendingRef.current = false;
      journalDictationActiveRef.current = true;
      setJournalDictation(true);
      return;
    }
    setVoiceListening(true);
  });
  useSpeechRecognitionEvent('end', () => {
    setVoiceListening(false);
    setJournalDictation(false);
    journalDictationPendingRef.current = false;
    journalDictationActiveRef.current = false;
  });
  useSpeechRecognitionEvent('result', (event) => {
    const transcript = event.results?.[0]?.transcript;
    if (transcript && (journalDictationActiveRef.current || journalDictationPendingRef.current)) {
      const base = journalDictationBaseRef.current;
      const separator = base && !/\s$/.test(base) ? '\n\n' : '';
      setDraft(base + separator + transcript);
      if (event.isFinal) journalDictationBaseRef.current = base + separator + transcript;
      return;
    }
    if (transcript) {
      setChatDraft(transcript);
      if (event.isFinal) setVoiceFinalTranscript(transcript);
    }
  });
  useSpeechRecognitionEvent('error', (event) => {
    setVoiceListening(false);
    if (journalDictationPendingRef.current || journalDictationActiveRef.current) {
      journalDictationPendingRef.current = false;
      journalDictationActiveRef.current = false;
      setJournalDictation(false);
      if (event.error !== 'aborted' && event.error !== 'no-speech') Alert.alert('Dictée vocale', 'La dictée a été interrompue. Ton texte déjà reconnu est conservé.');
      return;
    }
    if (event.error !== 'aborted' && event.error !== 'no-speech') {
      setChatError('Reconnaissance vocale : ' + (event.message || event.error || 'service indisponible'));
    }
  });

  const startVoiceRecognition = async () => {
    try {
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Microphone non autorisé', 'Autorise HANI’S DIARY à utiliser le microphone dans les paramètres du téléphone.');
        setContinuousConversation(false);
        return;
      }
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        Alert.alert('Reconnaissance indisponible', 'Le service de reconnaissance vocale de Google doit être activé sur ce téléphone.');
        setContinuousConversation(false);
        return;
      }
      setChatError('');
      setChatDraft('');
      setVoiceFinalTranscript('');
      ExpoSpeechRecognitionModule.start({ lang: 'fr-FR', interimResults: true, maxAlternatives: 1, continuous: false, addsPunctuation: true });
    } catch (error) {
      setVoiceListening(false);
      Alert.alert('Commande vocale', 'Impossible de démarrer la reconnaissance vocale. Vérifie les autorisations du microphone.');
    }
  };

  const toggleVoiceInput = async () => {
    if (voiceListening) {
      ExpoSpeechRecognitionModule.stop();
      return;
    }
    await startVoiceRecognition();
  };

  const toggleJournalDictation = async () => {
    if (journalDictation || journalDictationPendingRef.current) {
      ExpoSpeechRecognitionModule.stop();
      return;
    }
    if (recording) {
      Alert.alert('Enregistrement en cours', 'Arrête d’abord la note audio avant de lancer la dictée.');
      return;
    }
    if (voiceListening) {
      Alert.alert('Reconnaissance en cours', 'Arrête d’abord la dictée du chat avant de dicter dans ton journal.');
      return;
    }
    try {
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Microphone non autorisé', 'Autorise HANI’S DIARY à utiliser le microphone pour dicter ton journal.');
        return;
      }
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        Alert.alert('Dictée indisponible', 'Le service de reconnaissance vocale doit être activé sur ce téléphone.');
        return;
      }
      journalDictationBaseRef.current = draft.trim() ? draft.trimEnd() : '';
      journalDictationPendingRef.current = true;
      ExpoSpeechRecognitionModule.start({ lang: 'fr-FR', interimResults: true, maxAlternatives: 1, continuous: true, addsPunctuation: true });
    } catch (error) {
      journalDictationPendingRef.current = false;
      journalDictationActiveRef.current = false;
      setJournalDictation(false);
      Alert.alert('Dictée vocale', 'Impossible de démarrer la dictée. Vérifie les autorisations du microphone.');
    }
  };

  const assistJournalWriting = async (mode) => {
    const source = draft.trim();
    if (!source) {
      Alert.alert('Texte manquant', 'Écris ou dicte d’abord quelques lignes dans ton journal.');
      return;
    }
    if (writingAssistBusy) return;
    setWritingAssistBusy(true);
    try {
      const model = await getHaniModel();
      const chat = model.startChat({ history: [] });
      const instruction = mode === 'correct'
        ? 'Corrige uniquement l’orthographe, la grammaire, la conjugaison et la ponctuation du texte. Garde les mots, le ton, la personnalité et le sens de l’auteur autant que possible. Ne résume pas et n’ajoute aucune information.'
        : 'Reformule le texte pour le rendre plus fluide, naturel et agréable à lire. Préserve fidèlement le sens, les émotions, les faits et la voix personnelle de l’auteur. N’invente aucun détail et ne transforme pas le texte en style littéraire excessif.';
      const result = await chat.sendMessage('Tu es l’assistant d’écriture privé de HANI’S DIARY. ' + instruction + ' Réponds uniquement avec le texte final, sans introduction, commentaire ni guillemets. Le texte ci-dessous est fourni volontairement par la personne pour cette opération.\n\n' + source.slice(0, 10000));
      const improved = cleanHaniReply(result.response.text());
      if (!improved) throw new Error('Réponse vide');
      setDraft(improved);
      Alert.alert(mode === 'correct' ? 'Texte corrigé' : 'Texte reformulé', 'Le résultat remplace le texte dans le brouillon. Vérifie-le avant d’enregistrer ta page.');
    } catch (error) {
      Alert.alert('Assistant d’écriture indisponible', 'HANI AI ne peut pas traiter ce texte pour le moment. Ton brouillon original est conservé. Réessaie avec une connexion disponible.');
    } finally {
      setWritingAssistBusy(false);
    }
  };
  useEffect(() => {
    const restoreReminderSettings = async () => {
      try {
        const [enabled, time, frequency, weekday] = await Promise.all([
          AsyncStorage.getItem('hanis_diary_reminder_enabled'),
          AsyncStorage.getItem('hanis_diary_reminder_time'),
          AsyncStorage.getItem('hanis_diary_reminder_frequency'),
          AsyncStorage.getItem('hanis_diary_reminder_weekday')
        ]);
        setReminderEnabled(enabled === 'true');
        if (time && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) setReminderTime(time);
        if (frequency === 'weekly' || frequency === 'daily') setReminderFrequency(frequency);
        if (weekday && /^[1-7]$/.test(weekday)) setReminderWeekday(Number(weekday));
      } catch (error) {
        console.warn('Rappels : impossible de restaurer les préférences.');
      }
    };
    restoreReminderSettings();
  }, []);

  useEffect(() => {
    if (authMode !== 'unlocked') return undefined;
    const onHardwareBack = () => {
      if (haniGuideVisible) { setHaniGuideVisible(false); return true; }
      if (voiceStudioVisible) { setVoiceStudioVisible(false); return true; }
      if (summaryModalVisible) { setSummaryModalVisible(false); return true; }
      if (memoryModalVisible) { setMemoryModalVisible(false); return true; }
      if (reminderModalVisible) { setReminderModalVisible(false); return true; }
      if (selectedStory) { setSelectedStory(null); return true; }
      if (drawerVisible) { setDrawerVisible(false); return true; }
      if (tabHistory.length > 0) {
        const previousTab = tabHistory[tabHistory.length - 1];
        setTabHistory(previous => previous.slice(0, -1));
        setTab(previousTab);
        return true;
      }
      if (tab !== 'Accueil') { setTab('Accueil'); return true; }
      return false;
    };
    const subscription = BackHandler.addEventListener('hardwareBackPress', onHardwareBack);
    return () => subscription.remove();
  }, [authMode, memoryModalVisible, summaryModalVisible, reminderModalVisible, voiceStudioVisible, selectedStory, drawerVisible, tab, tabHistory]);
  useEffect(() => {
    const restoreHaniMemory = async () => {
      try {
        const [savedChat, savedMemory, savedDiaryContext, savedAutoSpeak, savedContinuousConversation, savedSessions, savedVoiceSettings] = await Promise.all([
          AsyncStorage.getItem('hani_ai_chat_history'),
          AsyncStorage.getItem('hani_ai_personal_memory'),
          AsyncStorage.getItem('hani_ai_use_diary_context'),
          AsyncStorage.getItem('hani_ai_auto_speak'),
          AsyncStorage.getItem('hani_ai_continuous_conversation'),
          AsyncStorage.getItem('hani_ai_saved_conversations'),
          AsyncStorage.getItem('hani_ai_voice_settings')
        ]);
        if (savedChat) {
          const parsed = JSON.parse(savedChat);
          if (Array.isArray(parsed)) setChatMessages([{ id: 'welcome', role: 'assistant', text: 'Bonjour 💗 Je suis HANI AI. Je garde le fil de nos échanges pour mieux t’accompagner.' }, ...parsed.slice(-60)]);
        }
        if (savedMemory) setHaniMemory(savedMemory);
        if (savedSessions) {
          const parsedSessions = JSON.parse(savedSessions);
          if (Array.isArray(parsedSessions)) setChatSessions(parsedSessions);
        }
        setUseDiaryContext(savedDiaryContext === 'true');
        setAutoSpeak(savedAutoSpeak !== 'false');
        setContinuousConversation(savedContinuousConversation === 'true');
        if (savedVoiceSettings) {
          try {
            const parsedVoiceSettings = JSON.parse(savedVoiceSettings);
            if (parsedVoiceSettings && typeof parsedVoiceSettings === 'object') setVoiceSettings(current => ({ ...current, ...parsedVoiceSettings }));
          } catch (error) {}
        }
      } catch (error) {
        setChatError('La mémoire locale n’a pas pu être restaurée.');
      } finally {
        setChatHistoryReady(true);
      }
    };
    restoreHaniMemory();
  }, []);

  const generatePersonalSummary = async () => {
    if (!useDiaryContext) {
      Alert.alert('Accès au journal désactivé', 'Pour créer un bilan, autorise d’abord l’accès aux cinq dernières pages dans Mémoire. Rien ne sera transmis sans ton accord.');
      return;
    }
    if (!entries.length) {
      Alert.alert('Journal vide', 'Écris d’abord quelques pages dans ton journal pour que HANI AI puisse préparer un bilan.');
      return;
    }
    setSummaryBusy(true);
    setPersonalSummary('');
    setSummaryModalVisible(true);
    try {
      const pages = entries.slice(0, 5).map(item => `Date : ${item.date || 'Non précisée'}\nTitre : ${item.title || 'Souvenir'}\nTexte : ${(item.text || '').slice(0, 1000)}`).join('\n\n---\n\n');
      const model = await getHaniModel();
      const chat = model.startChat({ history: [] });
      const result = await chat.sendMessage(
        'Prépare un bilan personnel doux, fidèle et nuancé à partir uniquement des pages de journal ci-dessous. Réponds en français, sans Markdown ni astérisques. Fais ressortir les thèmes récurrents, les petites avancées et les besoins exprimés, puis propose une question de réflexion bienveillante. Ne pose aucun diagnostic, ne suppose rien qui ne soit pas écrit et ne transforme pas les difficultés en positivité forcée. Précise qu’il s’agit d’un aperçu limité aux pages partagées.\n\n' + pages
      );
      const reply = cleanHaniReply(result.response.text());
      if (!reply) throw new Error('Bilan vide');
      setPersonalSummary(reply);
    } catch (error) {
      setPersonalSummary('HANI AI n’a pas pu préparer ton bilan pour le moment. Réessaie lorsque la connexion sera disponible.');
    } finally {
      setSummaryBusy(false);
    }
  };

  const generateProactiveReflection = async () => {
    if (chatBusy) return;
    setChatBusy(true); setChatError('');
    try {
      const completedGoals = goals.filter(item => item.done).length;
      const metrics = `Pages de journal : ${entries.length}. Objectifs terminés : ${completedGoals} sur ${goals.length}. Lettres conservées : ${letters.length}. Souvenirs multimédias : ${entries.reduce((total, item) => total + (item.attachments || []).length, 0)}.`;
      const authorizedPages = useDiaryContext ? '\n\nExtraits de journal explicitement autorisés :\n' + entries.slice(0, 5).map(item => `${item.date || ''} — ${item.title || 'Souvenir'} : ${(item.text || '').slice(0, 500)}`).join('\n') : '';
      const model = await getHaniModel(); const chat = model.startChat({ history: [] });
      const result = await chat.sendMessage('Tu es HANI AI, une assistante personnelle douce et utile. À partir de ces statistiques locales' + (useDiaryContext ? ' et des extraits que la personne a autorisé à partager' : ' uniquement, sans accès au contenu du journal') + ', propose un bilan proactif court : une observation prudente, une petite victoire à reconnaître et une seule action concrète pour la suite. Ne pose aucun diagnostic, ne déduis pas d’émotion certaine et précise les limites des données. Réponds en français, sans Markdown.\n\n' + metrics + authorizedPages);
      const reply = cleanHaniReply(result.response.text()); if (!reply) throw new Error('Réponse vide');
      const nextMessages = [...chatMessages, { id: String(Date.now()) + '-proactive', role: 'assistant', text: reply }].slice(-61);
      setChatMessages(nextMessages); AsyncStorage.setItem('hani_ai_chat_history', JSON.stringify(nextMessages.filter(item => item.id !== 'welcome').slice(-60))).catch(() => {});
    } catch (error) { setChatError('HANI AI ne peut pas préparer sa réflexion pour le moment. Réessaie avec une connexion disponible.'); }
    finally { setChatBusy(false); }
  };

  const exportLifeBook = async () => {
    if (!entries.length) { Alert.alert('Livre de vie', 'Ajoute au moins une page à ton journal avant de créer ton livre.'); return; }
    try {
      const ordered = [...entries].sort((a, b) => parseDiaryDate(a.date) - parseDiaryDate(b.date));
      const chapters = ordered.map((entry, index) => `<section class="chapter"><div class="chapter-no">SOUVENIR ${index + 1}</div><h2>${escapeHtml(entry.title || 'Mon journal')}</h2><div class="date">${escapeHtml(entry.date || '')}</div><p>${escapeHtml(entry.text || '').replace(/\n/g, '<br>')}</p>${entry.location?.label ? `<div class="place">Lieu : ${escapeHtml(entry.location.label)}</div>` : ''}<div class="media">${(entry.attachments || []).length ? `${entry.attachments.length} pièce(s) jointe(s) conservée(s) dans l’application` : ''}</div></section>`).join('');
      const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>body{font-family:Georgia,serif;color:#513442;padding:34px;line-height:1.65}h1{font-size:34px;color:#7D4059;text-align:center;margin-top:30vh}.subtitle{text-align:center;color:#987080}.chapter{page-break-before:always;margin-top:20px}.chapter-no{font:700 10px Arial;letter-spacing:2px;color:#B36F8C}h2{font-size:25px;color:#7D4059;margin-bottom:4px}.date{font:12px Arial;color:#A98796;margin-bottom:22px}p{font-size:14px;white-space:normal}.place,.media{font:11px Arial;color:#987080;margin-top:20px}footer{position:fixed;bottom:0;text-align:center;width:100%;font:10px Arial;color:#A98796}</style></head><body><h1>Mon livre de vie</h1><p class="subtitle">Mes souvenirs, mes pensées et mon chemin</p>${chapters}<footer>HANI’S DIARY · Mon histoire, page après page</footer></body></html>`;
      const file = await Print.printToFileAsync({ html, base64: false });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', dialogTitle: 'Partager mon livre de vie' });
      else Alert.alert('PDF créé', `Le fichier a été créé : ${file.uri}`);
    } catch (error) { Alert.alert('Création impossible', 'HANI’S DIARY n’a pas pu créer le PDF. Vérifie l’espace disponible et réessaie.'); }
  };

  const renderTimeline = () => {
    const events = [
      ...entries.map(item => ({ id: 'entry-' + item.id, date: item.date, title: item.title || 'Page de journal', detail: item.text || 'Souvenir enregistré', icon: '📖', kind: 'Journal' })),
      ...moodHistory.map(item => ({ id: 'mood-' + item.id, date: item.date, title: `Humeur : ${item.mood || 'Notée'}`, detail: 'Un moment où tu as pris le temps d’écouter ton ressenti.', icon: item.emoji || '💗', kind: 'Humeur' })),
      ...goals.map(item => ({ id: 'goal-' + item.id, date: item.date, title: item.text, detail: item.done ? 'Objectif accompli' : 'Objectif en cours', icon: item.done ? '🏆' : '🌱', kind: 'Objectif' })),
      ...letters.map(item => ({ id: 'letter-' + item.id, date: item.date, title: item.title || 'Lettre', detail: item.text || 'Lettre conservée', icon: '💌', kind: 'Lettre' }))
    ].sort((a, b) => parseDiaryDate(b.date) - parseDiaryDate(a.date));
    return <View style={styles.page}><Header subtitle="Les étapes de ton histoire, dans l’ordre du temps." /><ScrollView contentContainerStyle={styles.content}><View style={styles.welcome}><Text style={styles.welcomeTitle}>La chronologie de ta vie</Text><Text style={styles.body}>Tes pages, tes humeurs, tes objectifs et tes lettres réunis en un seul fil. Les événements restent privés sur cet appareil.</Text></View><Text style={styles.sectionTitle}>{events.length} moment(s) conservé(s)</Text>{events.length ? events.map(event => <View key={event.id} style={styles.timelineCard}><View style={styles.timelineRail}><Text style={styles.timelineIcon}>{event.icon}</Text><View style={styles.timelineLine} /></View><View style={{flex:1}}><Text style={styles.category}>{event.kind.toUpperCase()} · {event.date || 'Date inconnue'}</Text><Text style={styles.cardTitle}>{event.title}</Text><Text style={styles.body} numberOfLines={4}>{event.detail}</Text></View></View>) : <Text style={styles.empty}>Tes moments importants apparaîtront ici au fil de tes pages, humeurs et objectifs.</Text>}</ScrollView></View>;
  };

  const renderLifeBook = () => <View style={styles.page}><Header subtitle="Un livre personnel à partir de tes pages de journal." /><ScrollView contentContainerStyle={styles.content}><View style={styles.welcome}><Text style={styles.welcomeTitle}>Mon livre de vie 📚</Text><Text style={styles.body}>Rassemble tes écrits dans un PDF organisé du plus ancien au plus récent. Les photos et vidéos restent dans la galerie de l’application ; le PDF inclut tes textes, dates, lieux et le nombre de pièces jointes associées.</Text></View><View style={styles.dashboardPanel}><Text style={styles.dashboardNumber}>{entries.length}</Text><Text style={styles.dashboardLabel}>Pages qui composeront ton livre</Text><Text style={styles.dashboardHint}>Les textes, dates et lieux associés seront inclus.</Text></View><Pressable style={styles.primaryButton} onPress={exportLifeBook}><Text style={styles.primaryText}>Créer et partager mon livre PDF</Text></Pressable></ScrollView></View>;

  const renderMemoryMap = () => {
    const located = entries.filter(item => Number.isFinite(item.location?.latitude) && Number.isFinite(item.location?.longitude));
    const first = located[0]?.location;
    const region = first ? { latitude: first.latitude, longitude: first.longitude, latitudeDelta: 8, longitudeDelta: 8 } : { latitude: 17.57, longitude: -3.99, latitudeDelta: 12, longitudeDelta: 12 };
    const selected = entries.find(item => item.id === mapSelectedEntryId);
    return <View style={styles.page}><Header subtitle="Les lieux associés à tes souvenirs." /><ScrollView contentContainerStyle={styles.content}><View style={styles.welcome}><Text style={styles.welcomeTitle}>La carte de mes souvenirs 🗺️</Text><Text style={styles.body}>Ajoute un lieu à une page de journal. Seules les positions que tu choisis d’enregistrer apparaîtront ici.</Text></View>{located.length > 0 ? <MapView style={styles.memoryMap} initialRegion={region} mapType="none"><UrlTile urlTemplate="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maximumZ={19} />{located.map(item => <Marker key={item.id} coordinate={{ latitude: item.location.latitude, longitude: item.location.longitude }} title={item.title || 'Souvenir'} description={item.location.label} onPress={() => setMapSelectedEntryId(item.id)} />)}</MapView> : <Text style={styles.empty}>Aucun souvenir géolocalisé pour le moment. Dans le Journal, ajoute un lieu ou utilise le bouton « Ma position actuelle ».</Text>}{selected && <View style={styles.entryCard}><Text style={styles.category}>SOUVENIR SÉLECTIONNÉ</Text><Text style={styles.cardTitle}>{selected.title || 'Souvenir'}</Text><Text style={styles.body}>{selected.location?.label}</Text><Text style={styles.entryDate}>{selected.date}</Text></View>}<Text style={styles.sectionTitle}>Lieux enregistrés ({entries.filter(item => item.location?.label).length})</Text>{entries.filter(item => item.location?.label).map(item => <Pressable key={item.id} style={styles.storyCard} onPress={() => setMapSelectedEntryId(item.id)}><Text style={styles.quickIcon}>📍</Text><View style={{flex:1}}><Text style={styles.cardTitle}>{item.title || 'Souvenir'}</Text><Text style={styles.body}>{item.location.label}</Text><Text style={styles.entryDate}>{item.date}</Text></View></Pressable>)}</ScrollView></View>;
  };

  const saveHaniMemory = async () => {
    try {
      const cleanMemory = memoryDraft.trim().slice(0, 5000);
      await AsyncStorage.setItem('hani_ai_personal_memory', cleanMemory);
      setHaniMemory(cleanMemory);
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
      }}
    ]);
  };

  const startNewConversation = async () => {
    if (chatBusy) return;
    try {
      if (voiceListening) ExpoSpeechRecognitionModule.stop();
      await stopHaniSpeech();
      const previousMessages = chatMessages.filter(item => item.id !== 'welcome');
      let nextSessions = chatSessions;
      if (previousMessages.length) {
        const firstUserMessage = previousMessages.find(item => item.role === 'user');
        const session = {
          id: String(Date.now()),
          title: (firstUserMessage?.text || 'Conversation sans titre').slice(0, 54),
          date: new Date().toLocaleString('fr-FR'),
          messages: previousMessages.slice(-60)
        };
        nextSessions = [session, ...chatSessions.filter(item => item.id !== session.id)].slice(0, 30);
        setChatSessions(nextSessions);
        await AsyncStorage.setItem('hani_ai_saved_conversations', JSON.stringify(nextSessions));
      }
      await AsyncStorage.removeItem('hani_ai_chat_history');
      setChatMessages([{ id: 'welcome', role: 'assistant', text: 'Bonjour 💗 Je suis HANI AI. Tu peux me parler de tes idées, de tes journées ou me poser tes questions.' }]);
      setChatDraft('');
      setChatError('');
      setVoiceFinalTranscript('');
      setChatHistoryVisible(false);
      setDrawerVisible(false);
      if (continuousConversationRef.current) setTimeout(() => startVoiceRecognition(), 450);
    } catch (error) {
      Alert.alert('Nouvelle conversation', 'Impossible de démarrer une nouvelle conversation. Réessaie.');
    }
  };

  const openSavedConversation = async (session) => {
    if (!session || chatBusy) return;
    try {
      const currentMessages = chatMessages.filter(item => item.id !== 'welcome');
      let nextSessions = chatSessions.filter(item => item.id !== session.id);
      if (currentMessages.length) {
        const firstUserMessage = currentMessages.find(item => item.role === 'user');
        nextSessions = [{
          id: String(Date.now()),
          title: (firstUserMessage?.text || 'Conversation sans titre').slice(0, 54),
          date: new Date().toLocaleString('fr-FR'),
          messages: currentMessages.slice(-60)
        }, ...nextSessions].slice(0, 30);
      }
      await AsyncStorage.setItem('hani_ai_saved_conversations', JSON.stringify(nextSessions));
      await AsyncStorage.setItem('hani_ai_chat_history', JSON.stringify(session.messages || []));
      setChatSessions(nextSessions);
      setChatMessages([{ id: 'welcome', role: 'assistant', text: 'Bonjour 💗 Nous reprenons notre conversation.' }, ...(session.messages || []).slice(-60)]);
      setChatDraft('');
      setChatError('');
      setChatHistoryVisible(false);
      setDrawerVisible(false);
      if (voiceListening) ExpoSpeechRecognitionModule.stop();
      await stopHaniSpeech();
    } catch (error) {
      Alert.alert('Historique', 'Impossible d’ouvrir cette conversation.');
    }
  };

  const clearHaniChat = async () => {
    Alert.alert('Effacer la conversation ?', 'L’historique des échanges avec HANI AI sera supprimé de ce téléphone.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Effacer', style: 'destructive', onPress: async () => {
        await AsyncStorage.removeItem('hani_ai_chat_history');
        setChatMessages([{ id: 'welcome', role: 'assistant', text: 'Bonjour 💗 Je suis HANI AI. Tu peux me parler de tes idées, de tes journées ou me poser tes questions.' }]);
      }}
    ]);
  };

  const updateVoiceSettings = async (patch) => {
    const next = { ...voiceSettings, ...patch };
    setVoiceSettings(next);
    try { await AsyncStorage.setItem('hani_ai_voice_settings', JSON.stringify(next)); }
    catch (error) { Alert.alert('Studio vocal', 'Impossible d’enregistrer ce réglage sur ce téléphone.'); }
  };

  const openVoiceStudio = async () => {
    setDrawerVisible(false);
    setVoiceStudioVisible(true);
    try {
      const voices = await Speech.getAvailableVoicesAsync();
      setAvailableSpeechVoices(Array.isArray(voices) ? voices : []);
    } catch (error) {
      setAvailableSpeechVoices([]);
    }
  };

  const previewHaniVoice = async () => {
    try {
      await Speech.stop();
      Speech.speak('Bonjour, je suis HANI. Voici ma voix actuelle. Tu peux modifier mon timbre, mon rythme et ma manière de te répondre.', {
        language: voiceSettings.language || 'fr-FR',
        voice: voiceSettings.voice || undefined,
        rate: voiceSettings.rate,
        pitch: voiceSettings.pitch
      });
    } catch (error) { Alert.alert('Studio vocal', 'La prévisualisation vocale est indisponible.'); }
  };

  const stopHaniSpeech = async () => {
    try { await Speech.stop(); } catch (error) {}
    setSpeakingMessageId(null);
  };

  const speakHaniReply = async (text, messageId) => {
    const cleanText = String(text || '').trim();
    if (!cleanText) return;
    try {
      if (speakingMessageId === messageId) {
        await stopHaniSpeech();
        return;
      }
      await Speech.stop();
      setSpeakingMessageId(messageId);
      Speech.speak(cleanText, {
        language: voiceSettings.language || 'fr-FR',
        voice: voiceSettings.voice || undefined,
        rate: voiceSettings.rate,
        pitch: voiceSettings.pitch,
        onDone: () => {
          setSpeakingMessageId(null);
          if (continuousConversationRef.current) {
            setTimeout(() => {
              if (continuousConversationRef.current) startVoiceRecognition();
            }, 450);
          }
        },
        onStopped: () => setSpeakingMessageId(null),
        onError: () => setSpeakingMessageId(null)
      });
    } catch (error) {
      setSpeakingMessageId(null);
      Alert.alert('Voix de HANI', 'La lecture vocale est indisponible sur cet appareil.');
    }
  };


  const persistMusicPlaylist = async (next) => {
    setMusicPlaylist(next);
    try { await AsyncStorage.setItem('hani_ai_music_playlist', JSON.stringify(next)); }
    catch (error) { Alert.alert('Playlist', 'Impossible de conserver la playlist sur cet appareil.'); }
  };
  const importMusicFiles = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['audio/*'], multiple: true, copyToCacheDirectory: true });
      if (result.canceled || !result.assets?.length) return;
      const directory = FileSystem.documentDirectory + 'hani-music/';
      const info = await FileSystem.getInfoAsync(directory);
      if (!info.exists) await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
      const added = [];
      for (const asset of result.assets) {
        if (!asset.uri) continue;
        const safeName = String(asset.name || 'musique-audio').replace(/[^a-zA-Z0-9._-]/g, '_');
        const destination = directory + Date.now() + '-' + added.length + '-' + safeName;
        await FileSystem.copyAsync({ from: asset.uri, to: destination });
        added.push({ id: String(Date.now()) + '-' + added.length, title: asset.name || 'Chanson sans titre', uri: destination });
      }
      if (added.length) {
        await persistMusicPlaylist([...musicPlaylist, ...added]);
        Alert.alert('Playlist mise à jour', added.length + ' chanson(s) ajoutée(s) à ta playlist locale.');
      }
    } catch (error) {
      Alert.alert('Importation impossible', 'Sélectionne des fichiers audio accessibles sur ton téléphone, puis réessaie.');
    }
  };
  const stopLocalMusic = async () => {
    try {
      if (audioPlaybackRef.current) {
        const player = audioPlaybackRef.current;
        audioPlaybackRef.current = null;
        player.setOnPlaybackStatusUpdate(null);
        await player.stopAsync().catch(() => {});
        await player.unloadAsync().catch(() => {});
      }
    } catch (error) {}
    setPlayingAudioId(null);
  };
  const getAvailableMusicPlaylist = async () => {
    if (musicPlaylist.length) return musicPlaylist;
    try {
      const raw = await AsyncStorage.getItem('hani_ai_music_playlist');
      const saved = raw ? JSON.parse(raw) : [];
      const valid = Array.isArray(saved) ? saved.filter(item => item?.uri && item?.id) : [];
      if (valid.length) setMusicPlaylist(valid);
      return valid;
    } catch (error) {
      return [];
    }
  };
  const playMusicAt = async (index, playlistOverride = musicPlaylist) => {
    const playlist = playlistOverride;
    if (!playlist.length) {
      Alert.alert('Playlist vide', 'Ajoute d’abord des chansons depuis les fichiers audio de ton téléphone.');
      return false;
    }
    const safeIndex = ((index % playlist.length) + playlist.length) % playlist.length;
    const track = playlist[safeIndex];
    try {
      await stopLocalMusic();
      const created = await Audio.Sound.createAsync({ uri: track.uri }, { shouldPlay: true, volume: 1 }, status => {
        if (!status.isLoaded || !status.didJustFinish) return;
        if (musicRepeatRef.current) playMusicAt(musicIndexRef.current, playlist);
        else if (musicShuffleRef.current && playlist.length > 1) {
          let next = musicIndexRef.current;
          while (next === musicIndexRef.current) next = Math.floor(Math.random() * playlist.length);
          playMusicAt(next, playlist);
        } else if (musicIndexRef.current < playlist.length - 1) playMusicAt(musicIndexRef.current + 1, playlist);
        else setPlayingAudioId(null);
      });
      audioPlaybackRef.current = created.sound;
      musicIndexRef.current = safeIndex;
      setMusicCurrentIndex(safeIndex);
      setPlayingAudioId(track.id);
      return true;
    } catch (error) {
      audioPlaybackRef.current = null;
      setPlayingAudioId(null);
      Alert.alert('Lecture impossible', 'Ce fichier audio ne peut pas être lu. Essaie un autre format audio.');
      return false;
    }
  };
  const toggleLocalMusic = async () => {
    try {
      if (!audioPlaybackRef.current) { await playMusicAt(musicCurrentIndex >= 0 ? musicCurrentIndex : 0); return; }
      const status = await audioPlaybackRef.current.getStatusAsync();
      if (status.isLoaded && status.isPlaying) await audioPlaybackRef.current.pauseAsync();
      else await audioPlaybackRef.current.playAsync();
    } catch (error) { Alert.alert('Lecteur musical', 'La lecture ne peut pas être modifiée pour le moment.'); }
  };
  const skipMusic = async direction => {
    if (!musicPlaylist.length) return;
    await playMusicAt(musicCurrentIndex < 0 ? 0 : musicCurrentIndex + direction);
  };
  const removeMusicTrack = async track => {
    if (playingAudioId === track.id) await stopLocalMusic();
    const next = musicPlaylist.filter(item => item.id !== track.id);
    await persistMusicPlaylist(next);
    if (!next.length) { setMusicCurrentIndex(-1); musicIndexRef.current = -1; }
    else if (musicCurrentIndex >= next.length) { setMusicCurrentIndex(next.length - 1); musicIndexRef.current = next.length - 1; }
  };
  useEffect(() => {
    AsyncStorage.getItem('hani_ai_music_playlist').then(raw => {
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) setMusicPlaylist(parsed.filter(item => item?.uri && item?.id));
    }).catch(() => {});
    return () => {
      const player = audioPlaybackRef.current;
      audioPlaybackRef.current = null;
      if (player) player.unloadAsync().catch(() => {});
    };
  }, []);
  useEffect(() => { musicShuffleRef.current = musicShuffle; }, [musicShuffle]);
  useEffect(() => { musicRepeatRef.current = musicRepeat; }, [musicRepeat]);

  const sendHaniMessage = async (spokenMessage) => {
    const message = (typeof spokenMessage === 'string' ? spokenMessage : chatDraft).trim();
    if (!message || chatBusy || !chatHistoryReady) return;
    const commandHandled = await runHaniVoiceCommand(message);
    if (commandHandled) {
      setChatDraft('');
      return;
    }
    if (/^(?:hani(?:\s+ai)?[,:;\s-]*)?(?:commence\s+une\s+)?nouvelle\s+conversation[.!\s]*$/i.test(message)) {
      await startNewConversation();
      return;
    }
    const userMessage = { id: String(Date.now()), role: 'user', text: message };
    let effectiveMemory = haniMemory;
    const requestedMemory = extractExplicitMemory(message);
    const stableMemory = requestedMemory; // Les préférences ne sont jamais enregistrées sans demande explicite.
    if (stableMemory) {
      const normalized = stableMemory.toLocaleLowerCase().replace(/[.!?]+$/, '');
      const alreadyKnown = haniMemory.split('\n').some(line =>
        line.trim().replace(/^[-•]\s*/, '').toLocaleLowerCase().replace(/[.!?]+$/, '') === normalized
      );
      if (!alreadyKnown) {
        effectiveMemory = [haniMemory.trim(), '• ' + stableMemory].filter(Boolean).join('\n').slice(-5000);
        setHaniMemory(effectiveMemory);
        AsyncStorage.setItem('hani_ai_personal_memory', effectiveMemory).catch(() => {});
      }
    }
    const updated = [...chatMessages, userMessage];
    setChatMessages(updated);
    try { await AsyncStorage.setItem('hani_ai_chat_history', JSON.stringify(updated.filter(item => item.id !== 'welcome').slice(-60))); } catch (error) {}
    setChatDraft('');
    setChatError('');
    setChatBusy(true);
    try {
      const conversation = updated.filter(item => item.id !== 'welcome').slice(-24);
      const model = await getHaniModel();
      // Gemini requires a clean conversation history. Failed sends can leave
      // user-only messages in local history, so keep only completed user/assistant pairs.
      const history = [];
      let pendingUserMessage = null;
      for (const item of conversation.slice(0, -1)) {
        const text = typeof item.text === 'string' ? item.text.trim() : '';
        if (!text) continue;
        if (item.role === 'user') {
          pendingUserMessage = text;
        } else if (item.role === 'assistant' && pendingUserMessage) {
          history.push(
            { role: 'user', parts: [{ text: pendingUserMessage }] },
            { role: 'model', parts: [{ text }] }
          );
          pendingUserMessage = null;
        }
      }
      const chat = model.startChat({ history });
      const memoryContext = effectiveMemory.trim()
        ? 'MÉMOIRE PERSONNELLE LOCALE — informations que l’utilisatrice a choisi de faire retenir. Utilise-les seulement lorsqu’elles sont pertinentes, ne les récite pas inutilement et ne prétends pas connaître ce qui n’y figure pas :\n' + effectiveMemory.trim() + '\n\n'
        : '';
      const diaryContext = useDiaryContext
        ? 'EXTRAITS DU JOURNAL QUE L’UTILISATRICE A AUTORISÉ À UTILISER POUR CET ÉCHANGE :\n' + entries.slice(0, 5).map(item => (item.date || '') + ' — ' + (item.title || 'Souvenir') + ' : ' + (item.text || '').slice(0, 700)).join('\n') + '\n\n'
        : '';
      const toneInstructions = {
        douce: 'Ton de réponse : doux, chaleureux, délicat et rassurant, sans être excessivement affectueux.',
        professionnelle: 'Ton de réponse : professionnel, clair, précis et respectueux.',
        joyeuse: 'Ton de réponse : positif, vivant, encourageant et naturellement enthousiaste.',
        mysterieuse: 'Ton de réponse : calme, imagé et légèrement cinématographique, sans devenir obscur.',
        directe: 'Ton de réponse : direct, concis et pratique, sans détour inutile.'
      };
      const toneContext = 'PERSONNALITÉ VOCALE ET STYLE DE HANI : ' + (toneInstructions[voiceSettings.tone] || toneInstructions.douce) + ' Adapte uniquement la formulation, jamais les faits ni la fiabilité.\n\n';
      const result = await chat.sendMessage(toneContext + memoryContext + diaryContext + message);
      const reply = cleanHaniReply(result.response.text());
      if (!reply || typeof reply !== 'string') throw new Error('Réponse invalide de Gemini.');
      const replyId = String(Date.now()) + '-ai';
      const nextMessages = [...updated, { id: replyId, role: 'assistant', text: reply }].slice(-61);
      const savedHistory = nextMessages.filter(item => item.id !== 'welcome').slice(-60);
      setChatMessages(nextMessages);
      AsyncStorage.setItem('hani_ai_chat_history', JSON.stringify(savedHistory)).catch(() => {});
      if (autoSpeak) speakHaniReply(reply, replyId);
      else if (continuousConversationRef.current) startVoiceRecognition();
    } catch (error) {
      console.warn('HANI AI indisponible :', error?.code || 'sans code');
      setChatError('HANI AI est indisponible. Réessaie dans un instant.');
    } finally {
      setChatBusy(false);
    }
  };

  const runHaniVoiceCommand = async (spokenText) => {
    const command = String(spokenText || '').trim();
    const normalized = command.toLocaleLowerCase('fr-FR').normalize('NFD').replace(new RegExp('[' + String.fromCharCode(768) + '-' + String.fromCharCode(879) + ']', 'g'), '').replace(/[’']/g, ' ').replace(/[.!?]+$/g, '').trim();
    const confirmReply = (message) => {
      const stamp = String(Date.now());
      const userItem = { id: stamp + '-command-user', role: 'user', text: command };
      const assistantItem = { id: stamp + '-command', role: 'assistant', text: message };
      const nextMessages = [...chatMessages, userItem, assistantItem].slice(-61);
      setChatMessages(nextMessages);
      AsyncStorage.setItem('hani_ai_chat_history', JSON.stringify(nextMessages.filter(item => item.id !== 'welcome').slice(-60))).catch(() => {});
      if (autoSpeak) speakHaniReply(message, assistantItem.id);
    };

    // Réglages vocaux et styles : commandes exécutées localement, sans appel à Gemini.
    const toneCommands = [
      { pattern: /^(?:parle|sois) (?:plus )?(?:doucement|douce)$|^adopte un ton doux$/, tone: 'douce', label: 'doux et chaleureux' },
      { pattern: /^(?:adopte|prends) un ton professionnel$|^parle professionnellement$/, tone: 'professionnelle', label: 'professionnel' },
      { pattern: /^(?:sois|parle de maniere) joyeuse$|^prends un ton joyeux$/, tone: 'joyeuse', label: 'joyeux et encourageant' },
      { pattern: /^(?:prends|adopte) un ton mysterieux$|^parle comme au cinema$/, tone: 'mysterieuse', label: 'mystérieux et cinématographique' },
      { pattern: /^(?:sois|parle de maniere) directe$|^reponse concise$/, tone: 'directe', label: 'direct et concis' },
      { pattern: /^(?:reviens|retourne) (?:a|au) (?:ton )?(?:ton )?ton normal$|^voix normale$/, tone: 'douce', label: 'normal et doux' }
    ];
    const requestedTone = toneCommands.find(item => item.pattern.test(normalized));
    if (requestedTone) {
      await updateVoiceSettings({ tone: requestedTone.tone });
      confirmReply('D’accord. J’adopte désormais un ton ' + requestedTone.label + '.');
      return true;
    }
    if (/^(?:parle|mets ta voix) (?:plus )?(?:lentement|doucement)$/.test(normalized)) {
      await updateVoiceSettings({ rate: Math.max(0.65, Number((voiceSettings.rate - 0.12).toFixed(2))) });
      confirmReply('Je ralentis mon débit vocal.');
      return true;
    }
    if (/^(?:parle|mets ta voix) (?:plus )?(?:vite|rapidement)$/.test(normalized)) {
      await updateVoiceSettings({ rate: Math.min(1.35, Number((voiceSettings.rate + 0.12).toFixed(2))) });
      confirmReply('J’accélère légèrement mon débit vocal.');
      return true;
    }
    if (/^(?:ouvre|affiche|montre)(?: moi)? (?:le )?(?:studio vocal|les reglages vocaux|les parametres vocaux)$/.test(normalized)) {
      openVoiceStudio();
      confirmReply('J’ouvre mon Studio vocal. Tu pourras choisir une voix disponible sur ce téléphone.');
      return true;
    }
    if (/^(?:voix|parle) (?:masculine|d homme)$/.test(normalized)) {
      const match = availableSpeechVoices.find(item => /male|homme|masculin/i.test([item.name, item.identifier].join(' ')) && (!item.language || item.language.toLowerCase().startsWith('fr')));
      if (match) { await updateVoiceSettings({ voice: match.identifier, language: match.language || 'fr-FR' }); confirmReply('J’ai sélectionné la voix masculine disponible : ' + match.name + '.'); }
      else { confirmReply('Je ne trouve pas de voix masculine française installée. Ouvre le Studio vocal pour voir les voix disponibles sur ton téléphone.'); openVoiceStudio(); }
      return true;
    }
    if (/^(?:voix|parle) (?:feminine|de femme)$/.test(normalized)) {
      const match = availableSpeechVoices.find(item => /female|femme|feminin/i.test([item.name, item.identifier].join(' ')) && (!item.language || item.language.toLowerCase().startsWith('fr')));
      if (match) { await updateVoiceSettings({ voice: match.identifier, language: match.language || 'fr-FR' }); confirmReply('J’ai sélectionné la voix féminine disponible : ' + match.name + '.'); }
      else { confirmReply('Je ne trouve pas de voix féminine française identifiée sur ce téléphone. Ouvre le Studio vocal pour choisir parmi les voix installées.'); openVoiceStudio(); }
      return true;
    }

    // Mémoire personnelle : consultation et oubli à la demande, sans envoyer ces commandes à Gemini.
    if (/^(?:qu est ce que tu sais de moi|que sais tu de moi|qu est ce que tu as retenu|montre|affiche|lis|consulte) (?:sur moi|ma memoire|tes souvenirs sur moi)?$/.test(normalized) ||
        /^(?:montre|affiche|consulte) ma memoire$/.test(normalized)) {
      const facts = haniMemory.split('\\n').map(line => line.replace(/^\\s*[-•]\\s*/, '').trim()).filter(Boolean);
      confirmReply(facts.length
        ? 'Voici ce que j’ai mémorisé à ta demande :\\n' + facts.map((fact, index) => (index + 1) + '. ' + fact).join('\\n')
        : 'Ma mémoire personnelle est encore vide. Tu peux me dire « Souviens-toi que… » pour y ajouter une information.');
      return true;
    }
    const forgetMatch = normalized.match(/^(?:oublie|efface de ta memoire|supprime de ta memoire|retire de ta memoire) (?:que )?(.+)$/);
    if (forgetMatch) {
      const query = forgetMatch[1].trim();
      const before = haniMemory.split('\\n').filter(Boolean);
      const remaining = before.filter(line => !line.toLocaleLowerCase('fr-FR').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').includes(query));
      if (remaining.length === before.length) {
        confirmReply('Je n’ai trouvé aucun souvenir correspondant à « ' + query + ' ». Tu peux consulter ma mémoire pour vérifier les informations enregistrées.');
      } else {
        const nextMemory = remaining.join('\\n').slice(-5000);
        try {
          await AsyncStorage.setItem('hani_ai_personal_memory', nextMemory);
          setHaniMemory(nextMemory);
          setMemoryDraft(nextMemory);
          confirmReply('C’est fait : j’ai retiré de ma mémoire le souvenir correspondant à « ' + query + ' ».');
        } catch (error) {
          confirmReply('Je n’ai pas pu modifier la mémoire sur cet appareil. Réessaie.');
        }
      }
      return true;
    }
    if (/^(?:efface|supprime|vide) toute ma memoire$/.test(normalized)) {
      Alert.alert('Effacer toute la mémoire ?', 'Cette action supprimera les informations personnelles mémorisées localement par HANI AI. Elle ne supprimera pas les conversations archivées.', [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Effacer', style: 'destructive', onPress: async () => {
          try {
            await AsyncStorage.removeItem('hani_ai_personal_memory');
            setHaniMemory('');
            setMemoryDraft('');
            confirmReply('Toute ma mémoire personnelle locale a été effacée.');
          } catch (error) {
            confirmReply('Je n’ai pas réussi à effacer ma mémoire. Réessaie.');
          }
        }}
      ]);
      return true;
    }

    // Actions Android explicites : ouverture d'applications et écrans de réglages.
    const openExternalDestination = async (label, urls) => {
      for (const url of urls) {
        try {
          await Linking.openURL(url);
          confirmReply("J’ouvre " + label + ".");
          return true;
        } catch (error) {
          // Essayer le lien de secours suivant.
        }
      }
      confirmReply("Je n’ai pas réussi à ouvrir " + label + ". Vérifie que l’application est installée.");
      return true;
    };

    // Lampe torche : CameraView garde une session caméra discrète uniquement pendant l’éclairage.
    if (/^(?:allume|allumer|active|activer|mets|met|mettre|demarre|demarrer) (?:la )?(?:lampe torche|torche|flash)$/.test(normalized)) {
      try {
        const permission = cameraPermission?.granted ? cameraPermission : await requestCameraPermission();
        if (!permission?.granted) {
          confirmReply("J’ai besoin de l’autorisation caméra pour allumer la lampe torche. Autorise-la dans Android puis réessaie.");
          return true;
        }
        setTorchEnabled(true);
        confirmReply("J’allume la lampe torche.");
      } catch (error) {
        confirmReply("Je n’ai pas pu activer la lampe torche. Vérifie l’autorisation caméra.");
      }
      return true;
    }
    if (/^(?:eteins|eteindre|desactive|desactiver|arrete|arreter|coupe|couper) (?:la )?(?:lampe torche|torche|flash)$/.test(normalized)) {
      setTorchEnabled(false);
      confirmReply("J’éteins la lampe torche.");
      return true;
    }

    // Commandes de la playlist locale : HANI recharge les titres sauvegardés à la demande.
    if (/^(?:ouvre|affiche|montre|gere) (?:ma )?(?:playlist|mes chansons|ma musique)$/.test(normalized)) {
      const available = await getAvailableMusicPlaylist();
      setMusicModalVisible(true);
      confirmReply(available.length ? 'J’ouvre ta playlist. J’ai retrouvé ' + available.length + ' chanson(s).' : 'Ta playlist est vide. Importe tes chansons une première fois.');
      return true;
    }
    if (/^(?:ajoute|importer|importe|selectionne|selectionner) (?:des )?(?:chansons|musiques|fichiers audio)(?: a ma playlist| dans ma playlist)?$/.test(normalized)) {
      setMusicModalVisible(true); importMusicFiles(); confirmReply('Choisis les chansons stockées sur ton téléphone pour les ajouter à ta playlist.'); return true;
    }
    if (/^(?:joue|lance|demarre) (?:ma )?(?:playlist|mes chansons|ma musique)$/.test(normalized)) {
      const available = await getAvailableMusicPlaylist();
      if (!available.length) confirmReply('Ta playlist est vide. Importe tes chansons une seule fois depuis ton téléphone.');
      else if (await playMusicAt(musicCurrentIndex >= 0 ? musicCurrentIndex : 0, available)) confirmReply('Je lance ta playlist musicale locale.');
      return true;
    }
    if (/^(?:joue|lance|demarre) (?:moi )?(?:une chanson|un morceau)(?: au hasard| aleatoire| de ma playlist)?$/.test(normalized)) {
      const available = await getAvailableMusicPlaylist();
      if (!available.length) confirmReply('Je ne trouve aucune chanson dans ta playlist. Importe tes morceaux une première fois.');
      else {
        const index = available.length === 1 ? 0 : Math.floor(Math.random() * available.length);
        if (await playMusicAt(index, available)) confirmReply('Je lance ' + available[index].title + ' depuis ta playlist.');
      }
      return true;
    }
    if (/^(?:mets|met|mettre)? ?(?:en pause|pause)(?: la musique| la chanson| ma playlist)?$/.test(normalized)) {
      if (audioPlaybackRef.current) { try { await audioPlaybackRef.current.pauseAsync(); confirmReply('Je mets ta musique en pause.'); } catch (error) { confirmReply('Je ne peux pas mettre en pause cette chanson.'); } }
      else confirmReply('Aucune chanson locale n’est en cours de lecture.');
      return true;
    }
    if (/^(?:reprends|reprendre|continue|relance)(?: la musique| la chanson| ma playlist| la lecture)?$/.test(normalized)) {
      if (audioPlaybackRef.current) { try { await audioPlaybackRef.current.playAsync(); confirmReply('Je reprends ta musique.'); } catch (error) { confirmReply('Je ne peux pas reprendre cette chanson.'); } }
      else {
        const available = await getAvailableMusicPlaylist();
        if (available.length && await playMusicAt(musicCurrentIndex >= 0 ? musicCurrentIndex : 0, available)) confirmReply('Je reprends ta playlist.');
        else confirmReply('Ta playlist est vide. Importe d’abord tes chansons.');
      }
      return true;
    }
    if (/^(?:chanson suivante|morceau suivant|piste suivante|suivant)$/.test(normalized)) {
      const available = await getAvailableMusicPlaylist();
      if (available.length) { await playMusicAt(musicCurrentIndex < 0 ? 0 : musicCurrentIndex + 1, available); confirmReply('Je passe à la chanson suivante.'); }
      else confirmReply('Ta playlist est vide.');
      return true;
    }
    if (/^(?:chanson precedente|morceau precedent|piste precedente|precedent)$/.test(normalized)) {
      const available = await getAvailableMusicPlaylist();
      if (available.length) { await playMusicAt(musicCurrentIndex < 0 ? 0 : musicCurrentIndex - 1, available); confirmReply('Je reviens à la chanson précédente.'); }
      else confirmReply('Ta playlist est vide.');
      return true;
    }
    if (/^(?:lecture aleatoire|active le mode aleatoire|desactive le mode aleatoire)$/.test(normalized)) {
      const next = !musicShuffleRef.current; musicShuffleRef.current = next; setMusicShuffle(next);
      confirmReply(next ? 'La lecture aléatoire est activée.' : 'La lecture aléatoire est désactivée.'); return true;
    }
    if (/^(?:repete la chanson|active la repetition|desactive la repetition)$/.test(normalized)) {
      const next = !musicRepeatRef.current; musicRepeatRef.current = next; setMusicRepeat(next);
      confirmReply(next ? 'La répétition est activée.' : 'La répétition est désactivée.'); return true;
    }
    const musicMatch = normalized.match(/^(?:joue|lance|mets) (?:la chanson )?(.+)$/);
    if (musicMatch && !/^(?:ma playlist|la musique|une chanson|un morceau|la chanson)$/.test(musicMatch[1])) {
      const query = musicMatch[1].trim();
      const available = await getAvailableMusicPlaylist();
      const index = available.findIndex(item => item.title.toLocaleLowerCase('fr-FR').includes(query));
      if (index >= 0 && await playMusicAt(index, available)) confirmReply('Je lance ' + available[index].title + '.');
      else confirmReply('Je ne trouve pas « ' + query + ' » dans ta playlist locale. Vérifie le nom ou importe le fichier audio.');
      return true;
    }

    const deviceAppMatch = normalized.match(/^(?:ouvre|ouvrir|lance|lancer|demarre|demarrer|va sur|ouvre moi|lance moi) (?:l application |l appli |application |appli |le |la |l )?(whatsapp|what s app|youtube|facebook|instagram|chrome|navigateur|telephone|appareil photo|camera|galerie du telephone|messages|sms|cartes|google maps|telegram|tiktok|gmail|google|play store|spotify|chatgpt|drive|google drive|calendrier|agenda|contacts|horloge|calculatrice|wattpad)$/);
    if (deviceAppMatch) {
      const target = deviceAppMatch[1];
      if (target === 'appareil photo' || target === 'camera') {
        try {
          const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85 });
          confirmReply(result.canceled ? "La caméra est refermée. Aucune photo n’a été ajoutée." : "La caméra est ouverte. Tu peux retrouver la photo dans la galerie de ton téléphone.");
        } catch (error) {
          confirmReply("Je ne peux pas ouvrir la caméra. Vérifie son autorisation dans les paramètres Android.");
        }
        return true;
      }
      if (target === 'galerie du telephone') {
        try {
          const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.85 });
          confirmReply(result.canceled ? "Tu as refermé la galerie sans sélectionner de média." : "Ta galerie est ouverte. Le média sélectionné reste à confirmer dans l’application.");
        } catch (error) {
          confirmReply("Je ne peux pas ouvrir la galerie. Vérifie les autorisations de HANI’S DIARY.");
        }
        return true;
      }
      const destinations = {
        'whatsapp': ['whatsapp://send', 'https://wa.me/'],
        'what s app': ['whatsapp://send', 'https://wa.me/'],
        'youtube': ['vnd.youtube://', 'https://www.youtube.com/'],
        'facebook': ['fb://', 'https://www.facebook.com/'],
        'instagram': ['instagram://app', 'https://www.instagram.com/'],
        'chrome': ['googlechrome://', 'https://www.google.com/chrome/'],
        'navigateur': ['https://www.google.com/'],
        'telephone': ['tel:'],
        'messages': ['sms:'],
        'sms': ['sms:'],
        'cartes': ['geo:0,0?q=', 'https://maps.google.com/'],
        'google maps': ['geo:0,0?q=', 'https://maps.google.com/'],
        'telegram': ['tg://resolve', 'https://t.me/'],
        'tiktok': ['snssdk1233://', 'https://www.tiktok.com/'],
        'gmail': ['googlegmail://', 'mailto:'],
        'google': ['google://', 'https://www.google.com/'],
        'play store': ['market://', 'https://play.google.com/store'],
        'spotify': ['spotify://', 'https://open.spotify.com/'],
        'wattpad': ['wattpad://', 'https://www.wattpad.com/'],
        'chatgpt': ['chatgpt://', 'https://chatgpt.com/'],
        'drive': ['googledrive://', 'https://drive.google.com/'],
        'google drive': ['googledrive://', 'https://drive.google.com/'],
        'calendrier': ['content://com.android.calendar/time/', 'https://calendar.google.com/'],
        'agenda': ['content://com.android.calendar/time/', 'https://calendar.google.com/'],
        'contacts': ['content://contacts/people/'],
        'horloge': ['alarm://', 'https://support.google.com/clock/'],
        'calculatrice': ['calculator://', 'https://www.google.com/search?q=calculatrice']
      };
      const labels = { telephone: 'le composeur téléphonique', messages: 'les messages', sms: 'les messages', cartes: 'Google Maps', drive: 'Google Drive', agenda: 'le calendrier' };
      return openExternalDestination(labels[target] || target, destinations[target]);
    }

    const androidSettings = [
      { pattern: /^(?:ouvre|affiche|va dans|montre)(?: moi)? (?:les )?(?:parametres|reglages) (?:du )?(?:wifi|wi fi|reseau|reseaux sans fil)$/, action: 'android.settings.WIFI_SETTINGS', label: 'les réglages Wi-Fi' },
      { pattern: /^(?:ouvre|affiche|va dans|montre)(?: moi)? (?:les )?(?:parametres|reglages) bluetooth$/, action: 'android.settings.BLUETOOTH_SETTINGS', label: 'les réglages Bluetooth' },
      { pattern: /^(?:ouvre|affiche|va dans|montre)(?: moi)? (?:les )?(?:parametres|reglages) (?:de )?localisation$/, action: 'android.settings.LOCATION_SOURCE_SETTINGS', label: 'les réglages de localisation' },
      { pattern: /^(?:ouvre|affiche|va dans|montre)(?: moi)? (?:les )?(?:parametres|reglages) (?:du )?son$/, action: 'android.settings.SOUND_SETTINGS', label: 'les réglages du son' },
      { pattern: /^(?:ouvre|affiche|va dans|montre)(?: moi)? (?:les )?(?:parametres|reglages) (?:de )?l affichage$/, action: 'android.settings.DISPLAY_SETTINGS', label: 'les réglages de l’affichage' },
      { pattern: /^(?:ouvre|affiche|va dans|montre)(?: moi)? (?:les )?(?:parametres|reglages) (?:de )?la batterie$/, action: 'android.settings.BATTERY_SAVER_SETTINGS', label: 'les réglages de la batterie' },
      { pattern: /^(?:ouvre|affiche|va dans|montre)(?: moi)? (?:les )?(?:parametres|reglages) des applications$/, action: 'android.settings.APPLICATION_SETTINGS', label: 'les réglages des applications' }
    ];
    const requestedAndroidSettings = androidSettings.find(item => item.pattern.test(normalized));
    if (requestedAndroidSettings) {
      try {
        await Linking.sendIntent(requestedAndroidSettings.action);
        confirmReply("J’ouvre " + requestedAndroidSettings.label + ". Tu peux effectuer le changement directement dans Android.");
      } catch (error) {
        confirmReply("Android n’a pas permis d’ouvrir " + requestedAndroidSettings.label + " depuis cette version du téléphone.");
      }
      return true;
    }

    if (/^(?:ouvre|affiche|va dans|montre)(?: moi)? (?:les )?(?:parametres|reglages) (?:du telephone|android|systeme)$/.test(normalized)) {
      try {
        await Linking.openSettings();
        confirmReply('J’ouvre les paramètres Android de HANI’S DIARY.');
      } catch (error) {
        confirmReply('Impossible d’ouvrir les paramètres Android depuis cette version.');
      }
      return true;
    }

    const routes = [
      { aliases: ['accueil', 'la page accueil', 'la page d accueil', 'la maison', 'ecran principal', 'page principale', 'retour a l accueil'], tab: 'Accueil', label: 'l’accueil' },
      { aliases: ['journal', 'mon journal', 'ecriture', 'mes ecrits', 'pages du journal'], tab: 'Journal', label: 'ton journal' },
      { aliases: ['galerie', 'ma galerie', 'galerie des souvenirs', 'mes photos', 'mes images', 'photos et souvenirs'], tab: 'Galerie', label: 'ta galerie' },
      { aliases: ['chronologie', 'ma chronologie', 'chronologie de ma vie', 'histoire de ma vie', 'ligne du temps'], tab: 'Chronologie', label: 'ta chronologie' },
      { aliases: ['carte', 'carte des souvenirs', 'ma carte des souvenirs', 'carte de mes souvenirs', 'lieux de mes souvenirs'], tab: 'Carte des souvenirs', label: 'la carte des souvenirs' },
      { aliases: ['livre de vie', 'mon livre de vie', 'livre de ma vie', 'pdf de ma vie'], tab: 'Livre de vie', label: 'ton livre de vie' },
      { aliases: ['hani ai', 'hani', 'assistante', 'assistant', 'discussion avec hani', 'chat hani'], tab: 'HANI AI', label: 'HANI AI' },
      { aliases: ['motivation', 'ma motivation', 'histoires inspirantes', 'histoires de motivation', 'inspiration'], tab: 'Motivation', label: 'tes histoires inspirantes' },
      { aliases: ['humeur', 'mon humeur', 'suivi humeur', 'mes emotions', 'mes émotions'], tab: 'Humeur', label: 'ton espace humeur' },
      { aliases: ['mes reves', 'mes rêves', 'reves', 'rêves', 'mes objectifs', 'objectifs', 'mes projets'], tab: 'Mes rêves', label: 'tes rêves et objectifs' },
      { aliases: ['lettres', 'mes lettres', 'lettres a moi meme', 'lettres à moi-même', 'mes correspondances'], tab: 'Lettres', label: 'tes lettres' }
    ];
    const navigationRequest = /^(?:(?:hani(?: ai)?[ ,;:-]*)?(?:ouvre|affiche|montre|va dans|vas dans|emmene moi dans|emmène moi dans|conduis moi dans|conduis-moi dans|dirige moi vers|dirige-moi vers|amene moi a|amène moi à|retourne a|retourne à|reviens a|reviens à|je veux voir|je veux aller dans|accede a|accède à)\s+)(?:mon |ma |mes |le |la |les |l )?(.+)$/;
    const requestedDestination = normalized.match(navigationRequest)?.[1] || (
      /^(?:hani(?: ai)?[ ,;:-]*)?(?:accueil|journal|galerie|chronologie|carte des souvenirs|livre de vie|motivation|humeur|mes reves|mes objectifs|lettres|coffre fort)(?:\s+.*)?$/.test(normalized)
        ? normalized.replace(/^(?:hani(?: ai)?[ ,;:-]*)?/, '').replace(/^(?:mon |ma |mes |le |la |les |l )/, '')
        : ''
    );
    const destination = String(requestedDestination || '').trim().replace(/^(?:mon |ma |mes |le |la |les |l )/, '');
    const route = routes.find(item => item.aliases.some(alias => {
      const cleanAlias = alias.toLocaleLowerCase('fr-FR').normalize('NFD').replace(new RegExp('[' + String.fromCharCode(768) + '-' + String.fromCharCode(879) + ']', 'g'), '').replace(/[’']/g, ' ');
      return cleanAlias === destination || cleanAlias === destination.replace(/[’']/g, ' ');
    }));
    if (route) {
      navigateTo(route.tab);
      confirmReply("Bien sûr, je t’emmène vers " + route.label + '.');
      return true;
    }

    if (/^(?:retour|reviens|page precedente|page précédente|retourne en arriere|retourne en arrière|reviens en arriere|reviens en arrière)$/.test(normalized)) {
      if (tabHistory.length > 0) {
        const previousTab = tabHistory[tabHistory.length - 1];
        setTabHistory(previous => previous.slice(0, -1));
        setTab(previousTab);
        setDrawerVisible(false);
        confirmReply('Je reviens à la page précédente.');
      } else {
        navigateTo('Accueil');
        confirmReply('Tu es revenue à l’accueil.');
      }
      return true;
    }

    if (/^(?:ouvre|affiche|va dans|montre)(?: moi)? (?:le )?coffre fort$/.test(normalized)) {
      openPrivateVault();
      confirmReply('J’ouvre ton coffre-fort privé. Il reste protégé par son code.');
      return true;
    }

    if (/^(?:ouvre|affiche|va dans|montre)(?: moi)? (?:les )?(?:parametres|paramètres|personnalisation|apparence|themes|thèmes)$/.test(normalized)) {
      setDrawerVisible(false);
      setAppearanceModalVisible(true);
      confirmReply('J’ouvre les paramètres d’apparence.');
      return true;
    }

    const journalMatch = command.match(/^(?:hani(?: ai)?[, ]+)?(?:note|ajoute|enregistre) (?:dans )?(?:mon )?(?:journal|une page dans mon journal)\s*[:,-]?\s*(.+)$/i);
    if (journalMatch && journalMatch[1].trim()) {
      const text = journalMatch[1].trim();
      const next = [{ id: String(Date.now()), title: 'Souvenir dicté à HANI', text, attachments: [], date: new Date().toLocaleDateString('fr-FR'), location: null }, ...entries];
      setEntries(next);
      await AsyncStorage.setItem('hanis_diary_entries', JSON.stringify(next));
      confirmReply('C’est enregistré dans ton journal. Tu peux retrouver cette page dans tes souvenirs.');
      return true;
    }

    const goalMatch = command.match(/^(?:hani(?: ai)?[, ]+)?(?:ajoute|crée|cree|note) (?:un )?(?:objectif|rêve|reve)\s*[:,-]?\s*(.+)$/i);
    if (goalMatch && goalMatch[1].trim()) {
      const text = goalMatch[1].trim();
      const next = [{ id: String(Date.now()), text, done: false, date: new Date().toLocaleDateString('fr-FR') }, ...goals];
      setGoals(next);
      await AsyncStorage.setItem('hanis_diary_goals', JSON.stringify(next));
      confirmReply('Ton objectif est ajouté : ' + text);
      return true;
    }

    const moodNames = [
      { words: ['heureuse', 'heureux', 'joyeuse', 'joyeux'], t: 'Heureuse', e: '😊' },
      { words: ['reconnaissante', 'reconnaissant'], t: 'Reconnaissante', e: '🥰' },
      { words: ['paisible', 'calme', 'sereine', 'serein'], t: 'Paisible', e: '😌' },
      { words: ['triste'], t: 'Triste', e: '😔' },
      { words: ['stressee', 'stresse', 'angoissee', 'angoisse'], t: 'Stressée', e: '😣' },
      { words: ['fatiguee', 'fatigue'], t: 'Fatiguée', e: '😴' }
    ];
    if (/^(?:enregistre|note|mets|indique) (?:mon )?humeur\s*/.test(normalized)) {
      const selected = moodNames.find(item => item.words.some(word => normalized.includes(word)));
      if (selected) {
        await saveMood(selected);
        confirmReply('J’ai enregistré ton humeur : ' + selected.t + '.');
      } else {
        confirmReply('Dis par exemple : « HANI, enregistre mon humeur : heureuse, triste ou paisible ».');
      }
      return true;
    }

    if (/^(?:arrete|stoppe|termine) (?:la )?(?:conversation continue|ecoute|mode vocal)$/.test(normalized)) {
      setContinuousConversation(false);
      AsyncStorage.setItem('hani_ai_continuous_conversation', 'false').catch(() => {});
      if (voiceListening) ExpoSpeechRecognitionModule.stop();
      confirmReply('Le mode vocal continu est désactivé.');
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (!continuousConversation || !voiceFinalTranscript || voiceListening || chatBusy) return;
    const transcript = voiceFinalTranscript;
    setVoiceFinalTranscript('');
    runHaniVoiceCommand(transcript).then(handled => {
      if (!handled) sendHaniMessage(transcript);
      else if (continuousConversationRef.current && !autoSpeak) setTimeout(() => startVoiceRecognition(), 500);
    }).catch(() => sendHaniMessage(transcript));
  }, [voiceFinalTranscript, voiceListening, chatBusy, continuousConversation]);

  useEffect(() => {
    AsyncStorage.getItem('hanis_diary_theme').then(value => {
      if (value && DIARY_THEMES[value]) setThemeChoice(value);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        if (autoLockTimerRef.current) clearTimeout(autoLockTimerRef.current);
        autoLockTimerRef.current = null;
      } else if (nextState === 'background' && authMode === 'unlocked') {
        if (autoLockTimerRef.current) clearTimeout(autoLockTimerRef.current);
        autoLockTimerRef.current = setTimeout(() => {
          setPinInput('');
          setAuthMode('unlock');
        }, 60000);
      }
    });
    return () => {
      subscription.remove();
      if (autoLockTimerRef.current) clearTimeout(autoLockTimerRef.current);
    };
  }, [authMode]);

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

  const lockDiaryNow = () => {
    setPinInput('');
    setDrawerVisible(false);
    setAuthMode('unlock');
  };

  const saveDiaryTheme = async (choice) => {
    if (!DIARY_THEMES[choice]) return;
    setThemeChoice(choice);
    try { await AsyncStorage.setItem('hanis_diary_theme', choice); } catch (error) {
      Alert.alert('Apparence', 'Le thème n’a pas pu être mémorisé sur ce téléphone.');
    }
  };

  const exportDiaryBackup = async () => {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      if (Platform.OS !== 'android' || !FileSystem.StorageAccessFramework) {
        Alert.alert('Sauvegarde indisponible', 'La sauvegarde vers un dossier est actuellement disponible sur Android.');
        return;
      }
      const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!permission.granted) return;
      const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith('hanis_diary_') || key.startsWith('hani_ai_'));
      const pairs = await AsyncStorage.multiGet(keys);
      const data = Object.fromEntries(pairs);
      const media = [];
      let mediaIndex = 0;
      let savedEntries = [];
      try { savedEntries = JSON.parse(data.hanis_diary_entries || '[]'); } catch (error) { savedEntries = []; }
      for (const entry of savedEntries) {
        for (const attachment of (entry.attachments || [])) {
          if (!attachment.uri || !String(attachment.uri).startsWith('file://')) continue;
          try {
            const base64 = await FileSystem.readAsStringAsync(attachment.uri, { encoding: FileSystem.EncodingType.Base64 });
            const mediaId = `media-${mediaIndex++}`;
            const extension = (String(attachment.uri).split('?')[0].match(/\.([a-zA-Z0-9]{2,5})$/) || [])[1] || (attachment.type === 'audio' ? 'm4a' : attachment.type === 'video' ? 'mp4' : 'jpg');
            media.push({ id: mediaId, extension, base64 });
            attachment.uri = `backup-media://${mediaId}`;
          } catch (error) {
            throw new Error('Un média du journal n’a pas pu être lu. Aucun fichier de sauvegarde n’a été créé.');
          }
        }
      }
      data.hanis_diary_entries = JSON.stringify(savedEntries);
      const payload = { format: 'hanis-diary-backup', version: 1, createdAt: new Date().toISOString(), data, media };
      const fileName = `HANI-DIARY-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      const fileUri = await FileSystem.StorageAccessFramework.createFileAsync(permission.directoryUri, fileName, 'application/json');
      await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(payload), { encoding: FileSystem.EncodingType.UTF8 });
      Alert.alert('Sauvegarde terminée', `Tes données et ${media.length} pièce(s) jointe(s) ont été sauvegardées dans le dossier choisi.`);
    } catch (error) {
      Alert.alert('Sauvegarde impossible', error?.message || 'Une erreur est survenue. Réessaie avec un autre dossier.');
    } finally {
      setBackupBusy(false);
    }
  };

  const restoreDiaryBackup = async () => {
    if (backupBusy) return;
    Alert.alert('Restaurer une sauvegarde ?', 'La restauration remplacera les données locales HANI’S DIARY et HANI AI présentes sur ce téléphone. Fais d’abord une sauvegarde actuelle si tu souhaites les conserver.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Continuer', style: 'destructive', onPress: async () => {
        setBackupBusy(true);
        try {
          if (Platform.OS !== 'android' || !FileSystem.StorageAccessFramework) throw new Error('La restauration par dossier est disponible sur Android.');
          const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
          if (!permission.granted) return;
          const files = await FileSystem.StorageAccessFramework.readDirectoryAsync(permission.directoryUri);
          const candidates = files.filter(uri => /HANI-DIARY-backup-.*\.json$/i.test(decodeURIComponent(uri)));
          if (!candidates.length) throw new Error('Aucun fichier HANI-DIARY-backup-*.json trouvé dans ce dossier.');
          const selectedUri = candidates.sort().reverse()[0];
          const raw = await FileSystem.readAsStringAsync(selectedUri, { encoding: FileSystem.EncodingType.UTF8 });
          const payload = JSON.parse(raw);
          if (payload?.format !== 'hanis-diary-backup' || payload?.version !== 1 || !payload.data || typeof payload.data !== 'object') throw new Error('Ce fichier n’est pas une sauvegarde HANI’S DIARY valide.');
          const mediaDirectory = FileSystem.documentDirectory + 'journal-media/';
          const directoryInfo = await FileSystem.getInfoAsync(mediaDirectory);
          if (!directoryInfo.exists) await FileSystem.makeDirectoryAsync(mediaDirectory, { intermediates: true });
          const mediaMap = {};
          for (const item of (Array.isArray(payload.media) ? payload.media : [])) {
            if (!item?.id || !item?.base64) continue;
            const destination = mediaDirectory + 'restore-' + Date.now() + '-' + item.id + '.' + String(item.extension || 'dat').replace(/[^a-zA-Z0-9]/g, '');
            await FileSystem.writeAsStringAsync(destination, item.base64, { encoding: FileSystem.EncodingType.Base64 });
            mediaMap[item.id] = destination;
          }
          const allowed = Object.entries(payload.data).filter(([key, value]) => (key.startsWith('hanis_diary_') || key.startsWith('hani_ai_')) && typeof value === 'string');
          const entriesPair = allowed.find(([key]) => key === 'hanis_diary_entries');
          if (entriesPair) {
            const restoredEntries = JSON.parse(entriesPair[1]);
            for (const entry of restoredEntries) for (const attachment of (entry.attachments || [])) {
              const match = String(attachment.uri || '').match(/^backup-media:\/\/(.+)$/);
              if (match && mediaMap[match[1]]) attachment.uri = mediaMap[match[1]];
            }
            entriesPair[1] = JSON.stringify(restoredEntries);
          }
          const currentKeys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith('hanis_diary_') || key.startsWith('hani_ai_'));
          if (currentKeys.length) await AsyncStorage.multiRemove(currentKeys);
          if (allowed.length) await AsyncStorage.multiSet(allowed);
          Alert.alert('Restauration terminée', 'Les données sauvegardées ont été restaurées. Ferme puis rouvre HANI’S DIARY pour recharger tout le contenu. Le code PIN de sécurité de cet appareil n’est pas remplacé.');
        } catch (error) {
          Alert.alert('Restauration impossible', error?.message || 'Le fichier n’a pas pu être restauré.');
        } finally {
          setBackupBusy(false);
        }
      }}
    ]);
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
        const [entryData, goalData, letterData, vaultData] = await Promise.all([
          AsyncStorage.getItem('hanis_diary_entries'),
          AsyncStorage.getItem('hanis_diary_goals'),
          AsyncStorage.getItem('hanis_diary_letters'),
          AsyncStorage.getItem('hanis_diary_private_notes')
        ]);
        if (entryData) setEntries(JSON.parse(entryData));
        if (goalData) setGoals(JSON.parse(goalData));
        if (letterData) setLetters(JSON.parse(letterData));
        if (vaultData) setVaultItems(JSON.parse(vaultData));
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

  const persistJournalFile = async (uri, name = 'souvenir') => {
    const directory = FileSystem.documentDirectory + 'journal-media/';
    const directoryInfo = await FileSystem.getInfoAsync(directory);
    if (!directoryInfo.exists) await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
    const cleanName = String(name || 'souvenir').replace(/[^a-zA-Z0-9._-]/g, '_');
    const extension = (uri.split('?')[0].match(/\.([a-zA-Z0-9]{2,5})$/) || [])[1] || 'dat';
    const destination = directory + Date.now() + '-' + Math.floor(Math.random() * 100000) + '-' + cleanName.slice(0, 30) + '.' + extension;
    await FileSystem.copyAsync({ from: uri, to: destination });
    return destination;
  };

  const addJournalMedia = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Accès aux souvenirs', 'Autorise l’accès aux photos et vidéos pour les ajouter à ton journal.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, selectionLimit: 10, quality: 0.85, videoMaxDuration: 180 });
      if (result.canceled || !result.assets?.length) return;
      const saved = [];
      for (const asset of result.assets) {
        const type = asset.type === 'video' ? 'video' : 'image';
        const uri = await persistJournalFile(asset.uri, asset.fileName || (type === 'video' ? 'video' : 'photo'));
        saved.push({ id: String(Date.now()) + '-' + saved.length, type, uri, name: asset.fileName || (type === 'video' ? 'Vidéo' : 'Photo') });
      }
      setEntryAttachments(previous => [...previous, ...saved]);
    } catch (error) {
      Alert.alert('Ajout impossible', 'Les photos ou vidéos n’ont pas pu être ajoutées. Réessaie.');
    }
  };

  const startJournalRecording = async () => {
    if (journalDictation || journalDictationPendingRef.current || voiceListening) {
      Alert.alert('Microphone déjà utilisé', 'Arrête d’abord la reconnaissance vocale avant de lancer un enregistrement audio.');
      return;
    }
    try {
      const permission = await Audio.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Microphone non autorisé', 'Autorise le microphone pour enregistrer une note vocale.');
        return;
      }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const result = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      setRecording(result.recording);
    } catch (error) {
      Alert.alert('Enregistrement indisponible', 'Impossible de démarrer la note vocale. Vérifie le microphone.');
    }
  };

  const stopJournalRecording = async () => {
    if (!recording) return;
    try {
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      if (uri) {
        const savedUri = await persistJournalFile(uri, 'note-vocale.m4a');
        setEntryAttachments(previous => [...previous, { id: String(Date.now()), type: 'audio', uri: savedUri, name: 'Note vocale' }]);
      }
      setRecording(null);
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true });
      Alert.alert('Note vocale enregistrée', 'Ta note a été ajoutée à ce souvenir.');
    } catch (error) {
      setRecording(null);
      Alert.alert('Erreur', 'La note vocale n’a pas pu être enregistrée.');
    }
  };

  const toggleJournalAudio = async (attachment) => {
    try {
      if (playingAudioId === attachment.id && audioPlaybackRef.current) {
        await audioPlaybackRef.current.stopAsync();
        await audioPlaybackRef.current.unloadAsync();
        audioPlaybackRef.current = null;
        setPlayingAudioId(null);
        return;
      }
      if (audioPlaybackRef.current) {
        await audioPlaybackRef.current.stopAsync();
        await audioPlaybackRef.current.unloadAsync();
      }
      const result = await Audio.Sound.createAsync({ uri: attachment.uri }, { shouldPlay: true });
      audioPlaybackRef.current = result.sound;
      setPlayingAudioId(attachment.id);
      result.sound.setOnPlaybackStatusUpdate(status => {
        if (status.didJustFinish) {
          result.sound.unloadAsync().catch(() => {});
          if (audioPlaybackRef.current === result.sound) audioPlaybackRef.current = null;
          setPlayingAudioId(null);
        }
      });
    } catch (error) {
      setPlayingAudioId(null);
      Alert.alert('Lecture impossible', 'Cette note vocale ne peut pas être lue.');
    }
  };

  const removeJournalAttachment = (id) => setEntryAttachments(previous => previous.filter(item => item.id !== id));

  const saveWritingReminder = async () => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime)) {
      Alert.alert('Heure invalide', 'Entre une heure au format 20:00.');
      return;
    }
    try {
      const previousId = await AsyncStorage.getItem('hanis_diary_reminder_notification_id');
      if (previousId) {
        try { await Notifications.cancelScheduledNotificationAsync(previousId); } catch (error) {}
      }
      const [hour, minute] = reminderTime.split(':').map(Number);
      if (reminderEnabled) {
        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync('writing-reminders', {
            name: 'Rappels du journal', importance: Notifications.AndroidImportance.DEFAULT,
            vibrationPattern: [0, 250, 150, 250], lightColor: '#D88EAC'
          });
        }
        let permission = await Notifications.getPermissionsAsync();
        if (!permission.granted) permission = await Notifications.requestPermissionsAsync();
        if (!permission.granted) {
          setReminderEnabled(false);
          await AsyncStorage.setItem('hanis_diary_reminder_enabled', 'false');
          Alert.alert('Autorisation nécessaire', 'Autorise les notifications de HANI’S DIARY dans les paramètres Android pour recevoir tes rappels.');
          return;
        }
        const trigger = reminderFrequency === 'weekly'
          ? { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: reminderWeekday, hour, minute, channelId: 'writing-reminders' }
          : { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: 'writing-reminders' };
        const id = await Notifications.scheduleNotificationAsync({
          content: {
            title: 'Un petit moment pour toi 💗',
            body: 'Prends quelques minutes pour écrire dans ton journal HANI’S DIARY.',
            sound: false,
            data: { screen: 'Journal' }
          },
          trigger
        });
        await AsyncStorage.setItem('hanis_diary_reminder_notification_id', id);
      } else {
        await AsyncStorage.removeItem('hanis_diary_reminder_notification_id');
      }
      await Promise.all([
        AsyncStorage.setItem('hanis_diary_reminder_enabled', reminderEnabled ? 'true' : 'false'),
        AsyncStorage.setItem('hanis_diary_reminder_time', reminderTime),
        AsyncStorage.setItem('hanis_diary_reminder_frequency', reminderFrequency),
        AsyncStorage.setItem('hanis_diary_reminder_weekday', String(reminderWeekday))
      ]);
      setReminderModalVisible(false);
      Alert.alert(reminderEnabled ? 'Rappel programmé 💗' : 'Rappel désactivé', reminderEnabled
        ? `HANI’S DIARY te rappellera d’écrire ${reminderFrequency === 'daily' ? 'chaque jour' : 'chaque semaine'} à ${reminderTime}.`
        : 'Tu ne recevras plus de rappel pour écrire.');
    } catch (error) {
      console.warn('Rappel non programmé :', error?.message || error);
      Alert.alert('Rappel indisponible', 'Impossible de programmer le rappel. Vérifie les autorisations de notification de ton téléphone.');
    }
  };

  const openPrivateVault = () => {
    setDrawerVisible(false); setVaultPinInput(''); setVaultDraft(''); setVaultUnlocked(false); setVaultModalVisible(true);
  };
  const unlockPrivateVault = () => {
    if (vaultPinInput === savedPin && /^\d{4}$/.test(vaultPinInput)) { setVaultUnlocked(true); setVaultPinInput(''); }
    else { setVaultPinInput(''); Alert.alert('Code incorrect', 'Entre le code PIN de HANI’S DIARY pour ouvrir ton espace privé.'); }
  };
  const savePrivateNote = async () => {
    if (!vaultDraft.trim()) return;
    const next = [{ id: String(Date.now()), text: vaultDraft.trim(), date: new Date().toLocaleDateString('fr-FR') }, ...vaultItems];
    try { await AsyncStorage.setItem('hanis_diary_private_notes', JSON.stringify(next)); setVaultItems(next); setVaultDraft(''); Alert.alert('Note conservée', 'Ta note a été ajoutée à ton espace privé.'); }
    catch (error) { Alert.alert('Enregistrement impossible', 'La note privée n’a pas pu être conservée.'); }
  };
  const deletePrivateNote = (id) => Alert.alert('Supprimer cette note ?', 'Cette action est définitive.', [
    { text: 'Annuler', style: 'cancel' }, { text: 'Supprimer', style: 'destructive', onPress: async () => {
      const next = vaultItems.filter(item => item.id !== id); await AsyncStorage.setItem('hanis_diary_private_notes', JSON.stringify(next)); setVaultItems(next);
    }}
  ]);

  const captureCurrentPlace = async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') { Alert.alert('Localisation non autorisée', 'Tu peux saisir un lieu manuellement ou autoriser la localisation lorsque tu souhaites enregistrer ta position.'); return; }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const coords = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      setPlaceCoordsDraft(coords);
      try {
        const places = await Location.reverseGeocodeAsync(coords);
        const place = places?.[0];
        const label = [place?.name, place?.district, place?.city, place?.region, place?.country].filter(Boolean).filter((value, index, all) => all.indexOf(value) === index).join(', ');
        setPlaceDraft(label || `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`);
      } catch (error) { setPlaceDraft(`${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`); }
      Alert.alert('Lieu ajouté', 'La position est associée à ce souvenir et reste enregistrée sur ton téléphone.');
    } catch (error) { Alert.alert('Localisation indisponible', 'Impossible de récupérer ta position. Vérifie le GPS et réessaie.'); }
  };

  const saveEntry = async () => {
    if (!draft.trim() && entryAttachments.length === 0) {
      Alert.alert('Petit rappel', 'Écris quelques mots ou ajoute une photo, une vidéo ou une note vocale.');
      return;
    }
    const next = editingEntry
      ? entries.map(item => item.id === editingEntry.id ? { ...item, title: title.trim() || 'Mon journal', text: draft.trim(), attachments: entryAttachments, location: placeDraft.trim() ? { label: placeDraft.trim(), ...(placeCoordsDraft || {}) } : null } : item)
      : [{ id: String(Date.now()), title: title.trim() || 'Mon journal', text: draft.trim(), attachments: entryAttachments, date: new Date().toLocaleDateString('fr-FR'), location: placeDraft.trim() ? { label: placeDraft.trim(), ...(placeCoordsDraft || {}) } : null }, ...entries];
    setEntries(next);
    await AsyncStorage.setItem('hanis_diary_entries', JSON.stringify(next));
    setDraft('');
    setTitle('');
    setEntryAttachments([]);
    setPlaceDraft('');
    setPlaceCoordsDraft(null);
    setEditingEntry(null);
    Alert.alert(editingEntry ? 'Modifications enregistrées' : 'Enregistré', editingEntry ? 'Ta page a été mise à jour sur ce téléphone.' : 'Ton souvenir est conservé sur ce téléphone.');
  };

  const editEntry = (item) => {
    setEditingEntry(item);
    setTitle(item.title || '');
    setDraft(item.text || '');
    setEntryAttachments(Array.isArray(item.attachments) ? item.attachments : []);
    setPlaceDraft(item.location?.label || '');
    setPlaceCoordsDraft(Number.isFinite(item.location?.latitude) && Number.isFinite(item.location?.longitude) ? { latitude: item.location.latitude, longitude: item.location.longitude } : null);
  };

  const cancelEntryEdit = () => {
    setEditingEntry(null);
    setTitle('');
    setDraft('');
    setEntryAttachments([]);
    setPlaceDraft('');
    setPlaceCoordsDraft(null);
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
    <View style={[styles.header, { backgroundColor: themePalette.background }]}>
      <View style={styles.headerTop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Ouvrir le menu" style={styles.menuButton} onPress={() => setDrawerVisible(true)}>
          <Text style={styles.menuButtonText}>☰</Text>
        </Pressable>
        <View style={styles.headerTitles}>
          <Text style={styles.brand}>HANI'S DIARY</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
        </View>
      </View>
      <Text style={styles.flower}>✿</Text>
    </View>
  );

  const renderHome = () => (
    <View style={styles.page}>
      <Header subtitle="Ton jardin secret, tes souvenirs, tes rêves." />
      <ScrollView contentContainerStyle={styles.content}>

      <View style={styles.welcome}>
        <Text style={styles.eyebrow}>BIENVENUE DANS TON ESPACE</Text>
        <Text style={styles.welcomeTitle}>Chaque jour mérite{ '\n' }une belle page.</Text>
        <Text style={styles.body}>Prends un instant pour toi. Écris, garde tes souvenirs et rappelle-toi tout le chemin que tu as parcouru.</Text>
        <Pressable style={[styles.primaryButton, { backgroundColor: themePalette.accent }]} onPress={() => navigateTo('Journal')}><Text style={styles.primaryText}>Écrire dans mon journal  →</Text></Pressable>
      </View>
      <View style={styles.statRow}>
        <View style={styles.stat}><Text style={styles.statNumber}>{entries.length}</Text><Text style={styles.statLabel}>Souvenirs</Text></View>
        <View style={styles.stat}><Text style={styles.statNumber}>30</Text><Text style={styles.statLabel}>Histoires inspirantes</Text></View>
      </View>
      <View style={styles.dashboardPanel}>
        <Text style={styles.sectionTitle}>Ton tableau de bord</Text>
        <View style={styles.dashboardGrid}>
          <View style={styles.dashboardMetric}><Text style={styles.dashboardNumber}>{entries.length}</Text><Text style={styles.dashboardLabel}>Pages écrites</Text></View>
          <View style={styles.dashboardMetric}><Text style={styles.dashboardNumber}>{moodHistory.length}</Text><Text style={styles.dashboardLabel}>Humeurs notées</Text></View>
          <View style={styles.dashboardMetric}><Text style={styles.dashboardNumber}>{goals.filter(item => item.done).length}/{goals.length}</Text><Text style={styles.dashboardLabel}>Rêves réalisés</Text></View>
          <View style={styles.dashboardMetric}><Text style={styles.dashboardNumber}>{entries.reduce((total, item) => total + (item.attachments || []).length, 0)}</Text><Text style={styles.dashboardLabel}>Médias gardés</Text></View>
        </View>
        <View style={styles.dashboardProgressTrack}><View style={[styles.dashboardProgressFill, { width: `${goals.length ? Math.round(goals.filter(item => item.done).length / goals.length * 100) : 0}%` }]} /></View>
        <Text style={styles.dashboardHint}>{goals.length ? `${Math.round(goals.filter(item => item.done).length / goals.length * 100)} % de tes objectifs accomplis` : 'Ajoute un rêve pour suivre tes progrès.'}</Text>
        <Text style={styles.dashboardHint}>Dernier souvenir : {entries[0]?.date || 'Pas encore de page écrite'}</Text>
      </View>
      <View style={styles.quickGrid}>
        <Pressable style={styles.quick} onPress={() => navigateTo('Galerie')}><Text style={styles.quickIcon}>🖼️</Text><Text style={styles.quickText}>Galerie des souvenirs</Text></Pressable>
        <Pressable style={styles.quick} onPress={openPrivateVault}><Text style={styles.quickIcon}>🔐</Text><Text style={styles.quickText}>Coffre-fort privé</Text></Pressable>
      </View>
      <Pressable style={styles.featureCard} onPress={() => navigateTo('Motivation')}>
        <Image source={require("./assets/motivation.png")} style={styles.featurePhoto} /><View style={{flex:1}}><Text style={styles.cardTitle}>Une dose de motivation</Text><Text style={styles.body}>Découvre 30 histoires pour nourrir ton courage et ton espoir.</Text></View><Text style={styles.arrow}>›</Text>
      </Pressable>
      <Pressable style={[styles.featureCard, {marginTop:12}]} onPress={() => navigateTo('HANI AI')}><Image source={require('./assets/hani-avatar.jpg')} style={[styles.featureIcon, {width:42,height:42,borderRadius:21}]} /><View style={{flex:1}}><Text style={styles.cardTitle}>Discuter avec HANI AI</Text><Text style={styles.body}>Ton assistante personnelle est à portée de main.</Text></View><Text style={styles.arrow}>›</Text></Pressable>
      <Text style={styles.sectionTitle}>Explorer ton histoire</Text>
      <View style={styles.quickGrid}>
        <Pressable style={styles.quick} onPress={() => navigateTo('Chronologie')}><Text style={styles.quickIcon}>🕰️</Text><Text style={styles.quickText}>Chronologie de ma vie</Text></Pressable>
        <Pressable style={styles.quick} onPress={() => navigateTo('Livre de vie')}><Text style={styles.quickIcon}>📚</Text><Text style={styles.quickText}>Mon livre de vie PDF</Text></Pressable>
        <Pressable style={styles.quick} onPress={() => navigateTo('Carte des souvenirs')}><Text style={styles.quickIcon}>🗺️</Text><Text style={styles.quickText}>Carte de mes souvenirs</Text></Pressable>
      </View>
      <Text style={styles.sectionTitle}>Ton espace personnel</Text>
      <View style={styles.quickGrid}>
        {['Journal','Humeur','Mes rêves','Lettres'].map((name) => { const photos = {'Journal':require('./assets/journal.png'),'Humeur':require('./assets/humeur.png'),'Mes rêves':require('./assets/reves.png'),'Lettres':require('./assets/lettres.png')}; return <Pressable key={name} style={styles.quick} onPress={() => navigateTo(name)}><Image source={photos[name]} style={styles.quickPhoto} /><Text style={styles.quickText}>{name}</Text></Pressable>; })}
      </View>
    </ScrollView>
    </View>
  );

  const renderJournal = () => (
    <View style={styles.page}>
      <Header subtitle="Les mots que tu gardes pour toi." />
      <ScrollView
        ref={journalScrollRef}
        style={{flex: 1}}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >

      <Text style={styles.sectionTitle}>{editingEntry ? 'Modifier ma page' : 'Nouvelle page'}</Text>
      <Text style={styles.reminderLabel}>LIEU DE CE SOUVENIR (FACULTATIF)</Text>
      <TextInput value={placeDraft} onChangeText={value => { setPlaceDraft(value); if (placeCoordsDraft) setPlaceCoordsDraft(null); }} placeholder="Ex. Gao, maison familiale, école…" placeholderTextColor="#A98796" style={styles.input} accessibilityLabel="Lieu associé au souvenir" />
      <Pressable style={styles.mediaActionButton} onPress={captureCurrentPlace}><Text style={styles.mediaActionText}>📍 Ma position actuelle</Text></Pressable>
      {placeCoordsDraft && <Text style={styles.recordingHint}>Position GPS associée à ce souvenir.</Text>}
      <TextInput value={title} onChangeText={setTitle} placeholder="Donne un titre à ta journée..." placeholderTextColor="#A98796" style={styles.input} />
      <TextInput
        ref={journalDraftInputRef}
        value={draft}
        onChangeText={value => {
          setDraft(value);
          if (draftInputHeight >= 320) {
            setTimeout(() => journalDraftInputRef.current?.scrollToEnd?.({ animated: false }), 40);
          }
        }}
        placeholder="Raconte ta journée, tes pensées, tes petites victoires..."
        placeholderTextColor="#A98796"
        multiline
        textAlignVertical="top"
        scrollEnabled={draftInputHeight >= 320}
        onFocus={() => {
          setTimeout(() => {
            const inputNode = findNodeHandle(journalDraftInputRef.current);
            if (inputNode) journalScrollRef.current?.scrollResponderScrollNativeHandleToKeyboard(inputNode, 120, true);
          }, 180);
        }}
        onContentSizeChange={event => {
          const contentHeight = event.nativeEvent.contentSize.height + 24;
          const nextHeight = Math.max(155, Math.min(320, contentHeight));
          setDraftInputHeight(nextHeight);
          if (contentHeight > 320) {
            setTimeout(() => journalDraftInputRef.current?.scrollToEnd?.({ animated: false }), 40);
          }
        }}
        style={[styles.input, styles.textArea, { height: draftInputHeight }]}
        accessibilityLabel="Texte de mon journal"
      />
      <View style={styles.mediaActions}>
        <Pressable style={[styles.mediaActionButton, journalDictation && styles.mediaActionRecording]} onPress={toggleJournalDictation}><Text style={styles.mediaActionText}>{journalDictation ? '■ Arrêter la dictée' : '🗣 Dicter mon texte'}</Text></Pressable>
        <Pressable style={styles.mediaActionButton} onPress={() => assistJournalWriting('correct')} disabled={writingAssistBusy}><Text style={styles.mediaActionText}>{writingAssistBusy ? 'HANI AI travaille…' : '✓ Corriger'}</Text></Pressable>
        <Pressable style={styles.mediaActionButton} onPress={() => assistJournalWriting('rewrite')} disabled={writingAssistBusy}><Text style={styles.mediaActionText}>✎ Reformuler</Text></Pressable>
      </View>
      <Text style={styles.recordingHint}>La correction et la reformulation envoient uniquement le texte de ce brouillon à HANI AI lorsque tu appuies sur le bouton. Le résultat n’est jamais enregistré sans ton action.</Text>
      <View style={styles.mediaActions}>
        <Pressable style={styles.mediaActionButton} onPress={addJournalMedia}><Text style={styles.mediaActionText}>＋ Photos / vidéos</Text></Pressable>
        <Pressable style={[styles.mediaActionButton, recording && styles.mediaActionRecording]} onPress={recording ? stopJournalRecording : startJournalRecording}><Text style={styles.mediaActionText}>{recording ? '■ Arrêter la note' : '🎙 Enregistrer une note audio'}</Text></Pressable>
      </View>
      {journalDictation && <Text style={styles.recordingHint}>● Dictée en cours… parle naturellement puis appuie sur Arrêter.</Text>}
      {recording && <Text style={styles.recordingHint}>● Enregistrement en cours… appuie sur Arrêter lorsque tu as terminé.</Text>}
      {entryAttachments.length > 0 && <View style={styles.attachmentDraftList}><Text style={styles.attachmentHeading}>Pièces jointes ({entryAttachments.length})</Text>{entryAttachments.map(item => <View key={item.id} style={styles.attachmentDraftRow}><Text style={styles.attachmentDraftText}>{item.type === 'image' ? '📷 Photo' : item.type === 'video' ? '🎬 Vidéo' : '🎙 Note vocale'} · {item.name}</Text><Pressable onPress={() => removeJournalAttachment(item.id)}><Text style={styles.attachmentRemove}>Retirer</Text></Pressable></View>)}</View>}
      <Pressable style={[styles.primaryButton, { backgroundColor: themePalette.accent }]} onPress={saveEntry}><Text style={styles.primaryText}>{editingEntry ? 'Enregistrer les modifications' : 'Enregistrer mon souvenir'}</Text></Pressable>
      {editingEntry && <Pressable style={styles.entryCancelButton} onPress={cancelEntryEdit}><Text style={styles.deleteText}>Annuler la modification</Text></Pressable>}
      <Text style={styles.sectionTitle}>Mes pages précédentes</Text>
      {entries.length === 0 ? <Text style={styles.empty}>Tes écrits apparaîtront ici. Ta première page t'attend.</Text> : entries.map(item => <View key={item.id} style={styles.entryCard}><Text style={styles.entryDate}>{item.date}</Text><Text style={styles.cardTitle}>{item.title}</Text>{item.text ? <Text style={styles.body}>{item.text}</Text> : null}{(item.attachments || []).map(media => <View key={media.id} style={styles.savedMediaBlock}>{media.type === 'image' ? <Image source={{ uri: media.uri }} style={styles.savedJournalImage} resizeMode="cover" /> : media.type === 'video' ? <View style={styles.savedVideo}><Video source={{ uri: media.uri }} style={styles.savedVideoPlayer} useNativeControls resizeMode={ResizeMode.CONTAIN} /></View> : <Pressable style={styles.savedAudioButton} onPress={() => toggleJournalAudio(media)}><Text style={styles.savedAudioText}>{playingAudioId === media.id ? 'Ⅱ Pause' : '▶ Écouter la note vocale'}</Text></Pressable>}</View>)}<Pressable accessibilityRole="button" onPress={() => editEntry(item)} style={styles.entryEditButton}><Text style={styles.entryEditText}>✎ Modifier cette page</Text></Pressable></View>)}
    </ScrollView>
    </View>
  );

  const renderGallery = () => {
    const mediaItems = entries.flatMap(entry => (entry.attachments || []).map(media => ({ ...media, entryTitle: entry.title || 'Souvenir', entryDate: entry.date || '' })));
    return <View style={styles.page}><Header subtitle="Tes photos, vidéos et notes vocales réunies." /><ScrollView contentContainerStyle={styles.content}>
      <View style={styles.welcome}><Text style={styles.welcomeTitle}>Ta galerie de souvenirs 🖼️</Text><Text style={styles.body}>Retrouve ici les médias associés à tes pages de journal. Ils restent enregistrés sur cet appareil.</Text></View>
      <Text style={styles.sectionTitle}>{mediaItems.length} souvenir(s) multimédia(s)</Text>
      {mediaItems.length === 0 ? <Text style={styles.empty}>Aucune photo, vidéo ou note vocale pour le moment. Ajoute un média à une page de ton journal pour le retrouver ici.</Text> : mediaItems.map((item, index) => <View key={`${item.id || index}-${index}`} style={styles.galleryCard}>
        {item.type === 'image' ? <Image source={{ uri: item.uri }} style={styles.galleryImage} resizeMode="cover" /> : item.type === 'video' ? <View style={styles.savedVideo}><Video source={{ uri: item.uri }} style={styles.savedVideoPlayer} useNativeControls resizeMode={ResizeMode.CONTAIN} /></View> : <Pressable style={styles.galleryAudio} onPress={() => toggleJournalAudio(item)}><Text style={styles.savedAudioText}>{playingAudioId === item.id ? 'Ⅱ Pause' : '▶ Écouter la note vocale'}</Text></Pressable>}
        <Text style={styles.cardTitle}>{item.entryTitle}</Text><Text style={styles.entryDate}>{item.entryDate} · {item.type === 'image' ? 'Photo' : item.type === 'video' ? 'Vidéo' : 'Audio'}</Text>
      </View>)}
    </ScrollView></View>;
  };

  const renderMotivation = () => (
    <View style={styles.page}>
      <Header subtitle="Trente petites histoires pour te rappeler ta force." />
      <ScrollView contentContainerStyle={styles.content}>

      <View style={styles.motivationBanner}><Text style={styles.bannerEmoji}>🌸</Text><Text style={styles.bannerTitle}>Un pas après l'autre.</Text><Text style={styles.body}>Choisis une histoire, prends le temps de la lire et garde la pensée qui te parle.</Text></View>
      <TextInput value={search} onChangeText={setSearch} placeholder="Rechercher une histoire ou un thème..." placeholderTextColor="#A98796" style={styles.input} />
      <Text style={styles.count}>{filteredStories.length} histoire(s) à découvrir</Text>
      {filteredStories.map((item, index) => <Pressable key={item.id} style={styles.storyCard} onPress={() => setSelectedStory(item)}>
        <View style={styles.storyNumber}><Text style={styles.storyNumberText}>{String(item.id).padStart(2,'0')}</Text></View>
        <View style={{flex:1}}><Text style={styles.category}>{item.category.toUpperCase()}</Text><Text style={styles.cardTitle}>{item.title}</Text><Text style={styles.body} numberOfLines={2}>{item.text}</Text></View><Text style={styles.arrow}>›</Text>
      </Pressable>)}
    </ScrollView>
    </View>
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
    <View style={styles.page}>
      <Header subtitle="Accueille tes émotions avec douceur." />
      <ScrollView contentContainerStyle={styles.content}>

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
    </View>
  );

  const renderDreams = () => (
    <View style={styles.page}>
      <Header subtitle="Tes rêves méritent une place dans ta vie." />
      <ScrollView contentContainerStyle={styles.content}>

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
    </View>
  );

  const renderLetters = () => (
    <View style={styles.page}>
      <Header subtitle="Quelques mots pour la personne que tu deviendras." />
      <ScrollView contentContainerStyle={styles.content}>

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
    </View>
  );

  const renderHaniAI = () => (
    <View style={styles.chatScreen}>
      <View style={{ flex: 1 }}>
      <View style={styles.chatHeader}>
        <View style={styles.chatHeaderTop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Ouvrir le menu" style={styles.menuButton} onPress={() => setDrawerVisible(true)}><Text style={styles.menuButtonText}>☰</Text></Pressable>
          <View style={styles.chatHeaderTitles}>
            <Text style={styles.chatTitle}>HANI AI ✿</Text>
            <Text style={styles.chatSubtitle} numberOfLines={1}>{!chatHistoryReady ? 'Restauration de ta mémoire…' : 'Mémoire conservée sur cet appareil'}</Text>
          </View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chatHeaderActions} keyboardShouldPersistTaps="handled">
          <Pressable style={styles.memoryButton} onPress={() => setMusicModalVisible(true)}><Text style={styles.memoryButtonText}>🎵 Playlist</Text></Pressable>
          <Pressable style={styles.memoryButton} onPress={generatePersonalSummary} disabled={summaryBusy}>
            <Text style={styles.memoryButtonText}>{summaryBusy ? 'Bilan…' : 'Bilan'}</Text>
          </Pressable>
          <Pressable style={styles.memoryButton} onPress={generateProactiveReflection} disabled={chatBusy}><Text style={styles.memoryButtonText}>✨ Conseil HANI</Text></Pressable>
          <Pressable style={styles.memoryButton} onPress={() => { setMemoryDraft(haniMemory); setMemoryModalVisible(true); }}>
            <Text style={styles.memoryButtonText}>🧠 Mémoire</Text>
          </Pressable>
        </ScrollView>
      </View>
      <ScrollView ref={chatScrollRef} style={styles.chatList} contentContainerStyle={styles.chatContent} keyboardShouldPersistTaps="handled" onContentSizeChange={() => chatScrollRef.current?.scrollToEnd({ animated: true })}>
        {chatMessages.map(item => (
          <View key={item.id} style={[styles.chatMessageRow, item.role === 'user' && styles.chatMessageRowUser]}>
            {item.role === 'assistant' && <Image source={require('./assets/hani-avatar.jpg')} style={styles.haniAvatar} />}
            <View style={[styles.chatBubble, item.role === 'user' ? styles.userBubble : styles.assistantBubble]}>
              <Text selectable style={[styles.chatBubbleText, item.role === 'user' && styles.userBubbleText]}>{item.text}</Text>
              {item.role === 'assistant' && <Pressable accessibilityRole="button" accessibilityLabel={speakingMessageId === item.id ? 'Arrêter la lecture' : 'Écouter la réponse de Hani'} onPress={() => speakHaniReply(item.text, item.id)} style={styles.speakButton}><Text style={styles.speakButtonText}>{speakingMessageId === item.id ? '■ Arrêter' : '🔊 Écouter'}</Text></Pressable>}
            </View>
          </View>
        ))}
        {chatBusy && <View style={[styles.chatBubble, styles.assistantBubble]}><Text style={styles.chatBubbleText}>HANI AI réfléchit…</Text></View>}
      </ScrollView>
      {!!chatError && <Text style={styles.chatError}>{chatError}</Text>}
      <View style={[styles.chatComposer, { paddingBottom: keyboardVisible ? 8 : (Platform.OS === 'android' ? 36 : 12) }]}>
        <TextInput value={chatDraft} onChangeText={setChatDraft} onFocus={() => { setKeyboardVisible(true); requestAnimationFrame(() => chatScrollRef.current?.scrollToEnd({ animated: true })); }} placeholder="Écris ton message à HANI AI…" placeholderTextColor="#A98796" multiline style={styles.chatInput} accessibilityLabel="Message à HANI AI" />
        <Pressable accessibilityRole="button" accessibilityLabel={voiceListening ? 'Arrêter la commande vocale' : 'Dicter un message à HANI AI'} onPress={toggleVoiceInput} disabled={chatBusy} style={[styles.voiceButton, voiceListening && styles.voiceButtonActive, chatBusy && styles.disabledButton]}><Text style={styles.voiceButtonText}>{voiceListening ? '■' : '🎙'}</Text></Pressable>
        <Pressable onPress={sendHaniMessage} disabled={chatBusy || !chatDraft.trim() || !chatHistoryReady} style={[styles.chatSend, (chatBusy || !chatDraft.trim()) && styles.disabledButton]}><Text style={styles.chatSendText}>➤</Text></Pressable>
      </View>
      </View>
      <Modal visible={musicModalVisible} animationType="slide" transparent onRequestClose={() => setMusicModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.memorySheet}>
            <Pressable style={styles.close} onPress={() => setMusicModalVisible(false)}><Text style={styles.closeText}>Fermer ✕</Text></Pressable>
            <Text style={styles.storyTitle}>Ma playlist 🎵</Text>
            <Text style={styles.body}>Importe les fichiers audio présents sur ton téléphone. Ils seront copiés dans l’espace privé de HANI’S DIARY et resteront disponibles hors connexion.</Text>
            <Pressable style={styles.primaryButton} onPress={importMusicFiles}><Text style={styles.primaryText}>＋ Ajouter des chansons depuis le téléphone</Text></Pressable>
            <View style={styles.musicControls}>
              <Pressable style={styles.musicControl} onPress={() => skipMusic(-1)}><Text style={styles.musicControlText}>⏮</Text></Pressable>
              <Pressable style={styles.musicControl} onPress={toggleLocalMusic}><Text style={styles.musicControlText}>{playingAudioId ? 'Ⅱ' : '▶'}</Text></Pressable>
              <Pressable style={styles.musicControl} onPress={() => skipMusic(1)}><Text style={styles.musicControlText}>⏭</Text></Pressable>
            </View>
            <View style={styles.musicOptions}>
              <Pressable style={[styles.reminderChoice, musicShuffle && styles.reminderChoiceActive]} onPress={() => setMusicShuffle(v => !v)}><Text style={styles.reminderChoiceText}>{musicShuffle ? '🔀 Aléatoire activé' : '🔀 Aléatoire'}</Text></Pressable>
              <Pressable style={[styles.reminderChoice, musicRepeat && styles.reminderChoiceActive]} onPress={() => setMusicRepeat(v => !v)}><Text style={styles.reminderChoiceText}>{musicRepeat ? '🔁 Répétition activée' : '🔁 Répéter'}</Text></Pressable>
            </View>
            <Text style={styles.sectionTitle}>Mes chansons ({musicPlaylist.length})</Text>
            <ScrollView style={{maxHeight:300}} keyboardShouldPersistTaps="handled">
              {musicPlaylist.length === 0 ? <Text style={styles.empty}>Ta playlist est vide. Ajoute des fichiers MP3, M4A ou d’autres formats audio depuis ton téléphone.</Text> : musicPlaylist.map((track,index) => (
                <View key={track.id} style={styles.musicTrackRow}>
                  <Pressable style={{flex:1}} onPress={() => playMusicAt(index)}>
                    <Text style={styles.musicTrackTitle}>{playingAudioId === track.id ? '▶  ' : ''}{track.title}</Text>
                    <Text style={styles.chatSessionDate}>{playingAudioId === track.id ? 'En cours de lecture' : 'Appuyer pour écouter'}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => removeMusicTrack(track)} style={styles.deleteButton}><Text style={styles.deleteText}>Retirer</Text></Pressable>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal visible={chatHistoryVisible} animationType="slide" transparent onRequestClose={() => setChatHistoryVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.memorySheet}>
            <Pressable style={styles.close} onPress={() => setChatHistoryVisible(false)}><Text style={styles.closeText}>Fermer ✕</Text></Pressable>
            <Text style={styles.storyTitle}>Mes conversations</Text>
            <Text style={styles.body}>Tes anciennes discussions sont conservées sur cet appareil. Sélectionne-en une pour la reprendre.</Text>
            <ScrollView style={{maxHeight:420}} keyboardShouldPersistTaps="handled">
              {chatSessions.length === 0 ? <Text style={styles.empty}>Aucune ancienne conversation pour le moment. Utilise « Nouvelle conversation » après un échange pour archiver la discussion en cours.</Text> : chatSessions.map(session => (
                <Pressable key={session.id} style={styles.chatSessionRow} onPress={() => openSavedConversation(session)}>
                  <View style={{flex:1}}><Text style={styles.chatSessionTitle} numberOfLines={2}>{session.title}</Text><Text style={styles.chatSessionDate}>{session.date}</Text></View>
                  <Text style={styles.drawerArrow}>›</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable style={styles.primaryButton} onPress={startNewConversation}><Text style={styles.primaryText}>＋ Nouvelle conversation</Text></Pressable>
          </View>
        </View>
      </Modal>
      <Modal visible={summaryModalVisible} animationType="slide" transparent onRequestClose={() => setSummaryModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.memorySheet}>
            <Pressable style={styles.close} onPress={() => setSummaryModalVisible(false)}><Text style={styles.closeText}>Fermer ✕</Text></Pressable>
            <Text style={styles.storyTitle}>Ton bilan personnel 🌷</Text>
            <Text style={styles.body}>Un aperçu construit uniquement à partir des cinq dernières pages de journal que tu as autorisé HANI AI à consulter.</Text>
            {summaryBusy ? <Text style={styles.empty}>HANI AI relit les pages autorisées et prépare ton bilan…</Text> : <ScrollView style={{maxHeight:420}}><Text selectable style={styles.storyText}>{personalSummary}</Text></ScrollView>}
          </View>
        </View>
      </Modal>
      <Modal visible={haniGuideVisible} animationType="slide" transparent onRequestClose={() => setHaniGuideVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.memorySheet, { maxHeight: '92%' }]}>
            <Pressable style={styles.close} onPress={() => setHaniGuideVisible(false)}><Text style={styles.closeText}>Fermer ✕</Text></Pressable>
            <Text style={styles.storyTitle}>Mode d'emploi de HANI IA 📘</Text>
            <Text style={styles.body}>Découvre comment utiliser HANI, lui parler et profiter de ses outils. Les commandes vocales peuvent être dites naturellement ou écrites dans la conversation.</Text>
            <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ paddingBottom: 28 }} showsVerticalScrollIndicator={true}>
              <Text style={styles.drawerSectionTitle}>1. COMMENCER UNE CONVERSATION</Text>
              <Text style={styles.body}>Ouvre HANI AI depuis le menu, écris ton message dans la barre en bas puis appuie sur Envoyer. Pour parler, touche le bouton du microphone, autorise l'accès au micro et prononce ta demande en français.</Text>
              <Text style={styles.drawerSectionTitle}>2. COMMANDES DE NAVIGATION</Text>
              <Text style={styles.body}>Exemples : « Ouvre mon journal », « Va à l'accueil », « Ouvre mes rêves », « Affiche mes lettres », « Retour ». HANI peut ouvrir les rubriques disponibles dans l'application.</Text>
              <Text style={styles.drawerSectionTitle}>3. MUSIQUE ET PLAYLIST 🎵</Text>
              <Text style={styles.body}>Importe tes chansons dans Playlist. Tu peux ensuite dire : « Joue une chanson », « Mets en pause », « Reprends la musique », « Chanson suivante », « Chanson précédente », « Active le mode aléatoire » ou « Répète la chanson ». La lecture utilise les fichiers ajoutés à ta playlist.</Text>
              <Text style={styles.drawerSectionTitle}>4. LAMPE TORCHE 🔦</Text>
              <Text style={styles.body}>Selon les autorisations et la compatibilité du téléphone, dis « Allume la lampe torche » ou « Éteins la lampe torche ». Si Android demande une autorisation, accepte-la.</Text>
              <Text style={styles.drawerSectionTitle}>5. STUDIO VOCAL 🎙️</Text>
              <Text style={styles.body}>Dans le menu latéral de HANI AI, ouvre Studio vocal HANI. Choisis un ton (doux, professionnel, joyeux, mystérieux ou direct), actualise les voix installées puis sélectionne une voix française disponible. Ajuste la vitesse et la hauteur, puis utilise l'aperçu. Les voix dépendent du moteur vocal installé sur Android.</Text>
              <Text style={styles.drawerSectionTitle}>6. LECTURE ET CONVERSATION VOCALES</Text>
              <Text style={styles.body}>Active Lecture vocale automatique pour entendre les réponses de HANI. Conversation continue permet d'enchaîner les demandes vocales. Tu peux désactiver ces options depuis les réglages de HANI AI.</Text>
              <Text style={styles.drawerSectionTitle}>7. MÉMOIRE 🧠</Text>
              <Text style={styles.body}>Ouvre Mémoire pour consulter ou modifier les informations conservées. Pour ajouter un souvenir, demande explicitement : « HANI, souviens-toi que… ». Pour connaître les souvenirs enregistrés, demande-lui ce qu'elle sait de toi. N'y enregistre pas de mots de passe ni d'informations sensibles.</Text>
              <Text style={styles.drawerSectionTitle}>8. CONSEILS SI UNE COMMANDE NE FONCTIONNE PAS</Text>
              <Text style={styles.body}>Parle clairement, vérifie la connexion Internet pour les réponses IA, autorise le microphone ou la caméra si nécessaire, et vérifie que ta playlist contient des fichiers audio. Certaines fonctions dépendent des capacités et des réglages de ton téléphone.</Text>
              <View style={{ backgroundColor: PINK, borderRadius: 16, padding: 14, marginTop: 12 }}>
                <Text style={styles.drawerSettingTitle}>Astuce 💗</Text>
                <Text style={styles.body}>Tu peux écrire les mêmes commandes que celles que tu prononces. HANI comprend aussi les formulations naturelles : pas besoin de réciter une phrase exacte.</Text>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal visible={memoryModalVisible} animationType="slide" transparent onRequestClose={() => setMemoryModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <ScrollView style={styles.memorySheet} contentContainerStyle={styles.memorySheetContent} keyboardShouldPersistTaps="handled">
            <Pressable style={styles.close} onPress={() => setMemoryModalVisible(false)}><Text style={styles.closeText}>Fermer ✕</Text></Pressable>
            <Text style={styles.storyTitle}>La mémoire de HANI AI 🧠</Text>
            <Text style={styles.body}>Écris ici les informations que tu souhaites conserver. Tu peux dire « Souviens-toi que… » ou « Retiens que… » pour ajouter un souvenir. HANI IA ne mémorise plus automatiquement les préférences ordinaires : elle attend une demande explicite. Dis « Qu’est-ce que tu sais de moi ? » pour consulter ta mémoire, « Oublie… » pour retirer un souvenir précis, ou « Efface toute ma mémoire » pour tout supprimer après confirmation. Tu peux aussi modifier ces informations ici.</Text>
            <TextInput value={memoryDraft} onChangeText={setMemoryDraft} multiline textAlignVertical="top" maxLength={5000} placeholder="Ex. J'aime les réponses courtes et douces..." placeholderTextColor="#A98796" style={[styles.input, styles.memoryInput]} />
            <Text style={styles.memoryCounter}>{memoryDraft.length}/5000 caractères · Conservée sur cet appareil</Text>
            <View style={styles.memoryToggleRow}>
              <View style={{flex:1}}>
                <Text style={styles.memoryToggleTitle}>Autoriser l’accès à mon journal</Text>
                <Text style={styles.body}>Si activé, les cinq dernières pages de ton journal seront envoyées à Gemini avec tes messages pour aider HANI AI à se souvenir du contexte. Désactivé par défaut.</Text>
              </View>
              <Switch value={useDiaryContext} onValueChange={async value => {
                setUseDiaryContext(value);
                try { await AsyncStorage.setItem('hani_ai_use_diary_context', value ? 'true' : 'false'); } catch (error) {}
              }} trackColor={{false:'#DCC8D1',true:'#D88EAC'}} thumbColor="#FFFFFF" />
            </View>
            <Pressable style={styles.primaryButton} onPress={saveHaniMemory}><Text style={styles.primaryText}>Enregistrer ma mémoire</Text></Pressable>
            <Pressable style={styles.memoryClearButton} onPress={clearHaniMemory}><Text style={styles.memoryClearText}>Effacer les informations mémorisées</Text></Pressable>
            <Pressable style={styles.memoryClearButton} onPress={clearHaniChat}><Text style={styles.memoryClearText}>Effacer l’historique des conversations</Text></Pressable>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
  const screens = {'Accueil':renderHome, 'Journal':renderJournal, 'Galerie':renderGallery, 'Chronologie':renderTimeline, 'Livre de vie':renderLifeBook, 'Carte des souvenirs':renderMemoryMap, 'Motivation':renderMotivation, 'Humeur':renderMood, 'Mes rêves':renderDreams, 'Lettres':renderLetters, 'HANI AI':renderHaniAI};

  if (launchVisible) {
    return (
      <View style={styles.launchScreen}>
        <StatusBar barStyle="light-content" backgroundColor="#24131D" />
        <View style={styles.launchStars}>
          <Text style={[styles.launchStar, { top: '17%', left: '17%' }]}>✦</Text>
          <Text style={[styles.launchStar, { top: '25%', right: '16%', fontSize: 12 }]}>✧</Text>
          <Text style={[styles.launchStar, { bottom: '24%', left: '22%', fontSize: 11 }]}>✧</Text>
          <Text style={[styles.launchStar, { bottom: '19%', right: '20%' }]}>✦</Text>
        </View>
        <Animated.View style={[styles.launchGlow, { opacity: launchGlow }]} />
        <Animated.View style={[styles.launchContent, { opacity: launchOpacity, transform: [{ scale: launchScale }] }]}>
          <View style={styles.launchLogoFrame}>
            <Image source={require('./assets/icon.png')} style={styles.launchLogo} resizeMode="contain" />
          </View>
          <Text style={styles.launchBrand}>HANI'S DIARY</Text>
          <Text style={styles.launchTagline}>Chaque jour mérite son histoire.</Text>
          <View style={styles.launchLoadingTrack}><View style={styles.launchLoadingFill} /></View>
        </Animated.View>
        <Text style={styles.launchFooter}>TON JARDIN SECRET</Text>
      </View>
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
    <SafeAreaView style={[styles.safe, { backgroundColor: themePalette.background }]}>
      <StatusBar barStyle="dark-content" backgroundColor={themePalette.background} />
      {torchEnabled && <CameraView style={styles.torchCamera} facing="back" enableTorch active onCameraReady={() => {}} />}
      {Platform.OS === 'ios' ? (
        <KeyboardAvoidingView
          style={[styles.main, { backgroundColor: themePalette.background }]}
          behavior="padding"
          keyboardVerticalOffset={0}
        >
          {screens[tab]()}
        </KeyboardAvoidingView>
      ) : (
        <KeyboardAvoidingView
          style={[styles.main, { backgroundColor: themePalette.background }]}
          behavior="height"
          enabled={tab === 'HANI AI' || tab === 'Journal'}
          keyboardVerticalOffset={0}
        >
          {screens[tab]()}
        </KeyboardAvoidingView>
      )}
      <Modal visible={drawerVisible} animationType="none" transparent onRequestClose={() => setDrawerVisible(false)}>
        <View style={styles.drawerBackdrop}>
          <Animated.View pointerEvents="none" style={[styles.drawerScrimLayer, { opacity: drawerBackdropOpacity }]} />
          <Pressable style={styles.drawerScrim} onPress={() => setDrawerVisible(false)} />
          <Animated.View style={[styles.drawerPanel, { backgroundColor: themePalette.background, transform: [{ translateX: drawerTranslateX }] }]}>
            <View style={styles.drawerHeader}>
              <Image source={require('./assets/icon.png')} style={styles.drawerLogo} resizeMode="contain" />
              <Text style={styles.drawerBrand}>HANI'S DIARY</Text>
              <Text style={styles.drawerSubtitle}>Ton jardin secret 💗</Text>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.drawerItems}>
              {[{n:'Accueil',p:require('./assets/accueil.png')},{n:'Journal',p:require('./assets/journal.png')},{n:'Motivation',p:require('./assets/motivation.png')},{n:'Humeur',p:require('./assets/humeur.png')},{n:'Mes rêves',p:require('./assets/reves.png')},{n:'Lettres',p:require('./assets/lettres.png')},{n:'HANI AI',i:'✿'}].map(item => (
                <Pressable key={item.n} style={[styles.drawerItem, tab === item.n && styles.drawerItemActive]} onPress={() => navigateTo(item.n)}>
                  {item.n === 'HANI AI' ? <Image source={require('./assets/hani-avatar.jpg')} style={styles.drawerAvatar} /> : <Image source={item.p} style={styles.drawerPhoto} />}
                  <Text style={[styles.drawerLabel, tab === item.n && styles.drawerLabelActive]}>{item.n}</Text>
                  <Text style={styles.drawerArrow}>›</Text>
                </Pressable>
              ))}
              <Pressable style={styles.drawerItem} onPress={() => navigateTo('Galerie')}><Text style={styles.drawerIcon}>🖼️</Text><Text style={styles.drawerLabel}>Galerie des souvenirs</Text><Text style={styles.drawerArrow}>›</Text></Pressable>
              <Pressable style={styles.drawerItem} onPress={() => navigateTo('Chronologie')}><Text style={styles.drawerIcon}>🕰️</Text><Text style={styles.drawerLabel}>Chronologie de ma vie</Text><Text style={styles.drawerArrow}>›</Text></Pressable>
              <Pressable style={styles.drawerItem} onPress={() => navigateTo('Livre de vie')}><Text style={styles.drawerIcon}>📚</Text><Text style={styles.drawerLabel}>Mon livre de vie PDF</Text><Text style={styles.drawerArrow}>›</Text></Pressable>
              <Pressable style={styles.drawerItem} onPress={() => navigateTo('Carte des souvenirs')}><Text style={styles.drawerIcon}>🗺️</Text><Text style={styles.drawerLabel}>Carte de mes souvenirs</Text><Text style={styles.drawerArrow}>›</Text></Pressable>
              <Text style={styles.drawerSectionTitle}>TON ESPACE PERSONNEL</Text>
              <Pressable style={styles.drawerAction} onPress={openPrivateVault}><Text style={styles.drawerActionIcon}>🔐</Text><Text style={styles.drawerActionText}>Coffre-fort privé</Text><Text style={styles.drawerActionCount}>{vaultItems.length}</Text></Pressable>
              <Pressable style={styles.drawerAction} onPress={() => { setDrawerVisible(false); setAppearanceModalVisible(true); }}>
                <Text style={styles.drawerActionIcon}>◐</Text><Text style={styles.drawerActionText}>Personnaliser l’apparence</Text><Text style={styles.drawerActionCount}>{themePalette.label}</Text>
              </Pressable>
              <Pressable style={styles.drawerAction} onPress={() => { setDrawerVisible(false); Alert.alert('Sauvegarde et restauration', 'Protège tes souvenirs en créant une sauvegarde complète, puis restaure-la depuis un fichier.', [{ text: 'Annuler', style: 'cancel' }, { text: 'Sauvegarder', onPress: exportDiaryBackup }, { text: 'Restaurer', onPress: restoreDiaryBackup }]); }}>
                <Text style={styles.drawerActionIcon}>▣</Text><Text style={styles.drawerActionText}>Sauvegarde et restauration</Text><Text style={styles.drawerActionCount}>{backupBusy ? '…' : '›'}</Text>
              </Pressable>
              <Pressable style={styles.drawerAction} onPress={lockDiaryNow}>
                <Text style={styles.drawerActionIcon}>♙</Text><Text style={styles.drawerActionText}>Verrouiller maintenant</Text><Text style={styles.drawerActionCount}>PIN</Text>
              </Pressable>
              <Text style={styles.drawerSectionTitle}>TON RYTHME</Text>
              <Pressable style={styles.drawerAction} onPress={() => { setDrawerVisible(false); setReminderModalVisible(true); }}>
                <Text style={styles.drawerActionIcon}>◷</Text>
                <Text style={styles.drawerActionText}>Rappels d’écriture</Text>
                <Text style={styles.drawerActionCount}>{reminderEnabled ? reminderTime : 'Off'}</Text>
              </Pressable>
              {tab === 'HANI AI' && <>
                <Pressable style={styles.drawerAction} onPress={() => { setDrawerVisible(false); setHaniGuideVisible(true); }}><Text style={styles.drawerActionIcon}>📘</Text><Text style={styles.drawerActionText}>Mode d'emploi de HANI IA</Text><Text style={styles.drawerActionCount}>›</Text></Pressable>
                <Pressable style={styles.drawerAction} onPress={startNewConversation}><Text style={styles.drawerActionIcon}>＋</Text><Text style={styles.drawerActionText}>Nouvelle conversation</Text></Pressable>
                <Pressable style={styles.drawerAction} onPress={() => { setDrawerVisible(false); setChatHistoryVisible(true); }}><Text style={styles.drawerActionIcon}>◷</Text><Text style={styles.drawerActionText}>Mes conversations</Text><Text style={styles.drawerActionCount}>{chatSessions.length}</Text></Pressable>
                <Text style={styles.drawerSectionTitle}>RÉGLAGES DE HANI AI</Text>
                <Pressable style={styles.drawerAction} onPress={openVoiceStudio}><Text style={styles.drawerActionIcon}>🎙️</Text><Text style={styles.drawerActionText}>Studio vocal HANI</Text><Text style={styles.drawerActionCount}>›</Text></Pressable>
                <View style={styles.drawerSettingRow}>
                  <View style={styles.drawerSettingText}>
                    <Text style={styles.drawerSettingTitle}>Lecture vocale automatique</Text>
                    <Text style={styles.drawerSettingDescription}>HANI AI lit ses réponses à voix haute.</Text>
                  </View>
                  <Switch value={autoSpeak} onValueChange={async value => {
                    setAutoSpeak(value);
                    try { await AsyncStorage.setItem('hani_ai_auto_speak', value ? 'true' : 'false'); } catch (error) {}
                    if (!value) {
                      await stopHaniSpeech();
                      if (continuousConversationRef.current && !voiceListening) startVoiceRecognition();
                    }
                  }} trackColor={{false:'#DCC8D1',true:'#D88EAC'}} thumbColor="#FFFFFF" />
                </View>
                <View style={styles.drawerSettingRow}>
                  <View style={styles.drawerSettingText}>
                    <Text style={styles.drawerSettingTitle}>Conversation continue</Text>
                    <Text style={styles.drawerSettingDescription}>HANI AI écoute tes demandes et peut ouvrir des rubriques, ajouter un souvenir ou un objectif et noter ton humeur à la voix.</Text>
                  </View>
                  <Switch value={continuousConversation} onValueChange={async value => {
                    setContinuousConversation(value);
                    try { await AsyncStorage.setItem('hani_ai_continuous_conversation', value ? 'true' : 'false'); } catch (error) {}
                    if (value) { setDrawerVisible(false); startVoiceRecognition(); }
                    else { setVoiceFinalTranscript(''); if (voiceListening) ExpoSpeechRecognitionModule.stop(); }
                  }} trackColor={{false:'#DCC8D1',true:'#D88EAC'}} thumbColor="#FFFFFF" />
                </View>
              </>}
            </ScrollView>
            <Text style={styles.drawerFooter}>Un espace rien qu'à toi · Version 1.0</Text>
          </Animated.View>
        </View>
      </Modal>
      <Modal visible={appearanceModalVisible} animationType="slide" transparent onRequestClose={() => setAppearanceModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.memorySheet}>
            <Pressable style={styles.close} onPress={() => setAppearanceModalVisible(false)}><Text style={styles.closeText}>Fermer ✕</Text></Pressable>
            <Text style={styles.storyTitle}>Personnaliser HANI’S DIARY</Text>
            <Text style={styles.body}>Choisis l’ambiance de ton espace. Ton choix est conservé sur ce téléphone.</Text>
            {Object.entries(DIARY_THEMES).map(([key, theme]) => (
              <Pressable key={key} onPress={() => saveDiaryTheme(key)} style={[styles.drawerSettingRow, { borderColor: themeChoice === key ? theme.accent : theme.border, backgroundColor: theme.soft }]}>
                <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: theme.accent }} />
                <View style={{ flex: 1 }}><Text style={[styles.drawerSettingTitle, { color: theme.accent }]}>{theme.label}</Text><Text style={styles.drawerSettingDescription}>{key === 'rose' ? 'Doux et romantique' : key === 'lavande' ? 'Calme et apaisant' : 'Frais et lumineux'}</Text></View>
                <Text style={[styles.drawerSettingTitle, { color: theme.accent }]}>{themeChoice === key ? '✓ Actif' : 'Choisir'}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Modal>
      <Modal visible={voiceStudioVisible} animationType="slide" transparent onRequestClose={() => setVoiceStudioVisible(false)}>
        <View style={styles.modalBackdrop}><View style={styles.memorySheet}>
          <Pressable style={styles.close} onPress={() => setVoiceStudioVisible(false)}><Text style={styles.closeText}>Fermer ✕</Text></Pressable>
          <Text style={styles.storyTitle}>Studio vocal HANI 🎙️</Text>
          <Text style={styles.body}>Les voix proposées dépendent du moteur vocal Android et des langues installées sur ton téléphone.</Text>
          <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.drawerSectionTitle}>STYLE DE RÉPONSE</Text>
            {[
              { id: 'douce', label: 'Douce et chaleureuse' }, { id: 'professionnelle', label: 'Professionnelle' },
              { id: 'joyeuse', label: 'Joyeuse et encourageante' }, { id: 'mysterieuse', label: 'Mystérieuse / cinématique' }, { id: 'directe', label: 'Directe et concise' }
            ].map(item => <Pressable key={item.id} onPress={() => updateVoiceSettings({ tone: item.id })} style={[styles.drawerSettingRow, voiceSettings.tone === item.id && { backgroundColor: PINK, borderColor: '#D88EAC' }]}><Text style={[styles.drawerSettingTitle, { flex: 1 }]}>{item.label}</Text><Text style={styles.drawerSettingTitle}>{voiceSettings.tone === item.id ? '✓' : 'Choisir'}</Text></Pressable>)}
            <Text style={styles.drawerSectionTitle}>VOIX INSTALLÉES</Text>
            <Pressable onPress={async () => { try { const voices = await Speech.getAvailableVoicesAsync(); setAvailableSpeechVoices(Array.isArray(voices) ? voices : []); } catch (error) { Alert.alert('Voix', 'Impossible de lire les voix installées.'); } }} style={styles.entryEditButton}><Text style={styles.entryEditText}>Actualiser les voix du téléphone</Text></Pressable>
            {availableSpeechVoices.filter(item => !item.language || item.language.toLowerCase().startsWith('fr')).map(item => <Pressable key={item.identifier} onPress={() => updateVoiceSettings({ voice: item.identifier, language: item.language || 'fr-FR' })} style={[styles.drawerSettingRow, voiceSettings.voice === item.identifier && { backgroundColor: PINK, borderColor: '#D88EAC' }]}><View style={{ flex: 1 }}><Text style={styles.drawerSettingTitle}>{item.name || item.identifier}</Text><Text style={styles.drawerSettingDescription}>{item.language || 'Langue non précisée'}{item.quality ? ' · ' + item.quality : ''}</Text></View><Text style={styles.drawerSettingTitle}>{voiceSettings.voice === item.identifier ? '✓' : 'Choisir'}</Text></Pressable>)}
            {!availableSpeechVoices.length && <Text style={styles.body}>Aucune liste de voix chargée. Appuie sur « Actualiser les voix » pour détecter les voix installées.</Text>}
            <Text style={styles.drawerSectionTitle}>RYTHME ET TIMBRE</Text>
            <View style={styles.drawerSettingRow}><View style={{ flex: 1 }}><Text style={styles.drawerSettingTitle}>Vitesse : {voiceSettings.rate.toFixed(2)}</Text><Text style={styles.drawerSettingDescription}>Plus lent ou plus rapide</Text></View><Pressable onPress={() => updateVoiceSettings({ rate: Math.max(0.65, Number((voiceSettings.rate - 0.1).toFixed(2))) })} style={styles.musicControl}><Text style={styles.musicControlText}>−</Text></Pressable><Pressable onPress={() => updateVoiceSettings({ rate: Math.min(1.35, Number((voiceSettings.rate + 0.1).toFixed(2))) })} style={styles.musicControl}><Text style={styles.musicControlText}>＋</Text></Pressable></View>
            <View style={styles.drawerSettingRow}><View style={{ flex: 1 }}><Text style={styles.drawerSettingTitle}>Hauteur : {voiceSettings.pitch.toFixed(2)}</Text><Text style={styles.drawerSettingDescription}>Timbre plus grave ou plus aigu</Text></View><Pressable onPress={() => updateVoiceSettings({ pitch: Math.max(0.7, Number((voiceSettings.pitch - 0.1).toFixed(2))) })} style={styles.musicControl}><Text style={styles.musicControlText}>−</Text></Pressable><Pressable onPress={() => updateVoiceSettings({ pitch: Math.min(1.4, Number((voiceSettings.pitch + 0.1).toFixed(2))) })} style={styles.musicControl}><Text style={styles.musicControlText}>＋</Text></Pressable></View>
            <Pressable style={styles.primaryButton} onPress={previewHaniVoice}><Text style={styles.primaryText}>▶ Écouter un aperçu</Text></Pressable>
            <Pressable style={styles.entryCancelButton} onPress={() => updateVoiceSettings({ voice: null, language: 'fr-FR', rate: 0.94, pitch: 1.02, tone: 'douce' })}><Text style={styles.entryEditText}>Rétablir les réglages par défaut</Text></Pressable>
          </ScrollView>
        </View></View>
      </Modal>
      <Modal visible={vaultModalVisible} animationType="slide" transparent onRequestClose={() => { setVaultModalVisible(false); setVaultUnlocked(false); }}>
        <View style={styles.modalBackdrop}><View style={styles.memorySheet}>
          <Pressable style={styles.close} onPress={() => { setVaultModalVisible(false); setVaultUnlocked(false); }}><Text style={styles.closeText}>Fermer ✕</Text></Pressable>
          <Text style={styles.storyTitle}>Coffre-fort privé 🔐</Text>
          {!vaultUnlocked ? <><Text style={styles.body}>Confirme ton code PIN HANI’S DIARY pour ouvrir cet espace.</Text>
            <TextInput value={vaultPinInput} onChangeText={value => setVaultPinInput(value.replace(/[^0-9]/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry maxLength={4} placeholder="••••" placeholderTextColor="#C49AAA" style={styles.pinInput} />
            <Pressable style={styles.primaryButton} onPress={unlockPrivateVault}><Text style={styles.primaryText}>Déverrouiller</Text></Pressable></> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.memorySheetContent}>
            <Text style={styles.body}>Espace séparé pour tes notes personnelles, protégé par le PIN de l’application. Les notes restent stockées localement sur ce téléphone.</Text>
            <TextInput value={vaultDraft} onChangeText={setVaultDraft} multiline textAlignVertical="top" placeholder="Écris une note à garder à part…" placeholderTextColor="#A98796" style={[styles.input, styles.memoryInput]} />
            <Pressable style={styles.primaryButton} onPress={savePrivateNote}><Text style={styles.primaryText}>Conserver cette note</Text></Pressable>
            <Text style={styles.sectionTitle}>Mes notes privées ({vaultItems.length})</Text>
            {vaultItems.length === 0 ? <Text style={styles.empty}>Aucune note privée pour le moment.</Text> : vaultItems.map(item => <View key={item.id} style={styles.entryCard}><Text style={styles.entryDate}>{item.date}</Text><Text style={styles.body}>{item.text}</Text><Pressable style={styles.deleteButton} onPress={() => deletePrivateNote(item.id)}><Text style={styles.deleteText}>Supprimer</Text></Pressable></View>)}
          </ScrollView>}
        </View></View>
      </Modal>
      <Modal visible={reminderModalVisible} animationType="slide" transparent onRequestClose={() => setReminderModalVisible(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.modalBackdrop}>
            <View style={styles.reminderSheet}>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.reminderScrollContent}>
                <Pressable style={styles.close} onPress={() => setReminderModalVisible(false)}><Text style={styles.closeText}>Fermer ✕</Text></Pressable>
                <Text style={styles.reminderTitle}>Un rendez-vous avec toi 💗</Text>
            <Text style={styles.body}>Choisis quand HANI’S DIARY doit te rappeler de prendre un moment pour écrire.</Text>
            <View style={styles.reminderToggleRow}>
              <View style={{flex:1}}>
                <Text style={styles.drawerSettingTitle}>Activer les rappels</Text>
                <Text style={styles.drawerSettingDescription}>Notification locale, même lorsque l’application est fermée.</Text>
              </View>
              <Switch value={reminderEnabled} onValueChange={setReminderEnabled} trackColor={{false:'#DCC8D1',true:'#D88EAC'}} thumbColor="#FFFFFF" />
            </View>
            <Text style={styles.reminderLabel}>HEURE DU RAPPEL</Text>
            <TextInput value={reminderTime} onChangeText={setReminderTime} placeholder="20:00" keyboardType="numbers-and-punctuation" maxLength={5} style={styles.input} />
            <Text style={styles.reminderLabel}>FRÉQUENCE</Text>
            <View style={styles.reminderChoiceRow}>
              <Pressable style={[styles.reminderChoice, reminderFrequency === 'daily' && styles.reminderChoiceActive]} onPress={() => setReminderFrequency('daily')}><Text style={styles.reminderChoiceText}>Chaque jour</Text></Pressable>
              <Pressable style={[styles.reminderChoice, reminderFrequency === 'weekly' && styles.reminderChoiceActive]} onPress={() => setReminderFrequency('weekly')}><Text style={styles.reminderChoiceText}>Chaque semaine</Text></Pressable>
            </View>
            {reminderFrequency === 'weekly' && <>
              <Text style={styles.reminderLabel}>JOUR DE LA SEMAINE</Text>
              <View style={styles.reminderChoiceRow}>
                {[{n:'Dim',v:1},{n:'Lun',v:2},{n:'Mar',v:3},{n:'Mer',v:4},{n:'Jeu',v:5},{n:'Ven',v:6},{n:'Sam',v:7}].map(day => <Pressable key={day.v} style={[styles.reminderDay, reminderWeekday === day.v && styles.reminderChoiceActive]} onPress={() => setReminderWeekday(day.v)}><Text style={styles.reminderChoiceText}>{day.n}</Text></Pressable>)}
              </View>
            </>}
                <Pressable style={styles.primaryButton} onPress={saveWritingReminder}><Text style={styles.primaryText}>Enregistrer le rappel</Text></Pressable>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
  safe:{flex:1,backgroundColor:PALE}, torchCamera:{position:'absolute',top:0,left:0,width:3,height:3,opacity:0}, main:{flex:1}, page:{flex:1},content:{paddingHorizontal:16,paddingTop:18,paddingBottom:34,flexGrow:1},
  launchScreen:{flex:1,backgroundColor:'#24131D',alignItems:'center',justifyContent:'center',overflow:'hidden'},
  launchStars:{...StyleSheet.absoluteFillObject},
  launchStar:{position:'absolute',fontSize:16,color:'#F6C6D9',opacity:0.8},
  launchGlow:{position:'absolute',width:270,height:270,borderRadius:135,backgroundColor:'#A94F78',shadowColor:'#F3A9C8',shadowOpacity:0.9,shadowRadius:55,elevation:20},
  launchContent:{alignItems:'center',justifyContent:'center'},
  launchLogoFrame:{width:154,height:154,borderRadius:42,backgroundColor:'#FFF7FA',borderWidth:2,borderColor:'#F2B9D0',alignItems:'center',justifyContent:'center',padding:9,shadowColor:'#F3A9C8',shadowOpacity:0.45,shadowRadius:28,elevation:16},
  launchLogo:{width:'100%',height:'100%',borderRadius:32},
  launchBrand:{fontSize:25,fontWeight:'900',letterSpacing:3.2,color:'#FFF7FA',marginTop:30},
  launchTagline:{fontSize:13,letterSpacing:0.5,color:'#E9B8CB',marginTop:10},
  launchLoadingTrack:{width:112,height:3,borderRadius:3,backgroundColor:'rgba(255,255,255,0.18)',overflow:'hidden',marginTop:30},
  launchLoadingFill:{width:'72%',height:3,borderRadius:3,backgroundColor:'#F3A9C8',alignSelf:'center'},
  launchFooter:{position:'absolute',bottom:38,fontSize:9,fontWeight:'800',letterSpacing:2.5,color:'#C995AA'},
  authScreen:{flex:1,justifyContent:'center',padding:28,backgroundColor:PALE},
  disabledButton:{opacity:0.6},
  authFlower:{fontSize:58,color:'#D88EAC',textAlign:'center',marginBottom:14},
  authTitle:{fontSize:25,fontWeight:'900',color:'#63364A',textAlign:'center',marginTop:22},
  authDescription:{fontSize:14,lineHeight:22,color:'#806675',textAlign:'center',marginTop:10,marginBottom:22},
  pinInput:{backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#EED5E0',borderRadius:16,padding:17,color:'#593A49',fontSize:25,letterSpacing:12,textAlign:'center',marginBottom:12},
  biometricButton:{padding:15,borderRadius:15,alignItems:'center',borderWidth:1,borderColor:'#DDB7C7',marginTop:12},
  biometricText:{color:DEEP,fontWeight:'700',fontSize:13},
  authFootnote:{fontSize:11,color:'#A98796',textAlign:'center',marginTop:28},
  header:{paddingTop:48,paddingBottom:18,position:'relative',backgroundColor:PALE,zIndex:5,elevation:3},headerTop:{flexDirection:'row',alignItems:'center',gap:12,paddingRight:38},headerTitles:{flex:1,minWidth:0},menuButton:{width:44,height:44,borderRadius:14,backgroundColor:'#F7DCE7',alignItems:'center',justifyContent:'center',flexShrink:0},menuButtonText:{fontSize:22,color:DEEP,fontWeight:'800'},brand:{fontSize:20,fontWeight:'900',letterSpacing:1.5,color:DEEP,flexShrink:1},subtitle:{fontSize:12,color:'#987080',marginTop:5,flexShrink:1},flower:{position:'absolute',right:2,top:8,fontSize:30,color:'#D88EAC'},
  welcome:{backgroundColor:PINK,borderRadius:25,padding:22,marginBottom:18}, eyebrow:{fontSize:10,fontWeight:'800',letterSpacing:1.5,color:DEEP}, welcomeTitle:{fontSize:27,fontWeight:'800',color:'#63364A',marginTop:10,lineHeight:34}, body:{fontSize:13,lineHeight:21,color:'#806675',marginTop:7}, primaryButton:{backgroundColor:DEEP,padding:15,borderRadius:15,alignItems:'center',marginTop:17}, primaryText:{color:'#FFFFFF',fontWeight:'700',fontSize:14},
  statRow:{flexDirection:'row',gap:12,marginBottom:18}, stat:{flex:1,backgroundColor:'#FFFFFF',borderRadius:18,padding:16,borderWidth:1,borderColor:'#F2DFE7'},statNumber:{fontSize:25,fontWeight:'800',color:DEEP},statLabel:{fontSize:11,color:'#987080',marginTop:3},
  featureCard:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#FFFFFF',padding:17,borderRadius:19,borderWidth:1,borderColor:'#F2DFE7'},featureIcon:{fontSize:30},featurePhoto:{width:48,height:48,borderRadius:13},quickPhoto:{width:58,height:58,borderRadius:15,marginBottom:5},navPhoto:{width:25,height:25,borderRadius:8,opacity:0.72},navPhotoActive:{opacity:1,borderWidth:1.5,borderColor:'#D88EAC'},drawerPhoto:{width:34,height:34,borderRadius:10,marginRight:4},cardTitle:{fontSize:15,fontWeight:'800',color:'#63364A',marginTop:3},arrow:{fontSize:27,color:'#C17F9D',paddingHorizontal:5},sectionTitle:{fontSize:18,fontWeight:'800',color:'#63364A',marginTop:23,marginBottom:13},quickGrid:{flexDirection:'row',flexWrap:'wrap',gap:10},quick:{width:'47%',backgroundColor:'#FFFFFF',borderRadius:17,padding:14,borderWidth:1,borderColor:'#F2DFE7',flexGrow:1,flexShrink:1},quickIcon:{fontSize:23},quickText:{fontSize:12,fontWeight:'700',color:DEEP,marginTop:7},
  mediaActions:{flexDirection:'row',flexWrap:'wrap',gap:9,marginBottom:12},mediaActionButton:{backgroundColor:'#F7DCE7',borderRadius:13,paddingVertical:12,paddingHorizontal:14,borderWidth:1,borderColor:'#EED5E0'},mediaActionRecording:{backgroundColor:'#F4B7C9',borderColor:'#C85C7D'},mediaActionText:{fontSize:12,fontWeight:'800',color:'#7D4059'},recordingHint:{fontSize:11,color:'#B42345',marginBottom:12,fontWeight:'700'},attachmentDraftList:{backgroundColor:'#FFFFFF',borderRadius:14,padding:12,marginBottom:12,borderWidth:1,borderColor:'#F2DFE7'},attachmentHeading:{fontSize:12,fontWeight:'900',color:'#7D4059',marginBottom:7},attachmentDraftRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingVertical:6},attachmentDraftText:{fontSize:11,color:'#806675',flex:1},attachmentRemove:{fontSize:11,color:'#B42345',fontWeight:'800',padding:5},savedMediaBlock:{marginTop:12},savedJournalImage:{width:'100%',height:220,borderRadius:14,backgroundColor:'#F7DCE7'},savedVideo:{width:'100%',height:220,borderRadius:14,overflow:'hidden',backgroundColor:'#24131D'},savedVideoPlayer:{width:'100%',height:220},savedAudioButton:{alignSelf:'flex-start',backgroundColor:'#FBEAF1',borderRadius:13,paddingVertical:11,paddingHorizontal:14},savedAudioText:{fontSize:12,fontWeight:'800',color:'#7D4059'},input:{backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#EED5E0',borderRadius:15,padding:15,color:'#593A49',fontSize:14,marginBottom:12},textArea:{minHeight:155},entryEditButton:{alignSelf:'flex-start',marginTop:12,paddingVertical:9,paddingHorizontal:12,borderRadius:12,backgroundColor:'#F7DCE7'},entryEditText:{color:'#7D4059',fontWeight:'800',fontSize:12},entryCancelButton:{alignSelf:'center',padding:10},empty:{color:'#987080',fontSize:13,lineHeight:21,backgroundColor:'#FFFFFF',padding:18,borderRadius:16,marginTop:8},entryCard:{backgroundColor:'#FFFFFF',padding:17,borderRadius:17,marginBottom:12,borderWidth:1,borderColor:'#F2DFE7'},entryDate:{fontSize:10,color:'#B17D94',fontWeight:'700',marginBottom:5},
  moodToday:{flexDirection:'row',alignItems:'center',gap:14,backgroundColor:'#F7DCE7',padding:17,borderRadius:17},moodTodayEmoji:{fontSize:34},moodTodayText:{fontSize:16,fontWeight:'800',color:'#7D4059'},moodHistoryCard:{flexDirection:'row',alignItems:'center',gap:13,backgroundColor:'#FFFFFF',padding:15,borderRadius:16,marginBottom:9,borderWidth:1,borderColor:'#F2DFE7'},moodHistoryEmoji:{fontSize:27},
  motivationBanner:{backgroundColor:PINK,borderRadius:22,padding:20,marginBottom:18},bannerEmoji:{fontSize:28},bannerTitle:{fontSize:21,fontWeight:'800',color:'#63364A',marginTop:8},count:{fontSize:11,color:'#A27A8B',marginBottom:10,fontWeight:'700'},storyCard:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#FFFFFF',padding:14,borderRadius:17,marginBottom:10,borderWidth:1,borderColor:'#F2DFE7'},storyNumber:{width:42,height:42,borderRadius:14,backgroundColor:PINK,alignItems:'center',justifyContent:'center'},storyNumberText:{fontSize:14,fontWeight:'900',color:DEEP},category:{fontSize:9,fontWeight:'900',letterSpacing:1.2,color:'#B36F8C'},moodGrid:{flexDirection:'row',flexWrap:'wrap',gap:10},moodOption:{width:'31%',backgroundColor:'#FFFFFF',borderRadius:16,padding:13,alignItems:'center',borderWidth:1,borderColor:'#F2DFE7'},moodSelected:{backgroundColor:PINK,borderColor:'#D88EAC'},moodEmoji:{fontSize:27},nav:{flexDirection:'row',justifyContent:'space-around',backgroundColor:'#FFFFFF',paddingTop:10,paddingBottom:9,borderTopWidth:1,borderColor:'#F1DFE7'},navItem:{alignItems:'center',minWidth:55},navIcon:{fontSize:20,color:'#B99AA8'},navLabel:{fontSize:9,color:'#A78A98',marginTop:3},navActive:{color:DEEP,fontWeight:'900'},
  timelineCard:{flexDirection:'row',gap:12,backgroundColor:'#FFFFFF',padding:14,borderRadius:16,marginBottom:10,borderWidth:1,borderColor:'#F2DFE7'},timelineRail:{width:34,alignItems:'center'},timelineIcon:{fontSize:22},timelineLine:{width:2,flex:1,minHeight:22,backgroundColor:'#EED5E0',marginTop:5},memoryMap:{width:'100%',height:320,borderRadius:18,marginBottom:14,overflow:'hidden'},
  dashboardPanel:{backgroundColor:'#FFFFFF',borderRadius:20,padding:16,marginBottom:16,borderWidth:1,borderColor:'#F2DFE7'},dashboardGrid:{flexDirection:'row',flexWrap:'wrap',gap:10},dashboardMetric:{width:'47%',flexGrow:1,backgroundColor:'#FFF7FA',borderRadius:14,padding:13},dashboardNumber:{fontSize:23,fontWeight:'900',color:DEEP},dashboardLabel:{fontSize:11,color:'#987080',marginTop:3},dashboardProgressTrack:{height:8,borderRadius:8,backgroundColor:'#F2DFE7',overflow:'hidden',marginTop:16},dashboardProgressFill:{height:8,borderRadius:8,backgroundColor:DEEP},dashboardHint:{fontSize:11,color:'#987080',marginTop:8},galleryCard:{backgroundColor:'#FFFFFF',borderRadius:17,padding:13,marginBottom:12,borderWidth:1,borderColor:'#F2DFE7'},galleryImage:{width:'100%',height:190,borderRadius:13,backgroundColor:'#F7DCE7'},galleryAudio:{backgroundColor:'#FBEAF1',borderRadius:14,padding:18,alignItems:'center'},
  goalSummary:{backgroundColor:'#F7DCE7',padding:13,borderRadius:14,marginTop:14},goalSummaryText:{color:'#7D4059',fontWeight:'800',fontSize:12,textAlign:'center'},goalCard:{backgroundColor:'#FFFFFF',padding:15,borderRadius:17,marginBottom:10,borderWidth:1,borderColor:'#F2DFE7'},goalMain:{flexDirection:'row',alignItems:'center',gap:12},goalCheck:{fontSize:25,color:'#7D4059',width:30,textAlign:'center'},goalText:{fontSize:14,lineHeight:21,color:'#63364A',fontWeight:'700',flex:1},goalDone:{textDecorationLine:'line-through',color:'#A98796'},deleteButton:{alignSelf:'flex-end',paddingVertical:8,paddingHorizontal:10,marginTop:5},deleteText:{fontSize:11,color:'#B36F8C',fontWeight:'700'},
  chatScreen:{flex:1,minHeight:0,backgroundColor:PALE},chatHeader:{paddingHorizontal:12,paddingTop:Platform.OS === 'android' ? 40 : 20,paddingBottom:9,borderBottomWidth:1,borderColor:'#F1DFE7',backgroundColor:'#FFFFFF'},chatHeaderTop:{flexDirection:'row',alignItems:'center',gap:10,minHeight:46},chatHeaderTitles:{flex:1,minWidth:0},chatHeaderActions:{flexDirection:'row',alignItems:'center',gap:8,paddingTop:8,paddingRight:4},chatTitle:{fontSize:21,fontWeight:'900',letterSpacing:1,color:DEEP},chatSubtitle:{fontSize:11,color:'#987080',marginTop:3},chatList:{flex:1,minHeight:0},chatMessageRow:{flexDirection:'row',alignItems:'flex-end',gap:7},chatMessageRowUser:{justifyContent:'flex-end'},haniAvatar:{width:38,height:38,borderRadius:19,marginBottom:12,borderWidth:2,borderColor:'#E8B5C9'},speakButton:{alignSelf:'flex-start',marginTop:9,paddingVertical:7,paddingHorizontal:10,borderRadius:12,backgroundColor:'#FBEAF1'},speakButtonText:{fontSize:11,fontWeight:'800',color:DEEP},chatContent:{padding:16,paddingBottom:22},chatBubble:{maxWidth:'88%',padding:13,borderRadius:17,marginBottom:10},assistantBubble:{alignSelf:'flex-start',backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#F2DFE7',borderBottomLeftRadius:5},userBubble:{alignSelf:'flex-end',backgroundColor:DEEP,borderBottomRightRadius:5},chatBubbleText:{fontSize:14,lineHeight:21,color:'#634B57',flexShrink:1},userBubbleText:{color:'#FFFFFF'},chatError:{color:'#B42345',fontSize:11,lineHeight:16,paddingHorizontal:15,paddingBottom:7},chatComposer:{flexDirection:'row',alignItems:'flex-end',gap:8,paddingTop:12,paddingHorizontal:12,paddingBottom:Platform.OS === 'android' ? 36 : 12,backgroundColor:'#FFFFFF',borderTopWidth:1,borderColor:'#F1DFE7'},chatInput:{flex:1,maxHeight:110,minHeight:45,backgroundColor:'#FFF7FA',borderWidth:1,borderColor:'#EED5E0',borderRadius:16,paddingHorizontal:13,paddingVertical:11,color:'#593A49',fontSize:14},voiceButton:{width:46,height:46,borderRadius:15,backgroundColor:'#F7DCE7',borderWidth:1,borderColor:'#E8C2D2',alignItems:'center',justifyContent:'center'},voiceButtonActive:{backgroundColor:'#F4B7C9',borderColor:'#C85C7D'},voiceButtonText:{fontSize:20,color:DEEP,fontWeight:'900'},chatSend:{width:46,height:46,borderRadius:15,backgroundColor:DEEP,alignItems:'center',justifyContent:'center'},chatSendText:{fontSize:22,color:'#FFFFFF',fontWeight:'900'},
  drawerBackdrop:{flex:1,flexDirection:'row',backgroundColor:'transparent'},drawerScrimLayer:{...StyleSheet.absoluteFillObject,backgroundColor:'rgba(50,20,35,0.48)'},drawerScrim:{...StyleSheet.absoluteFillObject},drawerPanel:{width:'82%',maxWidth:320,height:'100%',backgroundColor:PALE,paddingTop:38,paddingHorizontal:18,paddingBottom:18,borderTopRightRadius:24,borderBottomRightRadius:24,elevation:18,shadowColor:'#51243A',shadowOffset:{width:8,height:0},shadowOpacity:0.22,shadowRadius:18},drawerHeader:{backgroundColor:PINK,borderRadius:20,padding:18,marginBottom:18,alignItems:'flex-start'},drawerLogo:{width:76,height:76,borderRadius:18,marginBottom:9},drawerBrand:{fontSize:19,fontWeight:'900',letterSpacing:1,color:DEEP,marginTop:6},drawerSubtitle:{fontSize:12,color:'#987080',marginTop:4},drawerItems:{paddingBottom:16},drawerAvatar:{width:30,height:30,borderRadius:15,marginRight:4,borderWidth:1.5,borderColor:'#E8B5C9'},drawerSectionTitle:{fontSize:10,fontWeight:'900',letterSpacing:1.2,color:'#B36F8C',marginTop:15,marginBottom:9,paddingHorizontal:4},drawerAction:{minHeight:48,flexDirection:'row',alignItems:'center',gap:11,paddingHorizontal:13,borderRadius:14,marginBottom:8,backgroundColor:'#FBEAF1',borderWidth:1,borderColor:'#EED5E0'},drawerActionIcon:{fontSize:22,color:DEEP,width:24,textAlign:'center'},drawerActionText:{fontSize:13,fontWeight:'800',color:DEEP,flex:1},drawerActionCount:{fontSize:11,fontWeight:'800',color:'#B36F8C'},chatSessionRow:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#FFFFFF',padding:15,borderRadius:15,marginBottom:9,borderWidth:1,borderColor:'#F2DFE7'},chatSessionTitle:{fontSize:13,fontWeight:'800',color:DEEP},chatSessionDate:{fontSize:10,color:'#A98796',marginTop:5},drawerSettingRow:{flexDirection:'row',alignItems:'center',gap:10,backgroundColor:'#FFFFFF',padding:12,borderRadius:15,marginBottom:9,borderWidth:1,borderColor:'#F2DFE7'},drawerSettingText:{flex:1,minWidth:0},drawerSettingTitle:{fontSize:12,fontWeight:'800',color:DEEP},drawerSettingDescription:{fontSize:10,lineHeight:15,color:'#987080',marginTop:4},drawerItem:{minHeight:52,flexDirection:'row',alignItems:'center',paddingHorizontal:13,borderRadius:14,marginBottom:7,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#F2DFE7'},drawerItemActive:{backgroundColor:PINK,borderColor:'#D88EAC'},drawerIcon:{fontSize:20,width:34},drawerLabel:{fontSize:14,fontWeight:'700',color:'#806675',flex:1},drawerLabelActive:{color:DEEP},drawerArrow:{fontSize:23,color:'#C17F9D'},drawerFooter:{fontSize:10,color:'#A98796',textAlign:'center',paddingTop:10},
  memoryButton:{paddingHorizontal:12,paddingVertical:10,borderRadius:13,backgroundColor:'#F7DCE7',flexShrink:0}, musicControls:{flexDirection:'row',justifyContent:'center',alignItems:'center',gap:18,marginTop:18,marginBottom:14},musicControl:{width:54,height:48,borderRadius:16,backgroundColor:'#F7DCE7',alignItems:'center',justifyContent:'center'},musicControlText:{fontSize:22,color:DEEP,fontWeight:'900'},musicOptions:{flexDirection:'row',gap:8},musicTrackRow:{flexDirection:'row',alignItems:'center',paddingVertical:12,paddingHorizontal:10,marginBottom:7,backgroundColor:'#FFFFFF',borderRadius:14,borderWidth:1,borderColor:'#F2DFE7'},musicTrackTitle:{fontSize:13,fontWeight:'800',color:DEEP},memoryButtonText:{fontSize:12,fontWeight:'800',color:DEEP},memorySheet:{backgroundColor:PALE,borderTopLeftRadius:26,borderTopRightRadius:26,paddingHorizontal:20,paddingTop:14,maxHeight:'90%',width:'100%'},memorySheetContent:{paddingBottom:30},memoryInput:{minHeight:130,maxHeight:220,textAlignVertical:'top'},memoryCounter:{fontSize:10,color:'#A98796',textAlign:'right',marginTop:-5,marginBottom:12},memoryToggleRow:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#FFFFFF',padding:14,borderRadius:16,marginVertical:12,borderWidth:1,borderColor:'#F2DFE7'},memoryToggleTitle:{fontSize:13,fontWeight:'800',color:DEEP},memoryClearButton:{padding:13,alignItems:'center',marginTop:5},memoryClearText:{fontSize:12,color:'#B36F8C',fontWeight:'700'},
  reminderSheet:{backgroundColor:PALE,borderTopLeftRadius:26,borderTopRightRadius:26,paddingHorizontal:20,paddingTop:14,paddingBottom:12,maxHeight:'92%',width:'100%'},reminderScrollContent:{paddingBottom:24},reminderTitle:{fontSize:23,fontWeight:'900',color:'#63364A',marginTop:8},reminderToggleRow:{flexDirection:'row',alignItems:'center',gap:10,backgroundColor:'#FFFFFF',padding:14,borderRadius:16,marginVertical:16,borderWidth:1,borderColor:'#F2DFE7'},reminderLabel:{fontSize:10,fontWeight:'900',letterSpacing:1.2,color:'#B36F8C',marginTop:8,marginBottom:8},reminderChoiceRow:{flexDirection:'row',flexWrap:'wrap',gap:8,marginBottom:12},reminderChoice:{flexGrow:1,minWidth:100,paddingVertical:12,paddingHorizontal:10,borderRadius:12,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#F2DFE7',alignItems:'center'},reminderDay:{flexGrow:1,minWidth:38,paddingVertical:11,paddingHorizontal:5,borderRadius:11,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#F2DFE7',alignItems:'center'},reminderChoiceActive:{backgroundColor:PINK,borderColor:'#D88EAC'},reminderChoiceText:{fontSize:12,fontWeight:'800',color:DEEP},modalBackdrop:{flex:1,backgroundColor:'rgba(50,20,35,0.35)',justifyContent:'flex-end'},modalSheet:{backgroundColor:PALE,borderTopLeftRadius:28,borderTopRightRadius:28,padding:23,maxHeight:'88%',minHeight:'65%'},close:{alignSelf:'flex-end',padding:8},closeText:{color:DEEP,fontWeight:'700'},storyTitle:{fontSize:27,fontWeight:'900',color:'#63364A',marginTop:12,marginBottom:17},storyText:{fontSize:16,lineHeight:29,color:'#634B57'},endNote:{fontSize:14,fontWeight:'700',color:DEEP,marginTop:24,marginBottom:30}
});