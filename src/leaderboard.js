// Global leaderboard on Firebase (anonymous auth + Firestore lite). Lazy-loaded.
// Each player writes only their own doc: name, avatar, all-time total, recent daily totals.
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { getFirestore, doc, setDoc, deleteDoc, collection, getDocs, query, orderBy, limit, serverTimestamp } from 'firebase/firestore/lite';
import { firebaseConfig } from './firebase-config.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

async function user() {
  await auth.authStateReady();
  return auth.currentUser || (await signInAnonymously(auth)).user;
}

export async function myId() {
  return (await user()).uid;
}

// `stats`: { total, days: { 'YYYY-MM-DD': count } (last ~40 days), level, streak }
export async function publish(profile, stats) {
  const u = await user();
  await setDoc(doc(db, 'players', u.uid), {
    name: profile.name,
    avatar: profile.avatar,
    total: stats.total,
    days: stats.days,
    level: stats.level,
    streak: stats.streak,
    updatedAt: serverTimestamp(),
  });
}

export async function fetchPlayers() {
  const snap = await getDocs(query(collection(db, 'players'), orderBy('total', 'desc'), limit(300)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function leave() {
  const u = await user();
  await deleteDoc(doc(db, 'players', u.uid));
}
