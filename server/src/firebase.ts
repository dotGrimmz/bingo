import admin from 'firebase-admin';
import { readFileSync } from 'fs';
import path from 'path';

const serviceAccountPath =
  process.env.GOOGLE_APPLICATION_CREDENTIALS ?? path.join(__dirname, 'firebase-admin-key.json');

if (!admin.apps.length) {
  const serviceAccount = JSON.parse(readFileSync(serviceAccountPath, 'utf8'));
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

export const firestore = admin.firestore();
