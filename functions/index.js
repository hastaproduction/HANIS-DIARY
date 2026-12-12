const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');

const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const OWNER_UID = 'CvDT82yyJ9Rzu4bvrwd1T2Cy5FG2';
const REGION = 'europe-west1';

exports.chatWithHani = onCall(
  { region: REGION, secrets: [GEMINI_API_KEY], timeoutSeconds: 60, maxInstances: 3 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Connexion requise.');
    }
    if (request.auth.uid !== OWNER_UID) {
      throw new HttpsError('permission-denied', 'Compte non autorisé.');
    }

    const messages = request.data && request.data.messages;
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 12) {
      throw new HttpsError('invalid-argument', 'Conversation invalide.');
    }

    const contents = [];
    for (const item of messages) {
      if (!item || !['user', 'assistant'].includes(item.role) || typeof item.text !== 'string') {
        throw new HttpsError('invalid-argument', 'Message invalide.');
      }
      const text = item.text.trim().slice(0, 3000);
      if (!text) continue;
      contents.push({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text }]
      });
    }

    if (!contents.length || contents[contents.length - 1].role !== 'user') {
      throw new HttpsError('invalid-argument', 'Un message utilisateur est requis.');
    }

    const apiKey = GEMINI_API_KEY.value();
    if (!apiKey) {
      throw new HttpsError('failed-precondition', 'La clé Gemini n’est pas configurée.');
    }

    let response;
    try {
      response = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + encodeURIComponent(apiKey),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{
                text: 'Tu es HANI AI, une assistante personnelle bienveillante, claire et respectueuse. Réponds en français sauf si la personne écrit dans une autre langue. Sois utile, naturelle et concise. Ne prétends pas être humaine. Protège la vie privée. Pour les questions médicales, rappelle que tu ne remplaces pas un professionnel de santé.'
              }]
            },
            contents,
            generationConfig: { temperature: 0.7, maxOutputTokens: 900 }
          })
        }
      );
    } catch (error) {
      console.error('Gemini network error:', error);
      throw new HttpsError('unavailable', 'Service IA temporairement indisponible.');
    }

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error('Gemini API error:', response.status, payload);
      throw new HttpsError('unavailable', 'Le service IA a rencontré une erreur.');
    }

    const reply = payload.candidates &&
      payload.candidates[0] &&
      payload.candidates[0].content &&
      payload.candidates[0].content.parts
        ? payload.candidates[0].content.parts.map(part => part.text || '').join('').trim()
        : '';

    if (!reply) {
      throw new HttpsError('unavailable', 'Aucune réponse générée.');
    }
    return { reply };
  }
);
