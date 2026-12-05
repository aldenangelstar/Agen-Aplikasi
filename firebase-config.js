// Replace with the config from Firebase Console > Project settings > Your apps > Web app
import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
export const firebaseConfig={
  apiKey:"YOUR_API_KEY",
  authDomain:"PROJECT_ID.firebaseapp.com",
  projectId:"PROJECT_ID",
  appId:"YOUR_APP_ID"
};
export const app=initializeApp(firebaseConfig);
