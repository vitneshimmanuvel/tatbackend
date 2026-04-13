const admin = require('firebase-admin');
const path = require('path');
const fs = require('fs');

// Path to to the service account key you will download
const serviceAccountPath = path.join(__dirname, 'firebase-service-account.json');

let firebaseApp = null;

try {
  if (fs.existsSync(serviceAccountPath)) {
    const serviceAccount = require(serviceAccountPath);
    firebaseApp = admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
    console.log('🔥 Firebase Admin initialized successfully.');
  } else {
    console.warn('⚠️ Firebase service account key not found at:', serviceAccountPath);
    console.warn('⚠️ Firebase Auth verification will fail until this is provided.');
  }
} catch (error) {
  console.error('Failed to initialize Firebase Admin:', error);
}

module.exports = admin;
