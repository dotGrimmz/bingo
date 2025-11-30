import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { BrowserRouter } from "react-router-dom";

createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>
);

//   // Import the functions you need from the SDKs you need
// import { initializeApp } from "firebase/app";
// import { getAnalytics } from "firebase/analytics";
// // TODO: Add SDKs for Firebase products that you want to use
// // https://firebase.google.com/docs/web/setup#available-libraries

// // Your web app's Firebase configuration
// // For Firebase JS SDK v7.20.0 and later, measurementId is optional
// const firebaseConfig = {
//   apiKey: "AIzaSyAhTgsULVm_Gb69SBpFrcL93F8E3SHQzq0",
//   authDomain: "shield-bf458.firebaseapp.com",
//   projectId: "shield-bf458",
//   storageBucket: "shield-bf458.firebasestorage.app",
//   messagingSenderId: "798056290912",
//   appId: "1:798056290912:web:b059d4d1bb66ae079c4105",
//   measurementId: "G-Q0LG4B2K7W"
// };

// // Initialize Firebase
// const app = initializeApp(firebaseConfig);
// const analytics = getAnalytics(app);
