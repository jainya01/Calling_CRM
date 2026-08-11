import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { UserProvider } from "./context/UserContextProvider";
import { SipProvider } from "./providers/SipProvider";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <UserProvider>
      <SipProvider>
        <App />
      </SipProvider>
    </UserProvider>
  </StrictMode>,
);
