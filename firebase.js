import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyCOHuH2RFOPY-ZgDRoAKGJW8RODTC5ZFZ4",
  authDomain: "failfirst.firebaseapp.com",
  projectId: "failfirst",
  storageBucket: "failfirst.firebasestorage.app",
  messagingSenderId: "916817428177",
  appId: "1:916817428177:web:5ed810a88cc6c9054ecff0",
  measurementId: "G-Z7NNV57P9X"
};

const app = initializeApp(firebaseConfig);

const db = getFirestore(app);
const auth = getAuth(app);

export { db, auth };
