// backend/src/config/firebase.ts
// Firebase Admin SDK initialization.
// Used for:
//   1. Verifying Firebase phone auth ID tokens from the Flutter client
//   2. Sending FCM push notifications

import admin from 'firebase-admin';
import { env } from './env';

let firebaseApp: admin.app.App;

export const initFirebase = (): admin.app.App => {
  if (admin.apps.length > 0) {
    // Already initialized (e.g., hot reload in dev)
    firebaseApp = admin.apps[0] as admin.app.App;
    return firebaseApp;
  }

  // The private key comes from the env as a JSON-encoded string with \n escapes.
  // We need to replace literal \n with actual newlines.
  const privateKey = env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n');

  firebaseApp = admin.initializeApp({
    credential: admin.credential.cert({
      projectId: env.FIREBASE_PROJECT_ID,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey,
    }),
    databaseURL: env.FIREBASE_DATABASE_URL,
  });

  process.stdout.write('Firebase Admin SDK: initialized\n');
  return firebaseApp;
};

// Returns the initialized Firebase app (call initFirebase() first in server.ts)
export const getFirebaseApp = (): admin.app.App => {
  if (!firebaseApp) {
    return initFirebase();
  }
  return firebaseApp;
};

// Shorthand accessors
export const getFirebaseAuth = (): admin.auth.Auth => admin.auth(getFirebaseApp());
export const getFirebaseMessaging = (): admin.messaging.Messaging =>
  admin.messaging(getFirebaseApp());

export default admin;
