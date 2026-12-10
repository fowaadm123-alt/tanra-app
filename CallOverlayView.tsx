import React, { useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Platform } from "react-native";
import { CallMode } from "./types";
import { supabase } from "./supabase";

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

function Portal({ children }: { children: React.ReactNode }) {
  if (Platform.OS === "web" && typeof document !== "undefined" && document.body) {
    try {
      const req = (globalThis as any).require;
      const createPortal = req ? req("react-dom")?.createPortal : null;
      if (typeof createPortal === "function") {
        return createPortal(
          <View
            style={
              {
                position: "fixed",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                width: "100vw",
                height: "100vh",
                zIndex: 2147483647,
              } as any
            }
          >
            {children}
          </View>,
          document.body
        );
      }
    } catch {}
  }
  return <>{children}</>;
}

type Props = {
  peer: string;
  localUser?: string;
  mode: CallMode;
  ringEnabled: boolean;
  onPlayTone: (freq: number, durationMs: number, delaySec?: number) => void;
  onEnd: () => void;
};

export function CallOverlayView({ peer, localUser = "me", mode, ringEnabled, onPlayTone, onEnd }: Props) {
  const [status, setStatus] = useState("جارٍ الاتصال...");
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(mode === "audio");

  const streamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const ringRef = useRef<any>(null);

  const stopRing = () => {
    if (ringRef.current) {
      clearInterval(ringRef.current);
      ringRef.current = null;
    }
  };

  const cleanup = () => {
    stopRing();
    try {
      pcRef.current?.close();
      pcRef.current = null;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    } catch {}
  };

  useEffect(() => {
    let active = true;
    const burst = () => {
      if (!ringEnabled) return;
      onPlayTone(587.33, 220, 0);
      onPlayTone(783.99, 260, 0.24);
    };
    burst();
    ringRef.current = setInterval(burst, 1800);

    setStatus(
      mode === "video"
        ? "رنين مكالمة فيديو · تهيئة الكاميرا والصوت..."
        : "رنين مكالمة صوتية · تهيئة الميكروفون..."
    );

    (async () => {
      if (
        Platform.OS === "web" &&
        typeof navigator !== "undefined" &&
        navigator.mediaDevices?.getUserMedia
      ) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: mode === "video",
          });
          if (!active) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;
          if (mode === "video" && videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play().catch(() => {});
          }
          const pc = new RTCPeerConnection(ICE_SERVERS);
          pcRef.current = pc;
          stream.getTracks().forEach((track) => pc.addTrack(track, stream));
          pc.ontrack = (ev) => {
            const [remote] = ev.streams;
            if (remote && remoteVideoRef.current && mode === "video") {
            remoteVideoRef.current.srcObject = remote;
            remoteVideoRef.current.play().catch(() => {});
          }
          if (remote && remoteAudioRef.current) {
              stopRing();
              remoteAudioRef.current.srcObject = remote;
              remoteAudioRef.current.play().catch(() => {});
            }
          };
          pc.oniceconnectionstatechange = () => {
            const st = pc.iceConnectionState;
            if (st === "connected" || st === "completed") {
              stopRing();
              setStatus("متصل عبر خادم الوسائط");
            } else if (st === "failed" || st === "disconnected") {
              stopRing();
              setStatus("انقطع الاتصال أو تعذر الوصول للطرف الآخر");
            }
          };
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          setStatus(
            mode === "video"
              ? "رنين فيديو · بانتظار رد الطرف الآخر"
              : "رنين صوتي · بانتظار رد الطرف الآخر"
          );
        } catch {
          if (active) setStatus("رنين نشط · تعذر الوصول للميكروفون أو الكاميرا");
        }
      }
    })();

    return () => {
      active = false;
      cleanup();
    };
  }, [peer, mode]);

  
  useEffect(() => {
    const pc = pcRef.current;
    if (!pc || !(supabase as any)?.channel) return;
    const roomId = [String(localUser || "me").trim(), String(peer || "peer").trim()]
      .filter(Boolean)
      .sort()
      .join("--");
    const sigCh = (supabase as any).channel(`rtc-call-${encodeURIComponent(roomId)}`, {
      config: { broadcast: { self: false } },
    });
    const pendingCandidates: any[] = [];
    const flushCandidates = async () => {
      if (!pc.remoteDescription) return;
      while (pendingCandidates.length) {
        const cand = pendingCandidates.shift();
        try { await pc.addIceCandidate(cand); } catch {}
      }
    };
    sigCh.on("broadcast", { event: "signal" }, async ({ payload }: any) => {
      if (!payload || payload.from === localUser) return;
      try {
        if (payload.type === "offer" && payload.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          await flushCandidates();
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sigCh.send({ type: "broadcast", event: "signal", payload: { from: localUser, type: "answer", sdp: pc.localDescription } });
        } else if (payload.type === "answer" && payload.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          await flushCandidates();
        } else if (payload.type === "candidate" && payload.candidate) {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
          } else {
            pendingCandidates.push(new RTCIceCandidate(payload.candidate));
          }
        }
      } catch {}
    });
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        sigCh.send({ type: "broadcast", event: "signal", payload: { from: localUser, type: "candidate", candidate: ev.candidate } });
      }
    };
    sigCh.subscribe(async (st: string) => {
      if (st === "SUBSCRIBED" && pc.localDescription?.type === "offer") {
        sigCh.send({ type: "broadcast", event: "signal", payload: { from: localUser, type: "offer", sdp: pc.localDescription } });
      }
    });
    return () => {
      try { (supabase as any).removeChannel(sigCh); } catch {}
    };
  }, [peer, localUser, mode]);

  const toggleMute = () => {
    setMuted((m) => {
      const next = !m;
      streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
      return next;
    });
  };

  const toggleCam = () => {
    setCameraOff((c) => {
      const next = !c;
      streamRef.current?.getVideoTracks().forEach((t) => (t.enabled = !next));
      return next;
    });
  };

  return (
    <Portal>
      <View style={styles.screen}>
        <View style={styles.top}>
          <Text style={styles.name}>{peer}</Text>
          <Text style={styles.status}>{status}</Text>
        </View>

        {mode === "video" ? (
          <View style={styles.stage}>
            {Platform.OS === "web" && (
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                style={{
                  width: "100%",
                  height: "100%",
                  borderRadius: 20,
                  objectFit: "cover",
                  display: cameraOff ? "none" : "block",
                }}
              />
            )}
            {cameraOff && <Text style={styles.stageText}>الكاميرا متوقفة</Text>}
          </View>
        ) : (
          <View style={styles.avatar}>
            <Text style={styles.avatarLetter}>{(peer.trim()[0] || "U").toUpperCase()}</Text>
          </View>
        )}

        {Platform.OS === "web" && mode === "video" && (
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              style={{ width: "100%", height: "100%", borderRadius: 20, objectFit: "cover" }}
            />
          )}
          {Platform.OS === "web" && <audio ref={remoteAudioRef} autoPlay />}

        <View style={styles.bar}>
          <TouchableOpacity style={[styles.btn, muted && styles.active]} onPress={toggleMute}>
            <Text style={[styles.btnText, muted && styles.activeText]}>
              {muted ? "إلغاء الكتم" : "كتم"}
            </Text>
          </TouchableOpacity>

          {mode === "video" && (
            <TouchableOpacity style={[styles.btn, cameraOff && styles.active]} onPress={toggleCam}>
              <Text style={[styles.btnText, cameraOff && styles.activeText]}>
                {cameraOff ? "تشغيل الكاميرا" : "إيقاف الكاميرا"}
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.endBtn}
            onPress={() => {
              cleanup();
              onEnd();
            }}
          >
            <Text style={styles.endText}>إنهاء</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Portal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0c091a", justifyContent: "space-between", alignItems: "center", paddingVertical: 54, paddingHorizontal: 20 },
  top: { alignItems: "center", gap: 6 },
  name: { color: "#ffffff", fontSize: 24, fontWeight: "800" },
  status: { color: "#a78bfa", fontSize: 14 },
  stage: { width: "100%", height: 240, borderRadius: 24, backgroundColor: "#181230", borderWidth: 1, borderColor: "#312463", alignItems: "center", justifyContent: "center", padding: 8, overflow: "hidden" },
  stageText: { color: "#e9d5ff", fontSize: 15, fontWeight: "700" },
  avatar: { width: 120, height: 120, borderRadius: 60, backgroundColor: "#251c5c", alignItems: "center", justifyContent: "center" },
  avatarLetter: { color: "#ffffff", fontSize: 44, fontWeight: "800" },
  bar: { flexDirection: "row", justifyContent: "space-evenly", alignItems: "center", width: "100%", backgroundColor: "#17122e", borderRadius: 28, paddingVertical: 14, gap: 8 },
  btn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, backgroundColor: "#28204a" },
  active: { backgroundColor: "#ffffff" },
  btnText: { color: "#f8fafc", fontWeight: "700", fontSize: 13 },
  activeText: { color: "#0c091a" },
  endBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 18, backgroundColor: "#ef4444" },
  endText: { color: "#ffffff", fontWeight: "800", fontSize: 13 },
});
