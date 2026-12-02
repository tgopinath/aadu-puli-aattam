// Publish firestore.rules to the Firebase project in firebase-service-account.json.
// Usage: npm run rules:deploy
import { readFileSync } from 'node:fs';
import { cert, initializeApp } from 'firebase-admin/app';
import { getSecurityRules } from 'firebase-admin/security-rules';

const key = JSON.parse(readFileSync(process.env.FIREBASE_KEY_FILE ?? 'firebase-service-account.json', 'utf8'));
initializeApp({ credential: cert(key), projectId: key.project_id });
const source = readFileSync('firestore.rules', 'utf8');
const ruleset = await getSecurityRules().releaseFirestoreRulesetFromSource(source);
console.log(`Released Firestore rules ${ruleset.name} to ${key.project_id}`);
