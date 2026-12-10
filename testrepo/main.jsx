import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { AuthProvider } from "./auth/AuthContext.jsx";
import { OptionsProvider } from "./options.jsx";
import "./index.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AuthProvider>
      <OptionsProvider>
        <App />
      </OptionsProvider>
    </AuthProvider>
  </React.StrictMode>
);
