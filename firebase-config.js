// Configuração do seu projeto Firebase.
// Pegue estes valores em: Console do Firebase → Configurações do projeto → Seus apps → App da Web (</>).
// Esses valores NÃO são secretos (vão para o navegador de qualquer forma); a segurança vem das regras
// do Firestore (firestore.rules) e da lista de domínios autorizados no Firebase Authentication.
export const firebaseConfig = {
  apiKey: "AIzaSyCPikVj8pHjH5IzpN7ypH7zPqZzrfFI7z4",
  authDomain: "gymfit-84b5b.firebaseapp.com",
  projectId: "gymfit-84b5b",
  storageBucket: "gymfit-84b5b.firebasestorage.app",
  messagingSenderId: "791315520769",
  appId: "1:791315520769:web:b5f27a74a6c9c69e978f00",
  measurementId: "G-23HDE2YVJ6"
};

// Firebase App Check com Fraud Defense (reCAPTCHA Enterprise): chave DO SITE (pública), criada no
// Google Cloud → Segurança → Fraud Defense / reCAPTCHA. Enquanto estiver vazia, o App Check fica desligado.
export const appCheckSiteKey = '6Ld5ST8uAAAAAPy3g8N8hDk6nDfCw6PHXJ6jtvaH';
