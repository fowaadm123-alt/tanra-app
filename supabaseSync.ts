import { supabase } from "./supabase";
import { FriendProfile, PostComment, PostItem } from "./types";

export function isSupabaseReady(): boolean {
  try {
    return Boolean(supabase && typeof (supabase as any).from === "function");
  } catch {
    return false;
  }
}

export async function fetchRemotePosts(): Promise<PostItem[] | null> {
  if (!isSupabaseReady()) return null;
  try {
    const { data: postsRows, error } = await (supabase as any)
      .from("posts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);

    if (error || !Array.isArray(postsRows)) return null;

    const { data: commentsRows } = await (supabase as any)
      .from("post_comments")
      .select("*")
      .order("created_at", { ascending: true });

    const commentsMap: Record<string, PostComment[]> = {};
    if (Array.isArray(commentsRows)) {
      for (const c of commentsRows) {
        if (!commentsMap[c.post_id]) commentsMap[c.post_id] = [];
        commentsMap[c.post_id].push({
          id: String(c.id),
          author: String(c.author_name || "مستخدم"),
          text: String(c.body || ""),
          timeAgo: "الآن",
        });
      }
    }

    return postsRows.map((row: any) => {
      const cList = commentsMap[String(row.id)] || [];
      return {
        id: String(row.id),
        author: String(row.author_name || "مستخدم"),
        timeAgo: "مباشر",
        kind: (row.kind === "photos" || row.kind === "videos" ? row.kind : "posts") as
          | "photos"
          | "videos"
          | "posts",
        body: String(row.body || ""),
        mediaLabel: String(row.media_label || "منشور"),
        likes: String(row.likes_count ?? 0),
        comments: String(cList.length),
        reposts: String(row.reposts_count ?? 0),
        commentsList: cList,
      };
    });
  } catch {
    return null;
  }
}

export async function createRemotePost(params: {
  authorName: string;
  body: string;
  kind?: "photos" | "videos" | "posts";
  mediaLabel?: string;
}): Promise<PostItem | null> {
  if (!isSupabaseReady()) return null;
  try {
    const { data, error } = await (supabase as any)
      .from("posts")
      .insert({
        author_name: params.authorName,
        body: params.body,
        kind: params.kind || "posts",
        media_label: params.mediaLabel || "منشور جديد",
      })
      .select()
      .single();

    if (error || !data) { if (error) console.error("[supabaseSync]", error); return null; }
    return {
      id: String(data.id),
      author: String(data.author_name),
      timeAgo: "الآن",
      kind: (data.kind === "photos" || data.kind === "videos" ? data.kind : "posts") as
        | "photos"
        | "videos"
        | "posts",
      body: String(data.body),
      mediaLabel: String(data.media_label || "منشور جديد"),
      likes: "0",
      comments: "0",
      reposts: "0",
      commentsList: [],
    };
  } catch {
    return null;
  }
}

export async function createRemoteComment(
  postId: string,
  authorName: string,
  body: string
): Promise<PostComment | null> {
  if (!isSupabaseReady()) return null;
  try {
    const { data, error } = await (supabase as any)
      .from("post_comments")
      .insert({
        post_id: postId,
        author_name: authorName,
        body,
      })
      .select()
      .single();

    if (error || !data) { if (error) console.error("[supabaseSync]", error); return null; }
    return {
      id: String(data.id),
      author: String(data.author_name),
      text: String(data.body),
      timeAgo: "الآن",
    };
  } catch {
    return null;
  }
}

export async function upsertRemoteProfile(params: {
  displayName: string;
  handle: string;
  bio: string;
  avatarUrl: string | null;
}): Promise<void> {
  if (!isSupabaseReady()) return;
  try {
    const { data: existing } = await (supabase as any)
      .from("profiles")
      .select("id")
      .eq("handle", params.handle)
      .maybeSingle();

    if (existing?.id) {
      await (supabase as any)
        .from("profiles")
        .update({
          display_name: params.displayName,
          bio: params.bio,
          avatar_url: params.avatarUrl,
          status_text: "",
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
    } else {
      await (supabase as any).from("profiles").insert({
        display_name: params.displayName,
        handle: params.handle,
        bio: params.bio,
        avatar_url: params.avatarUrl,
        status_text: "",
      });
    }
  } catch (err) { console.error("[supabaseSync catch]", err); }
}

export async function fetchRemoteProfiles(): Promise<FriendProfile[] | null> {
  if (!isSupabaseReady()) return null;
  try {
    const { data, error } = await (supabase as any)
      .from("profiles")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(100);

    if (error || !Array.isArray(data) || data.length === 0) return null;

    return data.map((row: any, i: number) => ({
      id: String(row.id || `db-p-${i}`),
      name: String(row.display_name || row.username || "").trim(),
        handle: String(row.handle || (row.username ? "@" + String(row.username).replace(/^@+/, "") : "")).trim(),
      bio: String(row.bio || ""),
      statusText: String(row.status_text || ""),
      postsCount: Number(row.posts_count ?? 0),
      friendsCount: Number(row.friends_count ?? 0),
      friendsList: [],
    }));
  } catch {
    return null;
  }
}

export async function fetchRemoteMessages(
  threadKey: string,
  currentUserName: string
): Promise<any[] | null> {
  if (!isSupabaseReady()) return null;
  try {
    const { data, error } = await (supabase as any)
      .from("messages")
      .select("*")
      .eq("thread_key", threadKey)
      .order("created_at", { ascending: true })
      .limit(100);

    if (error || !Array.isArray(data)) { if (error) console.error("[supabaseSync]", error); return null; }
    return data.map((row: any) => {
      const isDeleted = Boolean(row.deleted_for_everyone) || row.kind === "deleted";
      return {
        id: String(row.id),
        kind: isDeleted ? "deleted" : row.kind === "audio" ? "audio" : "text",
        text: isDeleted ? "تم حذف هذه الرسالة" : String(row.body || ""),
        audioUrl: isDeleted ? undefined : row.audio_url || undefined,
        durationSec: row.duration_sec ? Number(row.duration_sec) : undefined,
        mine: String(row.sender_name || "") === currentUserName,
        time: "الآن",
        status: row.status === "read" ? "read" : "delivered",
      };
    });
  } catch {
    return null;
  }
}

export async function createRemoteMessage(params: {
  threadKey: string;
  senderName: string;
  kind: "text" | "audio";
  body: string;
  audioUrl?: string;
  durationSec?: number;
}): Promise<string | null> {
  if (!isSupabaseReady()) return null;
  try {
    const { data, error } = await (supabase as any)
      .from("messages")
      .insert({
        thread_key: params.threadKey,
        sender_name: params.senderName,
        kind: params.kind,
        body: params.body,
        audio_url: params.audioUrl || null,
        duration_sec: params.durationSec || null,
        status: "delivered",
        deleted_for_everyone: false,
      })
      .select("id")
      .single();

    if (error || !data?.id) { if (error) console.error("[supabaseSync]", error); return null; }
    return String(data.id);
  } catch {
    return null;
  }
}

export async function markMessageDeletedForEveryone(messageId: string): Promise<void> {
  if (!isSupabaseReady()) return;
  try {
    await (supabase as any)
      .from("messages")
      .update({
        kind: "deleted",
        body: "تم حذف هذه الرسالة",
        audio_url: null,
        deleted_for_everyone: true,
      })
      .eq("id", messageId);
  } catch (err) { console.error("[supabaseSync catch]", err); }
}
