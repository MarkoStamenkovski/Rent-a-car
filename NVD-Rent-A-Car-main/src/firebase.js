import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
    apiKey: "AIzaSyDZsRzvSbF-B1QIsT2WrkIJM0xk7yh7tsg",
    authDomain: "rentacar-f47f8.firebaseapp.com",
    projectId: "rentacar-f47f8",
    storageBucket: "rentacar-f47f8.firebasestorage.app",
    messagingSenderId: "1070549463916",
    appId: "1:1070549463916:web:dcd8ad116ebcfe4bb2f949",
    measurementId: "G-H1KVQ2D7WQ"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

console.log("✅ Firebase иницијализиран (src/firebase.js)");