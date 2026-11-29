const firebaseConfig = {
  apiKey: "AIzaSyDS-q7tZHZH5bUvTRkZrmmbMVYDE8JPrZA",
  authDomain: "papeleria-uleam.firebaseapp.com",
  projectId: "papeleria-uleam",
  storageBucket: "papeleria-uleam.firebasestorage.app",
  messagingSenderId: "801803435170",
  appId: "1:801803435170:web:975dec861409ce57cd2bfb"
};

firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const db = firebase.firestore();

const DOMINIO = "@uleam.edu.ec";