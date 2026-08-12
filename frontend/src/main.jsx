import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { UserProvider } from "./context/UserContextProvider";
import { SipProvider } from "./providers/SipProvider";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <UserProvider>
      <SipProvider
        config={{
          wsUrl: "ws://147.93.45.171:8088/ws",
          uri: "sip:1001@147.93.45.171",
          authUser: "1001",
          password: "123456",
        }}
      >
        <App />
      </SipProvider>
    </UserProvider>
  </StrictMode>,
);
