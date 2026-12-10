import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  SafeAreaView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  FlatList,
  Image,
  StyleSheet,
  Platform,
} from "react-native";
import { CallMode, ChatMsg, ChatThread, FilterKey, FriendProfile, PostItem, TabKey } from "./types";
import { INITIAL_FRIENDS, INITIAL_POSTS, INITIAL_THREADS, STORIES, sanitizeNameOnly } from "./socialData";
import {
  createRemoteComment,
  createRemoteMessage,
  createRemotePost,
  fetchRemoteMessages,
  fetchRemotePosts,
  fetchRemoteProfiles,
  isSupabaseReady,
  markMessageDeletedForEveryone,
  upsertRemoteProfile,
} from "./supabaseSync";
import { supabase } from "./supabase";
import { FriendProfileView } from "./FriendProfileView";
import { ChatRoomView } from "./ChatRoomView";
import { CallOverlayView } from "./CallOverlayView";
import { MyProfileView } from "./MyProfileView";
import { StoryViewerModal } from "./StoryViewerModal";
import { CommentsModal } from "./CommentsModal";
import { AuthGateModal } from "./AuthGateModal";
import { InstallAppBanner } from "./InstallAppBanner";

export default function App() {
  const [authModalOpen, setAuthModalOpen] = useState(true);
  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch (_) {}
    try {
      if (typeof localStorage !== "undefined") {
        Object.keys(localStorage).forEach((k) => {
          if (k.startsWith("sb-") && k.endsWith("-auth-token")) {
            localStorage.removeItem(k);
          }
        });
      }
    } catch (_) {}
    if (typeof setSelectedFriendId === "function") setSelectedFriendId(null);
    if (typeof setPosts === "function") setPosts([]);
    if (typeof setThreads === "function") setThreads([]);
    if (typeof setMessagesByThread === "function") setMessagesByThread({});
    if (typeof setFriends === "function") setFriends([]);
    if (typeof setAddedIds === "function") setAddedIds({});
    if (typeof setMyName === "function") setMyName("");
    if (typeof setMyHandle === "function") setMyHandle("");
    if (typeof setMyBio === "function") setMyBio("");
    if (typeof setMyAvatarUrl === "function") setMyAvatarUrl(null);
    if (typeof setAuthModalOpen === "function") setAuthModalOpen(true);
  };
  const [activeTab, setActiveTab] = useState<TabKey>("home");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [friendQuery, setFriendQuery] = useState("");
  const [onlyNewUsers, setOnlyNewUsers] = useState(false);
  const [friends, setFriends] = useState<FriendProfile[]>([]);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);
  const [draftPost, setDraftPost] = useState("");
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [ringEnabled, setRingEnabled] = useState(true);

  const [storyViewerIndex, setStoryViewerIndex] = useState<number | null>(null);
  const [commentsPostId, setCommentsPostId] = useState<string | null>(null);

  const [myName, setMyName] = useState("");
  const [myHandle, setMyHandle] = useState("@fooow2");
  const [myBio, setMyBio] = useState("");
  const [myAvatarUrl, setMyAvatarUrl] = useState<string | null>(null);

  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [openThread, setOpenThread] = useState<ChatThread | null>(null);
  const [messagesByThread, setMessagesByThread] = useState<Record<string, ChatMsg[]>>({});

  const [callPeer, setCallPeer] = useState<string | null>(null);
  const [callMode, setCallMode] = useState<CallMode>("audio");
  const audioCtxRef = useRef<AudioContext | null>(null);


  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      if (data?.session) {
        setAuthModalOpen(false);
      }
    }).catch(() => {});
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (session) {
        setAuthModalOpen(false);
      } else if (event === "SIGNED_OUT") {
        setAuthModalOpen(true);
      }
    });
    return () => {
      mounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    return () => {
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (authModalOpen) return;
    let active = true;
    (async () => {
      const remotePosts = await fetchRemotePosts();
      if (active && remotePosts && remotePosts.length > 0) {
          setPosts((prev) => {
            const byId = new Map<string, PostItem>();
            for (const p of prev) byId.set(String(p.id), p);
            for (const p of remotePosts) byId.set(String(p.id), p);
            return Array.from(byId.values());
          });
        }

      const remoteProfiles = authModalOpen ? [] : await fetchRemoteProfiles();
      if (active && remoteProfiles && remoteProfiles.length > 0) {
          setFriends((prev) => {
            const byKey = new Map<string, FriendProfile>();
            for (const item of prev) {
              byKey.set(String(item.id || item.name).trim(), item);
            }
            for (const rp of remoteProfiles) {
              const cleanName = String(rp.name || "").trim();
              if (!cleanName) continue;
              const key = String(rp.id || cleanName).trim();
              const existing = byKey.get(key);
              byKey.set(key, {
                ...(existing || {}),
                ...rp,
                id: rp.id || existing?.id || key,
                name: cleanName,
              });
            }
            return Array.from(byKey.values());
          });
        }
      })();

    if (!isSupabaseReady() || typeof (supabase as any).channel !== "function") {
      return () => {
        active = false;
      };
    }

    const channel = (supabase as any)
      .channel("live-social-feed")
      
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        (payload: any) => {
          const row = payload?.new;
          if (!row || !active) return;
          const cleanName = String(row.name || "").trim();
          if (!cleanName) return;
          const incomingProfile: FriendProfile = {
            id: String(row.id || cleanName),
            name: sanitizeNameOnly(cleanName),
            bio: String(row.bio || ""),
            statusText: String(row.status_text || ""),
            postsCount: Number(row.posts_count || 0),
            friendsCount: Number(row.friends_count || 0),
            friendsList: [],
          };
          setFriends((prev) => {
            const byKey = new Map<string, FriendProfile>();
            for (const f of prev) byKey.set(String(f.id || f.name).trim(), f);
            const existing = byKey.get(incomingProfile.id) || byKey.get(incomingProfile.name);
            byKey.set(incomingProfile.id, { ...(existing || {}), ...incomingProfile });
            return Array.from(byKey.values());
          });
        }
      )
.on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "posts" },
        (payload: any) => {
          const row = payload?.new;
          if (!row) return;
          setPosts((prev) => {
            if (prev.some((p) => p.id === String(row.id))) return prev;
            const incoming: PostItem = {
              id: String(row.id),
              author: sanitizeNameOnly(String(row.author_name || "مستخدم")),
              timeAgo: "الآن",
              kind: row.kind === "photos" || row.kind === "videos" ? row.kind : "posts",
              body: String(row.body || ""),
              mediaLabel: String(row.media_label || "منشور جديد"),
              likes: String(row.likes_count ?? 0),
              comments: "0",
              reposts: String(row.reposts_count ?? 0),
              commentsList: [],
            };
            return [incoming, ...prev];
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "post_comments" },
        (payload: any) => {
          const c = payload?.new;
          if (!c) return;
          const targetPostId = String(c.post_id);
          setPosts((prev) =>
            prev.map((p) => {
              if (p.id !== targetPostId) return p;
              const existing = p.commentsList || [];
              if (existing.some((item) => item.id === String(c.id))) return p;
              const nextList = [
                ...existing,
                {
                  id: String(c.id),
                  author: sanitizeNameOnly(String(c.author_name || "مستخدم")),
                  text: String(c.body || ""),
                  timeAgo: "الآن",
                },
              ];
              return { ...p, comments: String(nextList.length), commentsList: nextList };
            })
          );
        }
      )
      .subscribe();

    return () => {
      active = false;
      try {
        (supabase as any).removeChannel(channel);
      } catch {}
    };
  }, [authModalOpen]);

  useEffect(() => {
    if (!openThread) return;
    const threadKey = openThread.id;
    let active = true;

    (async () => {
      const remoteMsgs = await fetchRemoteMessages(threadKey, myName);
      if (active && remoteMsgs && remoteMsgs.length > 0) {
        setMessagesByThread((prev) => {
        const current = prev[threadKey] || [];
        const byId = new Map<string, ChatMsg>();
        for (const m of current) {
          byId.set(String(m.id || (m.text + "_" + m.time)), m);
        }
        for (const m of remoteMsgs) {
          byId.set(String(m.id || (m.text + "_" + m.time)), m);
        }
        return { ...prev, [threadKey]: Array.from(byId.values()) };
      });
      }
    })();

    if (!isSupabaseReady() || typeof (supabase as any).channel !== "function") {
      return () => {
        active = false;
      };
    }

    const msgChannel = (supabase as any)
      .channel(`chat-room-${threadKey}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `thread_key=eq.${threadKey}` },
        (payload: any) => {
          const row = payload?.new;
          if (!row) return;
          const sender = String(row.sender_name || "");
          if (sender === myName) return;
          const isDeleted = Boolean(row.deleted_for_everyone) || row.kind === "deleted";
          const incoming: ChatMsg = {
      id: String(row.id ?? Date.now()),
      kind: "text",
      text: String(row.body ?? row.text ?? ""),
      mine: false,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      status: row.status === "read" ? "read" : "delivered",
    };
          setMessagesByThread((prev) => {
            const list = prev[threadKey] || [];
            if (list.some((m) => m.id === incoming.id)) return prev;
            return { ...prev, [threadKey]: [...list, incoming] };
          });
          setThreads((prev) =>
            prev.map((t) =>
              t.id === threadKey
                ? { ...t, lastMessage: incoming.kind === "audio" ? `🎤 ${incoming.text}` : incoming.text}
                : t
            )
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages", filter: `thread_key=eq.${threadKey}` },
        (payload: any) => {
          const row = payload?.new;
          if (!row) return;
          const msgId = String(row.id);
          const isDeleted = Boolean(row.deleted_for_everyone) || row.kind === "deleted";
          setMessagesByThread((prev) => ({
            ...prev,
            [threadKey]: (prev[threadKey] || []).map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    kind: isDeleted ? "deleted" : m.kind,
                    text: isDeleted ? "تم حذف هذه الرسالة" : String(row.body || m.text),
                    audioUrl: isDeleted ? undefined : m.audioUrl,
                    status: row.status === "read" ? "read" : "delivered",
                  }
                : m
            ),
          }));
        }
      )
      .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages", filter: `thread_key=eq.${threadKey}` },
          (payload: any) => {
            const row = payload?.new;
            if (!row) return;
            const incoming: ChatMsg = {
              id: String(row.id || Date.now()),
              kind: row.kind === "audio" ? "audio" : row.kind === "deleted" ? "deleted" : "text",
              text: String(row.body ?? row.text ?? ""),
              mine: false,
              time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
              status: row.status === "read" ? "read" : "delivered",
              audioUrl: row.audio_url ? String(row.audio_url) : undefined,
              durationSec: typeof row.duration_sec === "number" ? row.duration_sec : undefined,
            };
            setMessagesByThread((prev) => {
              const list = prev[threadKey] || [];
              if (list.some((m) => m.id === incoming.id)) return prev;
              return { ...prev, [threadKey]: [...list, incoming] };
            });
          }
        )
        .subscribe();

    return () => {
      active = false;
      try {
        (supabase as any).removeChannel(msgChannel);
      } catch {}
    };
  }, [openThread?.id, myName]);

  const playTone = (freq: number, durationMs: number, delaySec = 0) => {
    if (!ringEnabled || Platform.OS !== "web" || typeof window === "undefined") return;
    try {
      const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      if (!ctx) return;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const startAt = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, startAt);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.08, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationMs / 1000);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + durationMs / 1000 + 0.02);
    } catch {}
  };

  const playChime = () => {
    playTone(740, 130, 0);
    playTone(988, 170, 0.14);
  };

  const selectedFriend = useMemo(
    () => (selectedFriendId ? friends.find((f) => f.id === selectedFriendId) || null : null),
    [friends, selectedFriendId]
  );

  const addedFriendsList = useMemo(
    () => friends.filter((f) => !!addedIds[f.id]),
    [friends, addedIds]
  );
      const visibleFeedPosts = useMemo(() => {
        const friendNames = new Set(
          addedFriendsList.map((f) => String(f.name || "").trim().toLowerCase()).filter(Boolean)
        );
        const meLower = String(myName || "").trim().toLowerCase();
        return posts.filter((p) => {
          const authorLower = String(p.author || "").trim().toLowerCase();
          if (!authorLower) return false;
          if (meLower && authorLower === meLower) return true;
          return friendNames.has(authorLower);
        });
      }, [posts, addedFriendsList, myName]);

  const activeCommentPost = useMemo(
    () => (commentsPostId ? posts.find((p) => p.id === commentsPostId) || null : null),
    [posts, commentsPostId]
  );

  const openFriendByName = (rawName: string) => {
    const clean = sanitizeNameOnly(rawName);
    const found = friends.find((f) => sanitizeNameOnly(f.name) === clean);
    if (found) {
      setSelectedFriendId(found.id);
      return;
    }
    const created: FriendProfile = {
      id: `user-${Date.now()}`,
      name: clean,
      bio: "عضو في التطبيق · مشاركات وتفاعلات مستمرة",
      statusText: "متصل الآن",
      postsCount: 0,
      friendsCount: 0,
      friendsList: [],
    };
    setFriends((prev) => [...prev, created]);
    setSelectedFriendId(created.id);
  };

  const filteredFriends = useMemo(() => {
    const q = friendQuery.trim().toLowerCase();
    const list = friends.filter((f) => (onlyNewUsers ? !addedIds[f.id] : true));
    if (!q) return list;
    return list.filter((f) => {
      const name = String(f.name || "").toLowerCase();
      const handle = String((f as any).handle || "").toLowerCase();
      const bio = String(f.bio || "").toLowerCase();
      const status = String(f.statusText || "").toLowerCase();
      return name.includes(q) || handle.includes(q) || bio.includes(q) || status.includes(q);
    });
  }, [friends, friendQuery, onlyNewUsers, addedIds]);

  const visiblePosts = useMemo(
    () => posts.filter((item) => (filter === "all" ? true : item.kind === filter)),
    [posts, filter]
  );

  const myOwnPosts = useMemo(
    () => posts.filter((item) => item.author === myName || item.author === "أنت"),
    [posts, myName]
  );

  const addQuickPost = async () => {
    const clean = draftPost.trim();
    if (!clean) return;
    setDraftPost("");
    const saved = await createRemotePost({
      authorName: myName,
      body: clean,
      kind: "posts",
      mediaLabel: "منشور جديد",
    });
    const rawPost = saved || {
    id: String(Date.now()),
    author: myName,
    kind: "posts" as const,
    body: clean,
    mediaLabel: "مرفق وسائط",
    likes: "0",
    comments: "0",
    timeAgo: "الآن",
    reposts: "0",
  };
  const nextItem: PostItem = {
    ...rawPost,
    likes: String(rawPost.likes ?? "0"),
    comments: typeof rawPost.comments === "string" ? rawPost.comments : "0",
    reposts: String(rawPost.reposts ?? "0"),
    timeAgo: String(rawPost.timeAgo || "الآن"),
  };
  setPosts((prev) => [nextItem, ...prev.filter((p) => p.id !== nextItem.id)]);
};

const handleAddComment = async (postId: string, commentText: string) => {
    const savedComment = await createRemoteComment(postId, myName, commentText);
    const commentObj = savedComment || {
      id: String(Date.now()),
      author: myName,
      text: commentText,
      timeAgo: "الآن",
    };

    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const existing = p.commentsList || [];
        if (existing.some((c) => c.id === commentObj.id)) return p;
        const nextList = [...existing, commentObj];
        return {
          ...p,
          comments: String(nextList.length),
          commentsList: nextList,
        };
      })
    );
  };

  const openChatThread = (t: ChatThread) => {
    setSelectedFriendId(null);
    setOpenThread(t);
    setActiveTab("chats");
    setThreads((prev) => prev.map((x) => (x.id === t.id ? { ...x, unread: 0 } : x)));
    setMessagesByThread((prev) => ({
      ...prev,
      [t.id]: (prev[t.id] || []).map((m) => (m.mine ? { ...m, status: "read" } : m)),
    }));
  };

  const openChatWithFriend = (name: string) => {
  const clean = sanitizeNameOnly(name);
  const existing = threads.find((t) => t.name === clean);
  if (existing) return openChatThread(existing);
  const created: ChatThread = { id: `c-${Date.now()}`, name: clean, lastMessage: "بدء محادثة جديدة", unread: 0, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) };
  setThreads((prev) => [created, ...prev]);
  setMessagesByThread((prev) => ({ ...prev, [created.id]: [] }));
  openChatThread(created);
};

const handleReplyToStory = (friendName: string, replyText: string) => {
  const clean = sanitizeNameOnly(friendName);
  const existing = threads.find((t) => t.name === clean);
  const targetId = existing ? existing.id : `c-${Date.now()}`;
  if (!existing) {
    const created: ChatThread = { id: targetId, name: clean, lastMessage: replyText, unread: 0, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) };
    setThreads((prev) => [created, ...prev]);
  } else {
    setThreads((prev) => prev.map((t) => (t.id === targetId ? { ...t, lastMessage: replyText, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) } : t)));
  }
  playChime();
  setMessagesByThread((prev) => ({
    ...prev,
    [targetId]: [
      ...(prev[targetId] || []),
      { id: String(Date.now()), kind: "text", text: replyText, mine: true, status: "delivered", time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) },
    ],
  }));
};

const appendMessage = async (threadId: string, msg: ChatMsg, previewText: string) => {
    playChime();
    const remoteId =
      msg.kind === "text" || msg.kind === "audio"
        ? await createRemoteMessage({
            threadKey: threadId,
            senderName: myName,
            kind: msg.kind,
            body: msg.text,
            audioUrl: msg.audioUrl,
            durationSec: msg.durationSec,
          })
        : null;
    const finalMsg = remoteId ? { ...msg, id: remoteId } : msg;
    setMessagesByThread((prev) => ({ ...prev, [threadId]: [...(prev[threadId] || []), finalMsg] }));
    setThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, lastMessage: previewText} : t)));
  };

  const deleteForMe = (threadId: string, msg: ChatMsg) => {
    setMessagesByThread((prev) => {
      const nextList = (prev[threadId] || []).filter((m) => m.id !== msg.id);
      const last = nextList[nextList.length - 1];
      setThreads((tp) =>
        tp.map((t) =>
          t.id === threadId
            ? { ...t, lastMessage: last ? (last.kind === "deleted" ? "تم حذف رسالة" : last.kind === "audio" ? `🎤 ${last.text}` : last.text) : "لا توجد رسائل" }
            : t
        )
      );
      return { ...prev, [threadId]: nextList };
    });
  };

  const deleteForEveryone = async (threadId: string, msg: ChatMsg) => {
    await markMessageDeletedForEveryone(msg.id);
    setMessagesByThread((prev) => {
      const nextList = (prev[threadId] || []).map((m) =>
        m.id === msg.id ? { ...m, kind: "deleted" as const, text: "تم حذف هذه الرسالة", audioUrl: undefined } : m
      );
      const last = nextList[nextList.length - 1];
      if (last?.id === msg.id) {
        setThreads((tp) => tp.map((t) => (t.id === threadId ? { ...t, lastMessage: "🚫 تم حذف هذه الرسالة"} : t)));
      }
      return { ...prev, [threadId]: nextList };
    });
  };

  const toggleReceipt = (threadId: string, msgId: string) => {
    setMessagesByThread((prev) => ({
      ...prev,
      [threadId]: (prev[threadId] || []).map((m) =>
        m.id === msgId && m.mine ? { ...m, status: m.status === "read" ? "delivered" : "read" } : m
      ),
    }));
  };

  const beginCall = (name: string, mode: CallMode) => {
    setCallPeer(sanitizeNameOnly(name));
    setCallMode(mode);
  };

  if (authModalOpen) {
    return (
      <AuthGateModal
        visible={true}
        onClose={() => {
          setAuthModalOpen(false);
          setPosts([]);
          setThreads([]);
          setFriends([]);
            setAddedIds({});
            fetchRemoteProfiles().then((list) => {
              if (Array.isArray(list) && list.length > 0) {
                setFriends(list as any);
              }
            }).catch(() => {});
          if (isSupabaseReady() && myName.trim()) {
            upsertRemoteProfile({
              displayName: myName.trim(),
              handle: myHandle.trim() || "",
              bio: myBio.trim() || "",
              avatarUrl: myAvatarUrl || null,
            }).catch(() => {});
          }
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <InstallAppBanner />
      {!openThread && (
        <View style={styles.topHeader}>
          <View style={styles.leftHeaderGroup}>
            <TouchableOpacity style={styles.bellBtn} onPress={() => { playChime(); setSelectedFriendId(null); setActiveTab("chats"); }}>
              <Text style={styles.bellIcon}>🔔</Text>
              <View style={styles.notifBadge}><Text style={styles.notifBadgeText}>0</Text></View>
            </TouchableOpacity>
            <TouchableOpacity style={styles.bellBtn} onPress={handleLogout}>
              <Text style={styles.bellIcon}>🔐</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.brandCenter}>
            <View style={styles.brandLogoBox}><Text style={styles.brandLogoLetter}>A</Text></View>
            <Text style={styles.brandTitle}>
              {selectedFriend ? selectedFriend.name : activeTab === "chats" ? "المحادثات" : activeTab === "search" ? "الأصدقاء" : activeTab === "profile" ? myName : "الرئيسية"}
            </Text>
          </View>

          <TouchableOpacity style={styles.profileChip} onPress={() => { setSelectedFriendId(null); setActiveTab("profile"); }}>
            {myAvatarUrl ? (
              <Image source={{ uri: myAvatarUrl }} style={styles.miniAvatarImg} />
            ) : (
              <View style={styles.miniAvatar}><Text style={styles.miniAvatarText}>{(myName.trim()[0] || "G").toUpperCase()}</Text></View>
            )}
            <Text style={styles.chevronText}>⚙️</Text>
          </TouchableOpacity>
        </View>
      )}

      {!openThread && selectedFriend && (
        <FriendProfileView
          friend={selectedFriend}
          isAdded={!!addedIds[selectedFriend.id]}
          onToggleAddFriend={(id) => setAddedIds((p) => ({ ...p, [id]: !p[id] }))}
          onBack={() => setSelectedFriendId(null)}
          onSelectFriendByName={openFriendByName}
          onOpenChat={openChatWithFriend}
          onStartCall={beginCall}
        />
      )}

      {!selectedFriend && activeTab === "home" && (
        <ScrollView style={styles.scrollArea} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.quickProfileStrip}>
            <TouchableOpacity style={styles.stripActionChip} onPress={() => setActiveTab("profile")}>
              <Text style={styles.stripActionText}>⚙️ الإعدادات</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.stripActionChip} onPress={() => setActiveTab("search")}>
              <Text style={styles.stripActionText}>👥 الأصدقاء ({friends.length})</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.stripUserInfo} onPress={() => setActiveTab("profile")}>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={styles.stripUserName}>{myName}</Text>
                <Text style={styles.stripUserBio} numberOfLines={1}>
                  {myBio || "اضغط لتغيير الصورة أو إضافة سيرة ذاتية"}
                </Text>
              </View>
              {myAvatarUrl ? (
                <Image source={{ uri: myAvatarUrl }} style={styles.stripAvatarImg} />
              ) : (
                <View style={styles.stripAvatarFallback}>
                  <Text style={styles.miniAvatarText}>{(myName.trim()[0] || "G").toUpperCase()}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.storiesRow}>
            <TouchableOpacity style={styles.addStoryCard} onPress={() => setActiveTab("create")}>
              <View style={styles.addStoryPlusCircle}><Text style={styles.addStoryPlus}>+</Text></View>
              <Text style={styles.addStoryText}>إضافة{"\n"}قصة</Text>
            </TouchableOpacity>
            {([] as typeof STORIES).map((st, index) => (
              <TouchableOpacity key={st.id} style={styles.storyItem} onPress={() => setStoryViewerIndex(index)}>
                <View style={[styles.storyRing, { borderColor: st.ringColor }]}>
                  <View style={styles.storyInner}><Text style={styles.storyInnerText}>{st.badge}</Text></View>
                </View>
                <Text style={styles.storyName}>{st.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={styles.composerCard}>
            <TouchableOpacity style={styles.composerAvatar} onPress={() => setActiveTab("profile")}>
              {myAvatarUrl ? (
                <Image source={{ uri: myAvatarUrl }} style={styles.composerAvatarImg} />
              ) : (
                <Text style={styles.composerAvatarText}>{(myName.trim()[0] || "G").toUpperCase()}</Text>
              )}
            </TouchableOpacity>
            <TextInput style={styles.composerInput} value={draftPost} onChangeText={setDraftPost} placeholder="ماذا يدور في بالك؟" placeholderTextColor="#9ca3af" textAlign="right" onSubmitEditing={addQuickPost} />
            <View style={styles.composerIcons}>
              <TouchableOpacity style={styles.iconPill} onPress={() => setFilter("photos")}><Text style={styles.iconPillText}>🖼️</Text></TouchableOpacity>
              <TouchableOpacity style={styles.iconPill} onPress={() => setFilter("videos")}><Text style={styles.iconPillText}>🎬</Text></TouchableOpacity>
              <TouchableOpacity style={styles.iconPill} onPress={addQuickPost}><Text style={styles.iconPillText}>✏️</Text></TouchableOpacity>
            </View>
          </View>

          <View style={styles.filterBar}>
            {([
              { key: "all", label: "الكل", icon: "" },
              { key: "photos", label: "الصور", icon: "🖼️ " },
              { key: "videos", label: "الفيديوهات", icon: "▶️ " },
              { key: "posts", label: "المنشورات", icon: "📄 " },
            ] as { key: FilterKey; label: string; icon: string }[]).map((tab) => (
              <TouchableOpacity key={tab.key} style={[styles.filterTab, filter === tab.key && styles.filterTabActive]} onPress={() => setFilter(tab.key)}>
                <Text style={[styles.filterTabText, filter === tab.key && styles.filterTabTextActive]}>{tab.icon}{tab.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {visiblePosts.map((post) => {
            const cleanAuthor = sanitizeNameOnly(post.author);
            const countLabel = post.commentsList ? String(post.commentsList.length) : post.comments;
            return (
              <View key={post.id} style={styles.postCard}>
                <View style={styles.postHeader}>
                  <TouchableOpacity onPress={() => beginCall(cleanAuthor, "audio")}><Text style={styles.moreDots}>•••</Text></TouchableOpacity>
                  <TouchableOpacity style={styles.postAuthorCol} onPress={() => openFriendByName(cleanAuthor)}>
                    <View style={styles.authorNameRow}><Text style={styles.verifiedBadge}>✓</Text><Text style={styles.postAuthor}>{cleanAuthor}</Text></View>
                    <Text style={styles.postMeta}>{post.timeAgo} · 🌐</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.postAvatar} onPress={() => openFriendByName(cleanAuthor)}>
                    <Text style={styles.postAvatarText}>{(cleanAuthor.trim()[0] || "U").toUpperCase()}</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.postBody}>{post.body}</Text>
                {post.kind !== "posts" && <View style={styles.mediaBox}><Text style={styles.mediaBoxText}>{post.mediaLabel}</Text></View>}
                <View style={styles.postFooter}>
                  <TouchableOpacity style={styles.commentTriggerBtn} onPress={() => setCommentsPostId(post.id)}>
                    <Text style={styles.commentTriggerText}>💬 قراءة / تعليق</Text>
                  </TouchableOpacity>

                  <View style={styles.statGroup}>
                    <Text style={styles.statText}>🔁 {post.reposts}</Text>
                    <TouchableOpacity onPress={() => setCommentsPostId(post.id)}>
                      <Text style={styles.statText}>💬 {countLabel}</Text>
                    </TouchableOpacity>
                    <Text style={styles.likeStat}>♥ {post.likes}</Text>
                  </View>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}

      {!selectedFriend && activeTab === "search" && (
        <View style={styles.panelBox}>
          <View style={styles.searchTopMeta}>
            <Text style={styles.searchCounterText}>
              مستخدمو التطبيق: {filteredFriends.length}
            </Text>
            <View style={styles.filterChipsRow}>
              <TouchableOpacity
                style={[styles.modeChip, !onlyNewUsers && styles.modeChipActive]}
                onPress={() => setOnlyNewUsers(false)}
              >
                <Text style={styles.modeChipText}>الكل ({friends.length})</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeChip, onlyNewUsers && styles.modeChipActive]}
                onPress={() => setOnlyNewUsers(true)}
              >
                <Text style={styles.modeChipText}>
                  أصدقاء جدد ({friends.filter((f) => !addedIds[f.id]).length})
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <TextInput
            style={styles.searchBoxInput}
            value={friendQuery}
            onChangeText={setFriendQuery}
            placeholder="ابحث عن أي مستخدم للتطبيق بالاسم أو الاهتمام..."
            placeholderTextColor="#9ca3af"
            textAlign="right"
          />

          <FlatList
            data={filteredFriends}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ gap: 10, paddingBottom: 92 }}
            ListEmptyComponent={
              <Text style={styles.emptySearchText}>لا يوجد مستخدم مطابق للبحث الحالي.</Text>
            }
            renderItem={({ item }) => {
              const isAdded = !!addedIds[item.id];
              return (
                <View style={styles.friendRowCard}>
                  <TouchableOpacity
                    style={[styles.quickAddBtn, isAdded && styles.quickAddedBtn]}
                    onPress={() => setAddedIds((p) => ({ ...p, [item.id]: !p[item.id] }))}
                  >
                    <Text style={styles.quickAddText}>{isAdded ? "✓ صديق" : "+ إضافة صديق"}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.friendRowNameCol} onPress={() => setSelectedFriendId(item.id)}>
                    <View style={styles.friendNameStatusRow}>
                      <Text style={styles.friendStatusBadge}>{item.statusText}</Text>
                      <Text style={styles.friendRowName}>{item.name}</Text>
                    </View>
                    <Text style={styles.friendRowBio} numberOfLines={1}>{item.bio}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.friendRowAvatar} onPress={() => setSelectedFriendId(item.id)}>
                    <Text style={styles.friendRowAvatarText}>{(item.name.trim()[0] || "U").toUpperCase()}</Text>
                  </TouchableOpacity>
                </View>
              );
            }}
          />
        </View>
      )}

      {!selectedFriend && activeTab === "create" && (
        <View style={styles.panelBox}>
          <Text style={styles.panelHeading}>إنشاء منشور جديد</Text>
          <TextInput style={styles.searchBoxInput} value={draftPost} onChangeText={setDraftPost} placeholder="اكتب منشورك هنا..." placeholderTextColor="#9ca3af" textAlign="right" />
          <TouchableOpacity style={styles.primaryActionBtn} onPress={() => { addQuickPost(); setActiveTab("home"); }}>
            <Text style={styles.primaryActionText}>نشر الآن</Text>
          </TouchableOpacity>
        </View>
      )}

      {!selectedFriend && activeTab === "chats" && !openThread && (
        <View style={styles.panelBox}>
          <FlatList
            data={threads}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ gap: 10, paddingBottom: 88 }}
            renderItem={({ item }) => {
              const cleanName = sanitizeNameOnly(item.name);
              return (
                <TouchableOpacity style={styles.threadCard} onPress={() => openChatThread({ ...item, name: cleanName })}>
                  <View style={styles.threadActions}>
                    <TouchableOpacity style={styles.miniCallBtn} onPress={() => beginCall(cleanName, "audio")}><Text style={styles.miniCallText}>📞</Text></TouchableOpacity>
                    <TouchableOpacity style={styles.miniVideoBtn} onPress={() => beginCall(cleanName, "video")}><Text style={styles.miniCallText}>📹</Text></TouchableOpacity>
                  </View>
                  <View style={styles.threadInfo}>
                    <View style={styles.threadTopRow}><Text style={styles.threadTime}>{item.time}</Text><Text style={styles.threadName}>{cleanName}</Text></View>
                    <Text style={styles.threadLast} numberOfLines={1}>{item.lastMessage}</Text>
                  </View>
                  <TouchableOpacity style={styles.threadAvatar} onPress={() => openFriendByName(cleanName)}>
                    <Text style={styles.threadAvatarText}>{(cleanName.trim()[0] || "U").toUpperCase()}</Text>
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            }}
          />
        </View>
      )}

      {activeTab === "chats" && openThread && (
        <ChatRoomView
          thread={openThread}
          messages={messagesByThread[openThread.id] || []}
          onBack={() => setOpenThread(null)}
          onOpenFriend={openFriendByName}
          onStartCall={beginCall}
          onAppendMessage={(msg, prev) => appendMessage(openThread.id, msg, prev)}
          onDeleteForMe={(msg) => deleteForMe(openThread.id, msg)}
          onDeleteForEveryone={(msg) => deleteForEveryone(openThread.id, msg)}
          onToggleReceipt={(msgId) => toggleReceipt(openThread.id, msgId)}
        />
      )}

      {!selectedFriend && activeTab === "profile" && (
        <MyProfileView
          myName={myName}
          myHandle={myHandle}
          myBio={myBio}
          myAvatarUrl={myAvatarUrl}
          ringEnabled={ringEnabled}
          myPosts={myOwnPosts}
          addedFriends={addedFriendsList}
          onSaveProfile={({ name, handle, bio, avatarUrl }) => {
            setMyName(name);
            setMyHandle(handle);
            setMyBio(bio);
            setMyAvatarUrl(avatarUrl);
            upsertRemoteProfile({
              displayName: name,
              handle,
              bio,
              avatarUrl,
            });
          }}
          onToggleRing={() => {
            const next = !ringEnabled;
            setRingEnabled(next);
            if (next) playChime();
          }}
          onOpenFriend={(id) => setSelectedFriendId(id)}
          onGoToSearchFriends={() => setActiveTab("search")}
        />
      )}

      {storyViewerIndex !== null && (
        <StoryViewerModal
          stories={[]}
          startIndex={storyViewerIndex}
          onClose={() => setStoryViewerIndex(null)}
          onReplyInChat={handleReplyToStory}
        />
      )}

      {activeCommentPost && (
        <CommentsModal
          post={activeCommentPost}
          currentUserName={myName}
          onClose={() => setCommentsPostId(null)}
          onAddComment={handleAddComment}
        />
      )}

      

      {!openThread && (
        <View style={styles.bottomNav}>
          <TouchableOpacity style={styles.navItem} onPress={() => { setSelectedFriendId(null); setActiveTab("home"); }}>
            <Text style={[styles.navIcon, activeTab === "home" && !selectedFriend && styles.navIconActive]}>🏠</Text>
            <Text style={[styles.navLabel, activeTab === "home" && !selectedFriend && styles.navLabelActive]}>الرئيسية</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.navItem} onPress={() => { setSelectedFriendId(null); setActiveTab("search"); }}>
            <Text style={[styles.navIcon, activeTab === "search" && !selectedFriend && styles.navIconActive]}>🔍</Text>
            <Text style={[styles.navLabel, activeTab === "search" && !selectedFriend && styles.navLabelActive]}>الأصدقاء</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.centerPlusBtn} onPress={() => { setSelectedFriendId(null); setActiveTab("create"); }}>
            <Text style={styles.centerPlusText}>+</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.navItem} onPress={() => { setSelectedFriendId(null); setActiveTab("chats"); }}>
            <View>
              <Text style={[styles.navIcon, activeTab === "chats" && !selectedFriend && styles.navIconActive]}>💬</Text>
              <View style={styles.chatBadge}><Text style={styles.chatBadgeText}>0</Text></View>
            </View>
            <Text style={[styles.navLabel, activeTab === "chats" && !selectedFriend && styles.navLabelActive]}>المحادثات</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.navItem} onPress={() => { setSelectedFriendId(null); setActiveTab("profile"); }}>
            <Text style={[styles.navIcon, activeTab === "profile" && !selectedFriend && styles.navIconActive]}>👤</Text>
            <Text style={[styles.navLabel, activeTab === "profile" && !selectedFriend && styles.navLabelActive]}>ملفي</Text>
          </TouchableOpacity>
        </View>
      )}

      {callPeer && (
        <CallOverlayView
          peer={callPeer}
            localUser={myName}
          mode={callMode}
          ringEnabled={ringEnabled}
          onPlayTone={playTone}
          onEnd={() => setCallPeer(null)}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, minHeight: "100dvh" as any, maxHeight: "100dvh" as any, backgroundColor: "#080614", overflow: "hidden" as any },
  topHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 11, backgroundColor: "#080614", borderBottomWidth: 1, borderBottomColor: "#1a1530" },
  leftHeaderGroup: { flexDirection: "row", alignItems: "center", gap: 6 },
  bellBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#141026", alignItems: "center", justifyContent: "center", position: "relative" },
  bellIcon: { fontSize: 16 },
  notifBadge: { position: "absolute", top: -2, right: -2, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: "#ef4444", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  notifBadgeText: { color: "#ffffff", fontSize: 10, fontWeight: "800" },
  brandCenter: { flexDirection: "row", alignItems: "center", gap: 8 },
  brandLogoBox: { width: 28, height: 28, borderRadius: 8, backgroundColor: "#4f46e5", alignItems: "center", justifyContent: "center" },
  brandLogoLetter: { color: "#ffffff", fontSize: 15, fontWeight: "900" },
  brandTitle: { color: "#ffffff", fontSize: 17, fontWeight: "800" },
  profileChip: { flexDirection: "row", alignItems: "center", gap: 5 },
  miniAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#312e81", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#818cf8" },
  miniAvatarImg: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: "#818cf8" },
  miniAvatarText: { color: "#ffffff", fontWeight: "800", fontSize: 14 },
  chevronText: { color: "#cbd5e1", fontSize: 14 },
  quickProfileStrip: { marginHorizontal: 14, marginTop: 10, backgroundColor: "#120e24", borderRadius: 18, borderWidth: 1, borderColor: "#241d42", padding: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  stripActionChip: { backgroundColor: "#1d163b", paddingHorizontal: 9, paddingVertical: 7, borderRadius: 12 },
  stripActionText: { color: "#c4b5fd", fontSize: 11, fontWeight: "800" },
  stripUserInfo: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 },
  stripUserName: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  stripUserBio: { color: "#94a3b8", fontSize: 11, maxWidth: 130 },
  stripAvatarImg: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: "#06b6d4" },
  stripAvatarFallback: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#312e81", alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "#06b6d4" },
  scrollArea: { flex: 1 },
  scrollContent: { paddingBottom: 96, gap: 12 },
  storiesRow: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 4, gap: 12 },
  addStoryCard: { width: 82, height: 122, borderRadius: 18, backgroundColor: "#251c5c", alignItems: "center", justifyContent: "center", padding: 8, gap: 8 },
  addStoryPlusCircle: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#4f46e5", alignItems: "center", justifyContent: "center" },
  addStoryPlus: { color: "#ffffff", fontSize: 20, fontWeight: "800", lineHeight: 22 },
  addStoryText: { color: "#f8fafc", fontSize: 12, fontWeight: "700", textAlign: "center" },
  storyItem: { alignItems: "center", width: 74, gap: 6 },
  storyRing: { width: 72, height: 72, borderRadius: 36, borderWidth: 2.5, padding: 3, alignItems: "center", justifyContent: "center" },
  storyInner: { flex: 1, width: "100%", borderRadius: 32, backgroundColor: "#1d1838", alignItems: "center", justifyContent: "center" },
  storyInnerText: { color: "#e2e8f0", fontSize: 11, fontWeight: "700" },
  storyName: { color: "#e2e8f0", fontSize: 12, fontWeight: "600" },
  composerCard: { marginHorizontal: 14, backgroundColor: "#120e24", borderRadius: 24, borderWidth: 1, borderColor: "#241d42", paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 8 },
  composerAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#3730a3", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  composerAvatarImg: { width: 36, height: 36, borderRadius: 18 },
  composerAvatarText: { color: "#ffffff", fontWeight: "800", fontSize: 14 },
  composerInput: { flex: 1, color: "#f8fafc", fontSize: 14, paddingVertical: 6 },
  composerIcons: { flexDirection: "row", alignItems: "center", gap: 4 },
  iconPill: { paddingHorizontal: 6, paddingVertical: 4 },
  iconPillText: { fontSize: 15 },
  filterBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, gap: 6 },
  filterTab: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, backgroundColor: "#120e24" },
  filterTabActive: { backgroundColor: "#7c3aed" },
  filterTabText: { color: "#cbd5e1", fontSize: 12, fontWeight: "700" },
  filterTabTextActive: { color: "#ffffff" },
  postCard: { marginHorizontal: 14, backgroundColor: "#110d22", borderRadius: 20, borderWidth: 1, borderColor: "#211a3d", padding: 14, gap: 10 },
  postHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  moreDots: { color: "#94a3b8", fontSize: 16, fontWeight: "700" },
  postAuthorCol: { flex: 1, alignItems: "flex-end" },
  authorNameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  verifiedBadge: { color: "#38bdf8", fontSize: 12, fontWeight: "900" },
  postAuthor: { color: "#f8fafc", fontSize: 15, fontWeight: "700" },
  postMeta: { color: "#94a3b8", fontSize: 11, marginTop: 2 },
  postAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#2e2559", alignItems: "center", justifyContent: "center" },
  postAvatarText: { color: "#ffffff", fontWeight: "800", fontSize: 15 },
  postBody: { color: "#f1f5f9", fontSize: 15, lineHeight: 22, textAlign: "right" },
  mediaBox: { height: 150, borderRadius: 16, backgroundColor: "#1c1538", borderWidth: 1, borderColor: "#2d2357", alignItems: "center", justifyContent: "center" },
  mediaBoxText: { color: "#c4b5fd", fontSize: 14, fontWeight: "700" },
  postFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 4 },
  commentTriggerBtn: { backgroundColor: "#1b1438", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  commentTriggerText: { color: "#c4b5fd", fontSize: 11, fontWeight: "800" },
  statGroup: { flexDirection: "row", alignItems: "center", gap: 12 },
  statText: { color: "#94a3b8", fontSize: 12, fontWeight: "600" },
  likeStat: { color: "#f43f5e", fontSize: 12, fontWeight: "700" },
  panelBox: { flex: 1, padding: 16, gap: 12 },
  searchTopMeta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  searchCounterText: { color: "#a78bfa", fontSize: 12, fontWeight: "800" },
  filterChipsRow: { flexDirection: "row", gap: 6 },
  modeChip: { backgroundColor: "#141026", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: "#261e47" },
  modeChipActive: { backgroundColor: "#6d28d9", borderColor: "#8b5cf6" },
  modeChipText: { color: "#ffffff", fontSize: 11, fontWeight: "700" },
  panelHeading: { color: "#ffffff", fontSize: 18, fontWeight: "800", textAlign: "right" },
  searchBoxInput: { backgroundColor: "#141026", color: "#ffffff", borderRadius: 16, borderWidth: 1, borderColor: "#28204a", paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 },
  emptySearchText: { color: "#94a3b8", fontSize: 13, textAlign: "center", paddingVertical: 20 },
  friendRowCard: { backgroundColor: "#120e24", borderRadius: 18, borderWidth: 1, borderColor: "#221a42", padding: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  quickAddBtn: { backgroundColor: "#7c3aed", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12 },
  quickAddedBtn: { backgroundColor: "#15803d" },
  quickAddText: { color: "#ffffff", fontSize: 11, fontWeight: "800" },
  friendRowNameCol: { flex: 1, alignItems: "flex-end", gap: 2 },
  friendNameStatusRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  friendStatusBadge: { color: "#34d399", fontSize: 10, fontWeight: "700", backgroundColor: "#0d261e", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 },
  friendRowName: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
  friendRowBio: { color: "#94a3b8", fontSize: 12, textAlign: "right" },
  friendRowAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#2e2559", alignItems: "center", justifyContent: "center" },
  friendRowAvatarText: { color: "#ffffff", fontWeight: "800", fontSize: 16 },
  primaryActionBtn: { backgroundColor: "#7c3aed", borderRadius: 16, paddingVertical: 12, alignItems: "center" },
  primaryActionText: { color: "#ffffff", fontWeight: "800", fontSize: 14 },
  threadCard: { backgroundColor: "#120e24", borderRadius: 18, borderWidth: 1, borderColor: "#221a42", padding: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  threadActions: { flexDirection: "row", gap: 6 },
  miniCallBtn: { backgroundColor: "#1e1640", paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12 },
  miniVideoBtn: { backgroundColor: "#4c1d95", paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12 },
  miniCallText: { fontSize: 14 },
  threadInfo: { flex: 1 },
  threadTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 3 },
  threadName: { color: "#ffffff", fontSize: 15, fontWeight: "700" },
  threadTime: { color: "#94a3b8", fontSize: 11 },
  threadLast: { color: "#a78bfa", fontSize: 13, textAlign: "right" },
  threadAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#2e2559", alignItems: "center", justifyContent: "center" },
  threadAvatarText: { color: "#ffffff", fontWeight: "800", fontSize: 16 },
  bottomNav: { position: (Platform.OS === "web" ? "fixed" : "relative") as any, bottom: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-around", backgroundColor: "#0b081a", borderTopWidth: 1, borderTopColor: "#1d1638", paddingVertical: 8, paddingHorizontal: 8, zIndex: 50 },
  navItem: { alignItems: "center", justifyContent: "center", gap: 2, minWidth: 52 },
  navIcon: { fontSize: 18, opacity: 0.65 },
  navIconActive: { opacity: 1 },
  navLabel: { color: "#94a3b8", fontSize: 11, fontWeight: "600" },
  navLabelActive: { color: "#a78bfa", fontWeight: "800" },
  centerPlusBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#6d28d9", alignItems: "center", justifyContent: "center", marginTop: -12 },
  centerPlusText: { color: "#ffffff", fontSize: 26, fontWeight: "800", lineHeight: 28 },
  chatBadge: { position: "absolute", top: -4, right: -8, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: "#ef4444", alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  chatBadgeText: { color: "#ffffff", fontSize: 10, fontWeight: "800" },
});
