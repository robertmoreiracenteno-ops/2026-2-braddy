const firebaseConfig = {
  apiKey: "AIzaSyDwqQhl3HJ8dHLMuY4hC72nYDBZlQmhnQI",
  authDomain: "papeleria-uleam-68cc9.firebaseapp.com",
  projectId: "papeleria-uleam-68cc9",
  storageBucket: "papeleria-uleam-68cc9.firebasestorage.app",
  messagingSenderId: "4927919327",
  appId: "1:4927919327:web:1636b2b7ff48d60f85056a",
  measurementId: "G-TGMX12YGDG"
};

firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const db = firebase.firestore();

const DOMINIO = "@uleam.edu.ec";