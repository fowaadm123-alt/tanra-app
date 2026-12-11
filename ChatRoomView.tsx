import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Platform,
} from "react-native";
import { CallMode, ChatMsg, ChatThread } from "./types";
import { sanitizeNameOnly } from "./socialData";

type Props = {
  thread: ChatThread;
  messages: ChatMsg[];
  onBack: () => void;
  onOpenFriend: (name: string) => void;
  onStartCall: (name: string, mode: CallMode) => void;
  onAppendMessage: (msg: ChatMsg, previewText: string) => void;
  onDeleteForMe: (msg: ChatMsg) => void;
  onDeleteForEveryone: (msg: ChatMsg) => void;
  onToggleReceipt: (msgId: string) => void;
};

export function ChatRoomView({
  thread,
  messages,
  onBack,
  onOpenFriend,
  onStartCall,
  onAppendMessage,
  onDeleteForMe,
  onDeleteForEveryone,
  onToggleReceipt,
}: Props) {
  const [selectedMsg, setSelectedMsg] = useState<ChatMsg | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);

  const timerRef = useRef<any>(null);
  const recorderRef = useRef<any>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const playerRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      playerRef.current?.pause();
    };
  }, []);

  const cleanName = sanitizeNameOnly(thread.name);

  const sendText = () => {
    const clean = chatInput.trim();
    if (!clean) return;
    onAppendMessage(
      {
        id: String(Date.now()),
        kind: "text",
        text: clean,
        mine: true,
        time: "الآن",
        status: "delivered",
      },
      clean
    );
    setChatInput("");
  };

  const finishAudio = (dur: number, audioUrl?: string) => {
    const safeDur = Math.max(1, dur);
    onAppendMessage(
      {
        id: String(Date.now()),
        kind: "audio",
        text: `تسجيل صوتي (${safeDur}ث)`,
        audioUrl,
        durationSec: safeDur,
        mine: true,
        time: "الآن",
        status: "delivered",
      },
      `🎤 تسجيل صوتي (${safeDur}ث)`
    );
  };

  const toggleRecord = async () => {
    if (!isRecording) {
      setIsRecording(true);
      setRecordSeconds(1);
      timerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000);

      if (
        Platform.OS === "web" &&
        typeof navigator !== "undefined" &&
        navigator.mediaDevices?.getUserMedia &&
        typeof MediaRecorder !== "undefined"
      ) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          chunksRef.current = [];
          const mr = new MediaRecorder(stream);
          recorderRef.current = mr;
          mr.ondataavailable = (ev: BlobEvent) => {
            if (ev.data?.size > 0) chunksRef.current.push(ev.data);
          };
          mr.onstop = () => {
            stream.getTracks().forEach((t) => t.stop());
            const blob = new Blob(chunksRef.current, { type: mr.mimeType || "audio/webm" });
            const url = blob.size > 0 ? URL.createObjectURL(blob) : undefined;
            finishAudio(recordSeconds, url);
          };
          mr.start();
        } catch {}
      }
    } else {
      const dur = Math.max(1, recordSeconds);
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setIsRecording(false);
      setRecordSeconds(0);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
          recorderRef.current = null;
          return;
        } catch {}
      }
      finishAudio(dur);
    }
  };

  const togglePlay = (msg: ChatMsg) => {
    if (msg.kind === "deleted") return;
    if (!msg.audioUrl || typeof Audio === "undefined") {
      setPlayingMsgId((prev) => (prev === msg.id ? null : msg.id));
      return;
    }
    if (playingMsgId === msg.id) {
      playerRef.current?.pause();
      setPlayingMsgId(null);
      return;
    }
    if (!playerRef.current) playerRef.current = new Audio();
    playerRef.current.pause();
    playerRef.current.src = msg.audioUrl;
    playerRef.current.onended = () => setPlayingMsgId(null);
    playerRef.current.play().catch(() => {});
    setPlayingMsgId(msg.id);
  };

  return (
    <View style={styles.room}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => {
            if (timerRef.current) clearInterval(timerRef.current);
            setIsRecording(false);
            setRecordSeconds(0);
            setSelectedMsg(null);
            onBack();
          }}
        >
          <Text style={styles.backText}>رجوع</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.peerBox} onPress={() => onOpenFriend(cleanName)}>
          <Text style={styles.peerName}>{cleanName}</Text>
          <Text style={styles.peerSub}>اضغط على الاسم · مطولاً للحذف</Text>
        </TouchableOpacity>

        <View style={styles.callBtns}>
          <TouchableOpacity style={styles.audioBtn} onPress={() => onStartCall(cleanName, "audio")}>
            <Text style={styles.btnText}>📞 صوت</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.videoBtn} onPress={() => onStartCall(cleanName, "video")}>
            <Text style={styles.btnText}>📹 فيديو</Text>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={messages}
        keyExtractor={(m) => m.id}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => {
          const isDeleted = item.kind === "deleted";
          const isPlaying = playingMsgId === item.id;
          const isRead = item.status === "read";
          return (
            <TouchableOpacity
              activeOpacity={0.85}
              delayLongPress={320}
              onLongPress={() => setSelectedMsg(item)}
              style={[
                styles.bubble,
                item.mine ? styles.mine : styles.theirs,
                isDeleted && styles.deletedBubble,
                selectedMsg?.id === item.id && styles.selectedRing,
              ]}
            >
              {isDeleted ? (
                <Text style={styles.deletedText}>🚫 تم حذف هذه الرسالة</Text>
              ) : item.kind === "audio" ? (
                <TouchableOpacity
                  style={styles.audioRow}
                  onPress={() => togglePlay(item)}
                  onLongPress={() => setSelectedMsg(item)}
                >
                  <Text style={styles.playTag}>{isPlaying ? "⏸ إيقاف" : "▶ تشغيل"}</Text>
                  <Text style={styles.msgText}>🎤 {item.text}</Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.msgText}>{item.text}</Text>
              )}

              <Text style={{ fontSize: 11, opacity: 0.75, marginBottom: 2, color: "#cbd5e1" }}>
              {item.mine ? "أنت" : cleanName}
            </Text>
            <View style={styles.metaRow}>
                <Text style={styles.timeText}>{item.time}</Text>
                {item.mine && !isDeleted && (
                  <TouchableOpacity onPress={() => onToggleReceipt(item.id)}>
                    <Text style={[styles.check, isRead ? styles.read : styles.delivered]}>
                      {isRead ? "✓✓" : "✓"}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </TouchableOpacity>
          );
        }}
      />

      {selectedMsg && (
        <View style={styles.deleteBar}>
          <Text style={styles.deleteTitle}>حذف: «{selectedMsg.text}»</Text>
          <View style={styles.deleteBtns}>
            <TouchableOpacity
              style={styles.delMe}
              onPress={() => {
                onDeleteForMe(selectedMsg);
                setSelectedMsg(null);
              }}
            >
              <Text style={styles.btnText}>حذف لدي</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.delAll}
              onPress={() => {
                onDeleteForEveryone(selectedMsg);
                setSelectedMsg(null);
              }}
            >
              <Text style={styles.btnText}>حذف لدى الجميع</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setSelectedMsg(null)}>
              <Text style={styles.cancelText}>إلغاء</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <View style={styles.composer}>
        <TouchableOpacity
          style={[styles.recBtn, isRecording && styles.recActive]}
          onPress={toggleRecord}
        >
          <Text style={styles.btnText}>
            {isRecording ? `⏹ (${recordSeconds}ث)` : "🎤 تسجيل"}
          </Text>
        </TouchableOpacity>

        <TextInput
          style={styles.input}
          value={chatInput}
          onChangeText={setChatInput}
          placeholder="اكتب رسالة..."
          placeholderTextColor="#9ca3af"
          textAlign="right"
          onSubmitEditing={sendText}
        />

        <TouchableOpacity style={styles.sendBtn} onPress={sendText}>
          <Text style={styles.btnText}>إرسال</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1, backgroundColor: "#080614" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: "#110d22",
    borderBottomWidth: 1,
    borderBottomColor: "#211a3d",
    gap: 8,
  },
  backBtn: { backgroundColor: "#211a3d", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14 },
  backText: { color: "#f8fafc", fontWeight: "700", fontSize: 12 },
  peerBox: { flex: 1, alignItems: "flex-end" },
  peerName: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
  peerSub: { color: "#94a3b8", fontSize: 11 },
  callBtns: { flexDirection: "row", gap: 6 },
  audioBtn: { backgroundColor: "#1e1640", paddingHorizontal: 10, paddingVertical: 8, borderRadius: 14 },
  videoBtn: { backgroundColor: "#7c3aed", paddingHorizontal: 10, paddingVertical: 8, borderRadius: 14 },
  btnText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
  list: { flex: 1 },
  listContent: { padding: 14, gap: 10 },
  bubble: { maxWidth: "82%", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, gap: 6 },
  mine: { alignSelf: "flex-end", backgroundColor: "#5b21b6" },
  theirs: { alignSelf: "flex-start", backgroundColor: "#16112c", borderWidth: 1, borderColor: "#261e47" },
  deletedBubble: { backgroundColor: "#141026", borderWidth: 1, borderStyle: "dashed" as any, borderColor: "#3b2f6b" },
  selectedRing: { borderWidth: 2, borderColor: "#f43f5e" },
  deletedText: { color: "#94a3b8", fontSize: 13, fontStyle: "italic", textAlign: "right" },
  audioRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  playTag: { backgroundColor: "rgba(255,255,255,0.16)", color: "#fff", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, fontSize: 11, fontWeight: "800" },
  msgText: { color: "#ffffff", fontSize: 14, textAlign: "right" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  timeText: { color: "#cbd5e1", fontSize: 10 },
  check: { fontSize: 12, fontWeight: "900" },
  delivered: { color: "#cbd5e1" },
  read: { color: "#38bdf8" },
  deleteBar: { backgroundColor: "#141026", borderTopWidth: 1, borderTopColor: "#2c2254", paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  deleteTitle: { color: "#e2e8f0", fontSize: 12, fontWeight: "700", textAlign: "right" },
  deleteBtns: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  delMe: { backgroundColor: "#334155", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  delAll: { backgroundColor: "#dc2626", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  cancelBtn: { backgroundColor: "#1e173b", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  cancelText: { color: "#cbd5e1", fontSize: 12, fontWeight: "700" },
  composer: { flexDirection: "row", alignItems: "center", padding: 10, gap: 8, backgroundColor: "#110d22", borderTopWidth: 1, borderTopColor: "#211a3d" },
  recBtn: { backgroundColor: "#251c5c", paddingHorizontal: 12, paddingVertical: 10, borderRadius: 18 },
  recActive: { backgroundColor: "#dc2626" },
  input: { flex: 1, backgroundColor: "#191333", color: "#ffffff", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14 },
  sendBtn: { backgroundColor: "#7c3aed", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18 },
});
