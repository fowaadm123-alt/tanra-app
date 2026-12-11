import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { supabase } from "./supabase";

interface AuthCompletePayload {
  displayName: string;
  handle: string;
  email?: string;
  username?: string;
  guest?: boolean;
}

interface AuthGateScreenProps {
  visible?: boolean;
  initialName?: string;
  initialHandle?: string;
  onClose?: () => void;
  onCompleteAuth?: (payload: AuthCompletePayload) => void;
  onContinueAsGuest?: () => void;
  onSuccess?: (userInfo?: AuthCompletePayload) => void;
}

export const AuthGateScreen: React.FC<AuthGateScreenProps> = ({
  visible = true,
  initialName = "",
  initialHandle = "",
  onClose,
  onCompleteAuth,
  onContinueAsGuest,
  onSuccess,
}) => {
  const [mode, setMode] = useState<"login" | "signup" | "reset">("login");
  const [identifier, setIdentifier] = useState(initialName);
  const [username, setUsername] = useState(initialHandle || initialName);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!visible) return null;

  const finishAuth = (payload: AuthCompletePayload) => {
    onCompleteAuth?.(payload);
    onSuccess?.(payload);
  };

  const resolveEmailFromIdentifier = async (rawInput: string): Promise<string | null> => {
    const cleaned = rawInput.trim();
    if (!cleaned) return null;
    if (cleaned.includes("@")) return cleaned;
    const handle = cleaned.replace(/^@+/, "");
    const { data, error } = await supabase
      .from("profiles")
      .select("email")
      .ilike("username", handle)
      .limit(1)
      .maybeSingle();
    if (error || !data?.email) return null;
    return data.email;
  };

  const handleLogin = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const resolvedEmail = await resolveEmailFromIdentifier(identifier);
      if (!resolvedEmail) {
        setErrorMsg("تعذر العثور على البريد الإلكتروني أو اسم المستخدم");
        return;
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: resolvedEmail,
        password,
      });
      if (error) {
        setErrorMsg(error.message || "بيانات الدخول غير صحيحة");
        return;
      }
      const cleanHandle = identifier.trim().replace(/^@+/, "");
      finishAuth({
        displayName: (cleanHandle || data.user?.email?.split("@")[0] || "") || "", 
        handle: (cleanHandle) || "", 
        email: data.user?.email ?? resolvedEmail,
        username: cleanHandle || undefined,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async () => {
    setErrorMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg("أدخل البريد الإلكتروني وكلمة المرور");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("كلمتا المرور غير متطابقتين");
      return;
    }
    setLoading(true);
    try {
      const cleanHandle = username.trim().replace(/^@+/, "");
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: cleanHandle ? { username: cleanHandle } : undefined,
        },
      });
      if (error) {
        setErrorMsg(error.message || "تعذر إنشاء الحساب");
        return;
      }
      finishAuth({
        displayName: (cleanHandle || email.trim().split("@")[0] || "") || "", 
        handle: (cleanHandle) || "", 
        email: data.user?.email ?? email.trim(),
        username: cleanHandle || undefined,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const targetEmail = await resolveEmailFromIdentifier(email || identifier);
      if (!targetEmail) {
        setErrorMsg("أدخل بريداً إلكترونياً صحيحاً لاستعادة كلمة المرور");
        return;
      }
      const { error } = await supabase.auth.resetPasswordForEmail(targetEmail);
      if (error) {
        setErrorMsg(error.message || "تعذر إرسال رابط الاستعادة");
        return;
      }
      setResetSent(true);
    } finally {
      setLoading(false);
    }
  };

  const handleGuestContinue = () => {
    const cleanHandle = (username || identifier || initialHandle).trim().replace(/^@+/, "");
    onContinueAsGuest?.();
    finishAuth({
      displayName: cleanHandle || "ضيف",
      handle: cleanHandle,
      guest: true,
    });
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <View style={styles.topRow}>
            <Text style={styles.brandTitle}>TANRA</Text>
            {onClose ? (
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Text style={styles.closeBtnText}>إغلاق</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <Text style={styles.subtitle}>
            {mode === "login"
              ? "تسجيل الدخول إلى حسابك"
              : mode === "signup"
              ? "إنشاء حساب جديد"
              : "استعادة كلمة المرور"}
          </Text>

          <View style={styles.tabsRow}>
            <TouchableOpacity
              style={[styles.tabBtn, mode === "login" && styles.tabBtnActive]}
              onPress={() => {
                setMode("login");
                setErrorMsg(null);
                setResetSent(false);
              }}
            >
              <Text style={[styles.tabText, mode === "login" && styles.tabTextActive]}>دخول</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabBtn, mode === "signup" && styles.tabBtnActive]}
              onPress={() => {
                setMode("signup");
                setErrorMsg(null);
                setResetSent(false);
              }}
            >
              <Text style={[styles.tabText, mode === "signup" && styles.tabTextActive]}>
                حساب جديد
              </Text>
            </TouchableOpacity>
          </View>

          {mode === "login" && (
            <>
              <TextInput
                style={styles.input}
                placeholder="البريد الإلكتروني أو اسم المستخدم"
                placeholderTextColor="#7b8794"
                value={identifier}
                onChangeText={setIdentifier}
                autoCapitalize="none"
              />
              <View style={styles.passwordRow}>
                <TextInput
                  style={[styles.input, styles.passwordInput]}
                  placeholder="كلمة المرور"
                  placeholderTextColor="#7b8794"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  style={styles.eyeBtn}
                  onPress={() => setShowPassword((prev) => !prev)}
                >
                  <Text style={styles.eyeText}>{showPassword ? "إخفاء" : "إظهار"}</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setMode("reset");
                  setErrorMsg(null);
                }}
              >
                <Text style={styles.linkText}>نسيت كلمة المرور؟</Text>
              </TouchableOpacity>
            </>
          )}

          {mode === "signup" && (
            <>
              <TextInput
                style={styles.input}
                placeholder="اسم المستخدم (اختياري)"
                placeholderTextColor="#7b8794"
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder="البريد الإلكتروني"
                placeholderTextColor="#7b8794"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder="كلمة المرور"
                placeholderTextColor="#7b8794"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder="تأكيد كلمة المرور"
                placeholderTextColor="#7b8794"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
              />
            </>
          )}

          {mode === "reset" && (
            <>
              <TextInput
                style={styles.input}
                placeholder="البريد الإلكتروني أو اسم المستخدم"
                placeholderTextColor="#7b8794"
                value={email || identifier}
                onChangeText={(val) => {
                  setEmail(val);
                  setIdentifier(val);
                }}
                autoCapitalize="none"
              />
              {resetSent ? (
                <Text style={styles.infoText}>تم إرسال رابط استعادة كلمة المرور إلى بريدك.</Text>
              ) : null}
            </>
          )}

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          <TouchableOpacity
            style={styles.primaryBtn}
            disabled={loading}
            onPress={
              mode === "login"
                ? handleLogin
                : mode === "signup"
                ? handleSignup
                : handleResetPassword
            }
          >
            {loading ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {mode === "login"
                  ? "تسجيل الدخول"
                  : mode === "signup"
                  ? "إنشاء الحساب"
                  : "إرسال رابط الاستعادة"}
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.guestBtn} onPress={handleGuestContinue}>
            <Text style={styles.guestBtnText}>متابعة كضيف</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default AuthGateScreen;

const styles = StyleSheet.create({
  container: {
    position: Platform.OS === "web" ? ("fixed" as any) : "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    height: "100%",
    zIndex: 99999,
    elevation: 99999,
    backgroundColor: "#0b0f17",
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 20,
  },
  card: {
    backgroundColor: "#141b29",
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: "#243047",
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  brandTitle: {
    color: "#ffffff",
    fontSize: 22,
    fontWeight: "700",
  },
  closeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "#1f293d",
  },
  closeBtnText: {
    color: "#cbd5e1",
    fontSize: 13,
  },
  subtitle: {
    color: "#94a3b8",
    fontSize: 14,
    marginBottom: 16,
  },
  tabsRow: {
    flexDirection: "row",
    backgroundColor: "#0b0f17",
    borderRadius: 10,
    padding: 4,
    marginBottom: 14,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: "center",
    borderRadius: 8,
  },
  tabBtnActive: {
    backgroundColor: "#2563eb",
  },
  tabText: {
    color: "#94a3b8",
    fontWeight: "600",
  },
  tabTextActive: {
    color: "#ffffff",
  },
  input: {
    backgroundColor: "#0b0f17",
    borderWidth: 1,
    borderColor: "#243047",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#ffffff",
    marginBottom: 12,
  },
  passwordRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  passwordInput: {
    flex: 1,
    marginBottom: 0,
  },
  eyeBtn: {
    marginStart: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: "#1f293d",
  },
  eyeText: {
    color: "#e2e8f0",
    fontSize: 13,
  },
  linkText: {
    color: "#60a5fa",
    fontSize: 13,
    marginBottom: 14,
  },
  infoText: {
    color: "#34d399",
    fontSize: 13,
    marginBottom: 12,
  },
  errorText: {
    color: "#f87171",
    fontSize: 13,
    marginBottom: 12,
  },
  primaryBtn: {
    backgroundColor: "#2563eb",
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: "center",
    marginBottom: 10,
  },
  primaryBtnText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 15,
  },
  guestBtn: {
    borderWidth: 1,
    borderColor: "#334155",
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  guestBtnText: {
    color: "#cbd5e1",
    fontWeight: "600",
    fontSize: 14,
  },
});
