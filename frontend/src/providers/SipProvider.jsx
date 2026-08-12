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
    try {
      const pc = rtcSession?.connection;

      if (!pc) {
        console.warn("⚠️ RTCPeerConnection not available");
        return;
      }

      if (!remoteAudioRef.current) {
        console.warn("⚠️ Remote audio element not available");
        return;
      }

      const remoteStream = new MediaStream();

      pc.getReceivers().forEach((receiver) => {
        if (receiver.track) {
          console.log(
            "🎧 Adding remote track:",
            receiver.track.kind,
            receiver.track.readyState,
          );

          remoteStream.addTrack(receiver.track);
        }
      });

      if (remoteStream.getTracks().length === 0) {
        console.warn("⚠️ No remote audio tracks available yet");
        return;
      }

      remoteAudioRef.current.srcObject = remoteStream;
      remoteAudioRef.current.autoplay = true;
      remoteAudioRef.current.playsInline = true;

      const playPromise = remoteAudioRef.current.play();

      if (playPromise) {
        playPromise
          .then(() => {
            console.log("🔊 Remote audio playback started");
          })
          .catch((error) => {
            console.warn("⚠️ Remote audio autoplay blocked:", error);
          });
      }
    } catch (error) {
      console.error("❌ Remote audio attach error:", error);
    }
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!config?.wsUrl || !config?.uri) {
      console.error("❌ SIP Config Missing:", config);
      return;
    }

    console.log("SIP CONFIG");
    console.log("WS URL :", config.wsUrl);
    console.log("URI    :", config.uri);
    console.log("USER   :", config.authUser);
    console.log("DOMAIN :", config.domain);

    if (
      window.location.protocol === "https:" &&
      config.wsUrl.startsWith("ws://")
    ) {
      console.error("❌ Mixed content detected. HTTPS CRM requires WSS.");
      return;
    }

    const socket = new JsSIP.WebSocketInterface(config.wsUrl);

    socket.onconnect = () => {
      console.log("✅ SIP WebSocket CONNECTED");
    };

    socket.ondisconnect = (event) => {
      console.log("❌ SIP WebSocket DISCONNECTED");
      console.log(event);
      setRegistered(false);
    };

    const ua = new JsSIP.UA({
      sockets: [socket],
      uri: config.uri,
      authorization_user: config.authUser,
      password: config.password,

      register: true,

      session_timers: false,

      connection_recovery_min_interval: 2,
      connection_recovery_max_interval: 10,
    });

    uaRef.current = ua;

    ua.on("connecting", () => {
      console.log("🟡 SIP UA CONNECTING");
    });

    ua.on("connected", () => {
      console.log("🟢 SIP UA CONNECTED");
    });

    ua.on("disconnected", () => {
      console.log("🔴 SIP UA DISCONNECTED");
      setRegistered(false);
    });

    ua.on("registered", () => {
      console.log("✅ SIP REGISTERED");
      setRegistered(true);
    });

    ua.on("unregistered", () => {
      console.log("❌ SIP UNREGISTERED");
      setRegistered(false);
    });

    ua.on("registrationFailed", (event) => {
      console.error("❌ SIP REGISTRATION FAILED");
      console.error("Cause:", event.cause);
      console.error(event);
      setRegistered(false);
    });

    ua.on("newRTCSession", ({ session: rtcSession }) => {
      console.log("📞 NEW RTC SESSION");
      console.log("Direction:", rtcSession.direction);

      sessionRef.current = rtcSession;
      setSession(rtcSession);

      rtcSession.on("peerconnection", ({ peerconnection }) => {
        console.log("🔗 PEER CONNECTION CREATED");

        peerconnection.addEventListener("iceconnectionstatechange", () => {
          console.log(
            "🧊 ICE Connection State:",
            peerconnection.iceConnectionState,
          );
        });

        peerconnection.addEventListener("connectionstatechange", () => {
          console.log("🔗 Connection State:", peerconnection.connectionState);
        });

        peerconnection.addEventListener("icegatheringstatechange", () => {
          console.log(
            "🧊 ICE Gathering State:",
            peerconnection.iceGatheringState,
          );
        });

        peerconnection.addEventListener("track", (event) => {
          console.log("🎧 REMOTE TRACK RECEIVED");
          console.log("Kind:", event.track.kind);
          console.log("State:", event.track.readyState);
          console.log("Muted:", event.track.muted);

          if (event.track.kind !== "audio") {
            return;
          }

          const audio = remoteAudioRef.current;

          if (!audio) {
            console.warn("⚠️ Remote audio element missing");
            return;
          }

          let stream;

          if (event.streams && event.streams.length > 0) {
            stream = event.streams[0];
          } else {
            stream = new MediaStream([event.track]);
          }

          audio.srcObject = stream;
          audio.autoplay = true;
          audio.playsInline = true;
          audio.muted = false;
          audio.volume = 1;

          event.track.onunmute = () => {
            console.log("🔊 REMOTE AUDIO TRACK UNMUTED");

            audio
              .play()
              .then(() => {
                console.log("🔊 REMOTE AUDIO PLAYING");
              })
              .catch((error) => {
                console.warn("⚠️ Browser blocked remote audio:", error);
              });
          };

          audio
            .play()
            .then(() => {
              console.log("🔊 REMOTE AUDIO PLAY STARTED");
            })
            .catch((error) => {
              console.warn("⚠️ Remote audio play blocked:", error);
            });
        });
      });

      rtcSession.on("progress", () => {
        console.log("☎️ CALL RINGING / PROGRESS");
      });

      rtcSession.on("accepted", () => {
        console.log("📞 CALL ACCEPTED");
      });

      rtcSession.on("confirmed", () => {
        console.log("=================================");
        console.log("✅ SIP CALL CONFIRMED");
        console.log("=================================");

        setCallAccepted(true);
        setCallDuration(0);

        setTimeout(() => {
          attachRemoteAudio(rtcSession);
        }, 100);
      });

      if (rtcSession.direction === "incoming") {
        console.log("📲 INCOMING CALL");

        rtcSession.answer({
          mediaConstraints: {
            audio: true,
            video: false,
          },

          pcConfig: {
            iceServers: [
              {
                urls: "stun:stun.l.google.com:19302",
              },
            ],
          },
        });
      }

      rtcSession.on("ended", () => {
        console.log("☎️ SIP CALL ENDED");

        stopTimer();

        setCallAccepted(false);
        setCallDuration(0);

        if (remoteAudioRef.current) {
          remoteAudioRef.current.pause();
          remoteAudioRef.current.srcObject = null;
        }

        if (sessionRef.current === rtcSession) {
          sessionRef.current = null;
        }

        setSession(null);

        console.log("🧹 SIP SESSION CLEARED");
      });

      rtcSession.on("failed", (event) => {
        console.error("❌ SIP CALL FAILED");
        console.error("Cause:", event.cause);

        stopTimer();

        setCallAccepted(false);
        setCallDuration(0);

        if (remoteAudioRef.current) {
          remoteAudioRef.current.pause();
          remoteAudioRef.current.srcObject = null;
        }

        if (sessionRef.current === rtcSession) {
          sessionRef.current = null;
        }

        setSession(null);
      });
    });

    ua.start();

    return () => {
      stopTimer();

      try {
        ua.stop();
      } catch (error) {
        console.error("UA stop error:", error);
      }

      uaRef.current = null;
      sessionRef.current = null;

      setRegistered(false);
      setSession(null);
    };
  }, [config, attachRemoteAudio, stopTimer]);

  const primeMicrophone = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        console.error("❌ getUserMedia not supported");
        return false;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      console.log("🎤 Microphone permission granted");

      stream.getTracks().forEach((track) => {
        console.log("🎤 Microphone track:", track.kind, track.readyState);

        track.stop();
      });

      if (remoteAudioRef.current) {
        remoteAudioRef.current.muted = false;
        remoteAudioRef.current.volume = 1;

        await remoteAudioRef.current.play().catch(() => {});
      }

      return true;
    } catch (error) {
      console.error("❌ Microphone permission denied:", error);

      return false;
    }
  }, []);

  const endCall = useCallback(() => {
    const activeSession = sessionRef.current;

    console.log("☎️ SIP END CALL");
    console.log("Active Session:", activeSession);

    // Session available hai to immediately terminate
    if (activeSession) {
      try {
        activeSession.terminate({
          status_code: 487,
          reason_phrase: "Request Terminated",
        });

        console.log("✅ SIP TERMINATE SENT");
      } catch (error) {
        console.error("❌ SIP TERMINATE ERROR:", error);
      }
    }

    // Session kisi bhi phase mein ho, local state immediately clear
    sessionRef.current = null;
    setSession(null);
    setCallAccepted(false);
    setCallDuration(0);

    stopTimer();

    if (remoteAudioRef.current) {
      remoteAudioRef.current.pause();
      remoteAudioRef.current.srcObject = null;
    }

    console.log("🧹 SIP SESSION FORCE CLEARED");
  }, [stopTimer]);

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
      <audio
        ref={remoteAudioRef}
        autoPlay
        playsInline
        controls={false}
        muted={false}
        volume="1"
      />

      {children}
    </SipContext.Provider>
  );
};

export const useSip = () => {
  const ctx = useContext(SipContext);

  if (!ctx) {
    throw new Error("useSip must be used inside <SipProvider>");
  }

  return ctx;
};
