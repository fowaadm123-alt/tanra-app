import React, { useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  StyleSheet,
  Platform,
} from "react-native";
import { FriendProfile, PostItem } from "./types";
import { SettingsPrivacyModal } from "./SettingsPrivacyModal";

type Props = {
  myName: string;
  myHandle: string;
  myBio: string;
  myAvatarUrl: string | null;
  ringEnabled: boolean;
  myPosts: PostItem[];
  addedFriends: FriendProfile[];
  onSaveProfile: (data: {
    name: string;
    handle: string;
    bio: string;
    avatarUrl: string | null;
  }) => void;
  onToggleRing: () => void;
  onOpenFriend: (friendId: string) => void;
  onGoToSearchFriends: () => void;
};

export function MyProfileView({
  myName,
  myHandle,
  myBio,
  myAvatarUrl,
  ringEnabled,
  myPosts,
  addedFriends,
  onSaveProfile,
  onToggleRing,
  onOpenFriend,
  onGoToSearchFriends,
}: Props) {
  const [editingBio, setEditingBio] = useState(false);
  const [showSettingsScreen, setShowSettingsScreen] = useState(false);
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [activeGridTab, setActiveGridTab] = useState<"posts" | "likes">("posts");

  const [draftName, setDraftName] = useState(myName);
  const [draftHandle, setDraftHandle] = useState(myHandle);
  const [draftBio, setDraftBio] = useState(myBio);
  const [privateAccount, setPrivateAccount] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const triggerPickPhoto = () => {
    if (Platform.OS === "web" && fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileChange = (e: any) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    onSaveProfile({
      name: myName,
      handle: myHandle,
      bio: myBio,
      avatarUrl: url,
    });
  };

  const commitEdits = () => {
    onSaveProfile({
      name: draftName.trim() || myName,
      handle: draftHandle.trim() || myHandle,
      bio: draftBio.trim(),
      avatarUrl: myAvatarUrl,
    });
    setEditingBio(false);
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {Platform.OS === "web" && (
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={handleFileChange}
          />
        )}

        <View style={styles.topActionsBar}>
          <TouchableOpacity
            style={styles.iconCircleBtn}
            onPress={() => {
              setShowSettingsScreen(true);
              setShowFriendsModal(false);
            }}
          >
            <Text style={styles.iconSymbol}>☰</Text>
          </TouchableOpacity>

          <View style={styles.viewsPill}>
            <Text style={styles.viewsText}>👁️ 12 مشاهدة للملف الشخصي</Text>
          </View>

          <TouchableOpacity
            style={styles.iconCircleBtn}
            onPress={() => {
              setShowFriendsModal((f) => !f);
              setShowSettingsScreen(false);
            }}
          >
            <Text style={styles.iconSymbol}>👥+</Text>
          </TouchableOpacity>
        </View>

        {showFriendsModal && (
          <View style={styles.drawerCard}>
            <View style={styles.drawerHeaderRow}>
              <TouchableOpacity
                style={styles.findMoreBtn}
                onPress={onGoToSearchFriends}
              >
                <Text style={styles.findMoreText}>+ بحث عن أصدقاء</Text>
              </TouchableOpacity>
              <Text style={styles.drawerTitle}>
                أصدقائي ({addedFriends.length})
              </Text>
            </View>

            {addedFriends.length === 0 ? (
              <Text style={styles.emptyText}>
                لم تقم بإضافة أصدقاء بعد. اضغط «بحث عن أصدقاء» لإضافتهم.
              </Text>
            ) : (
              addedFriends.map((fr) => (
                <TouchableOpacity
                  key={fr.id}
                  style={styles.friendItemRow}
                  onPress={() => onOpenFriend(fr.id)}
                >
                  <Text style={styles.viewProfileLink}>فتح الملف ›</Text>
                  <Text style={styles.friendItemName}>{fr.name}</Text>
                </TouchableOpacity>
              ))
            )}
          </View>
        )}

        <View style={styles.profileHeaderBlock}>
          <TouchableOpacity style={styles.avatarWrapper} onPress={triggerPickPhoto}>
            {myAvatarUrl ? (
              <Image source={{ uri: myAvatarUrl }} style={styles.avatarImage} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarLetter}>
                  {(myName.trim()[0] || "G").toUpperCase()}
                </Text>
              </View>
            )}
            <View style={styles.plusBadge}>
              <Text style={styles.plusBadgeText}>+</Text>
            </View>
          </TouchableOpacity>

          <View style={styles.nameRow}>
            <TouchableOpacity
              style={styles.editPencilBtn}
              onPress={() => {
                setDraftName(myName);
                setDraftHandle(myHandle);
                setDraftBio(myBio);
                setEditingBio((e) => !e);
              }}
            >
              <Text style={styles.pencilText}>✏️</Text>
            </TouchableOpacity>
            <Text style={styles.displayName}>{myName}</Text>
          </View>
          <Text style={styles.handleText}>{myHandle}</Text>

          <View style={styles.statsBar}>
            <TouchableOpacity
              style={styles.statCol}
              onPress={() => setShowFriendsModal(true)}
            >
              <Text style={styles.statNumber}>{addedFriends.length}</Text>
              <Text style={styles.statCaption}>أصدقاء / أتابعه</Text>
            </TouchableOpacity>

            <View style={styles.statDivider} />

            <View style={styles.statCol}>
              <Text style={styles.statNumber}>0</Text>
              <Text style={styles.statCaption}>متابعين</Text>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statCol}>
              <Text style={styles.statNumber}>0</Text>
              <Text style={styles.statCaption}>الإعجابات</Text>
            </View>
          </View>

          {!editingBio ? (
            <TouchableOpacity
              style={styles.bioPillBtn}
              onPress={() => {
                setDraftName(myName);
                setDraftHandle(myHandle);
                setDraftBio(myBio);
                setEditingBio(true);
              }}
            >
              <Text style={styles.bioPillText}>
                {myBio ? myBio : "+ إضافة سيرة ذاتية"}
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.editFormCard}>
              <Text style={styles.fieldLabel}>الاسم الظاهر</Text>
              <TextInput
                style={styles.textField}
                value={draftName}
                onChangeText={setDraftName}
                placeholder="اكتب اسمك..."
                placeholderTextColor="#94a3b8"
                textAlign="right"
              />

              <Text style={styles.fieldLabel}>اسم المستخدم</Text>
              <TextInput
                style={styles.textField}
                value={draftHandle}
                onChangeText={setDraftHandle}
                placeholder="@username"
                placeholderTextColor="#94a3b8"
                textAlign="right"
              />

              <Text style={styles.fieldLabel}>السيرة الذاتية</Text>
              <TextInput
                style={[styles.textField, { minHeight: 68 }]}
                value={draftBio}
                onChangeText={setDraftBio}
                placeholder="اكتب نبذة قصيرة عنك وهواياتك..."
                placeholderTextColor="#94a3b8"
                multiline
                textAlign="right"
              />

              <View style={styles.formButtonsRow}>
                <TouchableOpacity style={styles.saveBtn} onPress={commitEdits}>
                  <Text style={styles.saveBtnText}>حفظ التعديلات</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setEditingBio(false)}
                >
                  <Text style={styles.cancelBtnText}>إلغاء</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        <View style={styles.gridTabsRow}>
          <TouchableOpacity
            style={[
              styles.gridTab,
              activeGridTab === "likes" && styles.gridTabActive,
            ]}
            onPress={() => setActiveGridTab("likes")}
          >
            <Text style={styles.gridTabIcon}>♡ الإعجابات</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.gridTab,
              activeGridTab === "posts" && styles.gridTabActive,
            ]}
            onPress={() => setActiveGridTab("posts")}
          >
            <Text style={styles.gridTabIcon}>▦ منشوراتي ({myPosts.length})</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.postsGrid}>
          {myPosts.length === 0 ? (
            <Text style={styles.emptyText}>لا توجد منشورات بعد.</Text>
          ) : (
            myPosts.map((p) => (
              <View key={p.id} style={styles.gridCard}>
                <Text style={styles.gridCardBody} numberOfLines={3}>
                  {p.body}
                </Text>
                <Text style={styles.gridCardMeta}>
                  ▷ {p.likes} · {p.timeAgo}
                </Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {showSettingsScreen && (
        <SettingsPrivacyModal
          myName={myName}
          myHandle={myHandle}
          ringEnabled={ringEnabled}
          privateAccount={privateAccount}
          postsCount={myPosts.length}
          friendsCount={addedFriends.length}
          onClose={() => setShowSettingsScreen(false)}
          onToggleRing={onToggleRing}
          onTogglePrivate={() => setPrivateAccount((p) => !p)}
          onOpenEditProfile={() => {
            setDraftName(myName);
            setDraftHandle(myHandle);
            setDraftBio(myBio);
            setEditingBio(true);
          }}
          onOpenFriends={onGoToSearchFriends}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 14, paddingBottom: 100, gap: 14 },
  topActionsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  iconCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#141026",
    borderWidth: 1,
    borderColor: "#261e47",
    alignItems: "center",
    justifyContent: "center",
  },
  iconSymbol: { color: "#ffffff", fontSize: 16, fontWeight: "800" },
  viewsPill: {
    backgroundColor: "#141026",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#241d42",
  },
  viewsText: { color: "#cbd5e1", fontSize: 12, fontWeight: "600" },
  drawerCard: {
    backgroundColor: "#130f26",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#2d2357",
    padding: 14,
    gap: 10,
  },
  drawerHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  drawerTitle: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "800",
    textAlign: "right",
  },
  findMoreBtn: {
    backgroundColor: "#7c3aed",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  findMoreText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
  friendItemRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#191333",
    padding: 10,
    borderRadius: 12,
  },
  friendItemName: { color: "#ffffff", fontSize: 14, fontWeight: "700" },
  viewProfileLink: { color: "#a78bfa", fontSize: 12, fontWeight: "700" },
  profileHeaderBlock: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
  },
  avatarWrapper: {
    position: "relative",
    width: 96,
    height: 96,
  },
  avatarImage: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2.5,
    borderColor: "#818cf8",
  },
  avatarFallback: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: "#312e81",
    borderWidth: 2.5,
    borderColor: "#818cf8",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarLetter: { color: "#ffffff", fontSize: 36, fontWeight: "900" },
  plusBadge: {
    position: "absolute",
    bottom: 0,
    left: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#06b6d4",
    borderWidth: 2,
    borderColor: "#080614",
    alignItems: "center",
    justifyContent: "center",
  },
  plusBadgeText: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
    lineHeight: 20,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  editPencilBtn: {
    backgroundColor: "#1a1433",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  pencilText: { fontSize: 13 },
  displayName: { color: "#ffffff", fontSize: 20, fontWeight: "800" },
  handleText: { color: "#94a3b8", fontSize: 13 },
  statsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 18,
    marginTop: 6,
  },
  statCol: { alignItems: "center" },
  statNumber: { color: "#ffffff", fontSize: 17, fontWeight: "800" },
  statCaption: { color: "#94a3b8", fontSize: 11 },
  statDivider: { width: 1, height: 22, backgroundColor: "#241d42" },
  bioPillBtn: {
    backgroundColor: "#141026",
    borderWidth: 1,
    borderColor: "#28204a",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 18,
    marginTop: 4,
  },
  bioPillText: {
    color: "#e2e8f0",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },
  editFormCard: {
    width: "100%",
    backgroundColor: "#120e24",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#2d2357",
    padding: 14,
    gap: 8,
    marginTop: 6,
  },
  fieldLabel: {
    color: "#c4b5fd",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
  },
  textField: {
    backgroundColor: "#191333",
    color: "#ffffff",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  formButtonsRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  saveBtn: {
    flex: 1,
    backgroundColor: "#7c3aed",
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
  },
  saveBtnText: { color: "#ffffff", fontWeight: "800", fontSize: 13 },
  cancelBtn: {
    backgroundColor: "#241d42",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
  },
  cancelBtnText: { color: "#cbd5e1", fontWeight: "700", fontSize: 13 },
  gridTabsRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#211a3d",
  },
  gridTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  gridTabActive: { borderBottomColor: "#a78bfa" },
  gridTabIcon: { color: "#e2e8f0", fontSize: 13, fontWeight: "800" },
  postsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  gridCard: {
    width: "48.5%",
    minHeight: 110,
    backgroundColor: "#130f26",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#231b45",
    padding: 10,
    justifyContent: "space-between",
  },
  gridCardBody: {
    color: "#f8fafc",
    fontSize: 13,
    lineHeight: 18,
    textAlign: "right",
  },
  gridCardMeta: {
    color: "#a78bfa",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 8,
  },
  emptyText: {
    color: "#94a3b8",
    fontSize: 13,
    textAlign: "center",
    width: "100%",
    paddingVertical: 14,
  },
});
