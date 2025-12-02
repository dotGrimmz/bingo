import admin from 'firebase-admin';
import { readFileSync } from 'fs';
import path from 'path';

const serviceAccountPath =
  process.env.GOOGLE_APPLICATION_CREDENTIALS ?? path.join(__dirname, 'firebase-admin-key.json');
console.log('[firebase] GOOGLE_APPLICATION_CREDENTIALS resolved to:', serviceAccountPath ?? 'undefined');

let firestore: admin.firestore.Firestore | null = null;

try {
  if (!admin.apps.length) {
    const serviceAccount = JSON.parse(readFileSync(serviceAccountPath, 'utf8'));
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
  }
  firestore = admin.firestore();
  console.log('[firebase] Admin SDK initialized');
} catch (error) {
  console.warn('[firebase] Admin SDK unavailable, running with in-memory storage only:', error);
}

export { firestore };
