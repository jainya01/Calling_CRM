import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import JsSIP from "jssip";

const SipContext = createContext(null);

export const SipProvider = ({ children, config }) => {
  const uaRef = useRef(null);
  const sessionRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const timerRef = useRef(null);
  const [registered, setRegistered] = useState(false);
  const [session, setSession] = useState(null);
  const [callAccepted, setCallAccepted] = useState(false);
  const [callDuration, setCallDuration] = useState(0);

  const attachRemoteAudio = useCallback((rtcSession) => {
    const pc = rtcSession.connection;
    if (!pc || !remoteAudioRef.current) return;

    const stream = new MediaStream();
    pc.getReceivers().forEach((r) => r.track && stream.addTrack(r.track));
    remoteAudioRef.current.srcObject = stream;
    remoteAudioRef.current
      .play()
      .catch((e) =>
        console.warn("Autoplay blocked — needs a user gesture:", e),
      );
  }, []);

  const stopTimer = useCallback(() => {
    clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  useEffect(() => {
    if (!config?.wsUrl || !config?.uri) return;

    if (
      window.location.protocol === "https:" &&
      config.wsUrl.startsWith("ws://")
    ) {
      console.error(
        "Mixed content: use wss:// (port 8089) when the CRM is on HTTPS",
      );
      return;
    }

    const socket = new JsSIP.WebSocketInterface(config.wsUrl);
    const ua = new JsSIP.UA({
      sockets: [socket],
      uri: config.uri,
      authorization_user: config.authUser,
      password: config.password,
      register: true,
      session_timers: false,
    });

    uaRef.current = ua;

    ua.on("connected", () => console.log("WebSocket connected"));
    ua.on("disconnected", () => setRegistered(false));
    ua.on("registered", () => setRegistered(true));
    ua.on("unregistered", () => setRegistered(false));
    ua.on("registrationFailed", (e) => {
      console.error("Registration failed:", e.cause);
      setRegistered(false);
    });

    ua.on("newRTCSession", ({ session: rtcSession }) => {
      sessionRef.current = rtcSession;
      setSession(rtcSession);

      rtcSession.on("peerconnection", ({ peerconnection }) => {
        peerconnection.addEventListener("track", (e) => {
          if (remoteAudioRef.current) {
            remoteAudioRef.current.srcObject = e.streams[0];
            remoteAudioRef.current.play().catch(() => {});
          }
        });
      });

      rtcSession.on("progress", () => console.log("Ringing..."));

      rtcSession.on("confirmed", () => {
        attachRemoteAudio(rtcSession);
        setCallAccepted(true);
        setCallDuration(0);
        stopTimer();
        timerRef.current = setInterval(
          () => setCallDuration((p) => p + 1),
          1000,
        );
      });

      const cleanup = () => {
        stopTimer();
        setCallAccepted(false);
        setCallDuration(0);
        if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
        sessionRef.current = null;
        setSession(null);
      };

      rtcSession.on("ended", cleanup);
      rtcSession.on("failed", (e) => {
        console.error("Call failed:", e.cause);
        cleanup();
      });

      if (rtcSession.direction === "incoming") {
        rtcSession.answer({
          mediaConstraints: { audio: true, video: false },
          pcConfig: {
            iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
          },
        });
      }
    });

    ua.start();

    return () => {
      stopTimer();
      try {
        ua.stop();
      } catch {}
      uaRef.current = null;
      setRegistered(false);
    };
  }, [config, attachRemoteAudio, stopTimer]);

  const primeMicrophone = useCallback(async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
      if (remoteAudioRef.current)
        await remoteAudioRef.current.play().catch(() => {});
      return true;
    } catch (e) {
      console.error("Microphone permission denied:", e);
      return false;
    }
  }, []);

  const endCall = useCallback(() => {
    if (sessionRef.current) {
      try {
        sessionRef.current.terminate();
      } catch {}
    }
  }, []);

  return (
    <SipContext.Provider
      value={{
        registered,
        session,
        callAccepted,
        callDuration,
        primeMicrophone,
        endCall,
      }}
    >
      <audio ref={remoteAudioRef} autoPlay playsInline />
      {children}
    </SipContext.Provider>
  );
};

export const useSip = () => {
  const ctx = useContext(SipContext);
  if (!ctx) throw new Error("useSip must be used inside <SipProvider>");
  return ctx;
};
