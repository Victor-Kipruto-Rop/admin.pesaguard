import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ToastProvider } from "./ToastNotifications";
import "@fontsource-variable/inter/wght.css";
import "./styles.css";
import "./design-system.css";
import "./workspace-theme.css";
import "./developer-button-system.css";
import "./admin-notice-glass.css";
import "./tenant-style-admin-sidebar.css";
import "./access-request-overview.css";
import "./access-request-queue.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </React.StrictMode>,
);
