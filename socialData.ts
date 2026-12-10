import type { FriendProfile, PostItem, ChatThread, ChatMsg, StoryItem } from "./types";

export const INITIAL_FRIENDS: FriendProfile[] = [];
export const INITIAL_POSTS: PostItem[] = [];
export const INITIAL_STORIES: StoryItem[] = [];
export const INITIAL_THREADS: ChatThread[] = [];
export const INITIAL_MESSAGES_BY_THREAD: Record<string, ChatMsg[]> = {};

export const STORIES: StoryItem[] = [];
export const POSTS: PostItem[] = [];
export const FRIENDS: FriendProfile[] = [];
export const THREADS: ChatThread[] = [];
export const DEFAULT_AVATAR_PLACEHOLDER = "";

export const sanitizeNameOnly = (raw: string): string => {
  return String(raw || "").trim();
};
