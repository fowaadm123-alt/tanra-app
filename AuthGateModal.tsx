import React, { useState } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { supabase } from "./supabase";

interface AuthGateModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: (userInfo?: { email?: string; username?: string }) => void;
}

export const AuthGateModal: React.FC<AuthGateModalProps> = ({
  visible,
  onClose,
  onSuccess,
}) => {
  const [mode, setMode] = useState<"login" | "signup" | "reset">("login");
  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetSent, setResetSent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [otpRequired, setOtpRequired] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resolveEmailFromIdentifier = async (rawInput: string): Promise<string | null> => {
    const cleaned = rawInput.trim();
    if (!cleaned) return null;
    if (cleaned.includes("@")) return cleaned.toLowerCase();
    const handle = cleaned.replace(/^@+/, "").toLowerCase();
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
    const resolvedEmail = await resolveEmailFromIdentifier(identifier);
    if (!resolvedEmail) {
      setErrorMsg("لم يتم العثور على حساب بهذا البريد الإلكتروني أو اسم المستخدم.");
      return;
    }
    if (!password) {
      setErrorMsg("يرجى إدخال كلمة المرور.");
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: resolvedEmail,
        password,
      });
      if (error) {
        setErrorMsg(error.message || "بيانات الدخول غير صحيحة.");
        return;
      }
      onSuccess?.({
        email: data.user?.email ?? resolvedEmail,
        username: identifier.replace(/^@+/, ""),
      });
      onClose();
    } catch {
      setErrorMsg("حدث خطأ أثناء تسجيل الدخول.");
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async () => {
    setErrorMsg(null);
    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = username.trim().replace(/^@+/, "").toLowerCase();
    if (mode === "reset") {
      if (!cleanEmail) {
        setErrorMsg("يرجى إدخال البريد الإلكتروني لاستعادة كلمة السر");
        return;
      }
      setLoading(true);
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
        });
        if (error) {
          setErrorMsg(error.message || "تعذر إرسال رابط الاستعادة");
          return;
        }
        setResetSent(true);
        setErrorMsg("");
        return;
      } catch {
        setErrorMsg("حدث خطأ أثناء إرسال رابط الاستعادة");
        return;
      } finally {
        setLoading(false);
      }
    }
    if (mode === "signup" && confirmPassword && confirmPassword !== password) {
      setErrorMsg("كلمة السر وتأكيد كلمة السر غير متطابقين");
      return;
    }
    if (!cleanEmail || !password) {
      setErrorMsg("يرجى إدخال البريد الإلكتروني وكلمة المرور.");
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: { username: cleanUsername || cleanEmail.split("@")[0],
              display_name: cleanUsername || cleanEmail.split("@")[0],
              handle: "@" + (cleanUsername || cleanEmail.split("@")[0]).replace(/^@+/, ""),
              updated_at: new Date().toISOString(),},
        },
      });
      if (error) {
        setErrorMsg(error.message || "تعذر إنشاء الحساب.");
        return;
      }
      if (data.user) {
          await supabase.from("profiles").upsert(
            {
              id: data.user.id,
              email: cleanEmail,
              username: cleanUsername || cleanEmail.split("@")[0],
              display_name: cleanUsername || cleanEmail.split("@")[0],
              handle: "@" + (cleanUsername || cleanEmail.split("@")[0]).replace(/^@+/, ""),
              updated_at: new Date().toISOString(),
            },
            { onConflict: "id" }
          );
        }
        if (!data.session) {
          setOtpRequired(true);
          setErrorMsg("تم إنشاء الحساب! أدخل رمز التأكيد المرسل إلى بريدك الإلكتروني أو اضغط رابط التأكيد.");
          return;
        }
      onSuccess?.({
        email: cleanEmail,
        username: cleanUsername || cleanEmail.split("@")[0],
      });
      onClose();
    } catch {
      setErrorMsg("حدث خطأ أثناء إنشاء الحساب.");
    } finally {
      setLoading(false);
    }
  };


  const handleVerifyOtp = async () => {
    setErrorMsg("");
    const cleanEmail = email.trim().toLowerCase();
    const cleanToken = otpCode.trim();
    if (!cleanEmail || !cleanToken) {
      setErrorMsg("يرجى إدخال البريد الإلكتروني ورمز التأكيد.");
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: "signup",
      });
      if (error) {
        setErrorMsg(error.message || "رمز التأكيد غير صحيح أو منتهي الصلاحية.");
        return;
      }
      const userId = data?.user?.id;
      const resolvedUsername = username.trim() || cleanEmail.split("@")[0];
      if (userId) {
        await supabase.from("profiles").upsert(
          {
            id: userId,
            email: cleanEmail,
            username: resolvedUsername,
                display_name: resolvedUsername,
                handle: "@" + resolvedUsername.replace(/^@+/, ""),
                updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );
      }
      setOtpRequired(false);
      setOtpCode("");
      onSuccess?.({
        email: cleanEmail,
        username: resolvedUsername,
      });
            onClose();
      onClose();
    } catch {
      setErrorMsg("تعذر التحقق من رمز التأكيد الآن.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {resetSent && (
        <View style={{ backgroundColor: "#132a1e", padding: 10, borderRadius: 8, marginBottom: 10 }}>
          <Text style={{ color: "#4ade80", fontSize: 13, textAlign: "right" }}>تم إرسال رابط إعادة تعيين كلمة السر إلى بريدك الإلكتروني.</Text>
        </View>
      )}
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.backdrop}
      >
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>
          {mode === "login" ? "تسجيل الدخول إلى TANRA" : "إنشاء حساب جديد في TANRA"}
            </Text>
            
          </View>

          <View style={styles.tabsRow}>
            <TouchableOpacity
              style={[styles.tab, mode === "login" && styles.activeTab]}
              onPress={() => {
                setMode("login");
                setErrorMsg(null);
              }}
            >
              <Text style={[styles.tabText, mode === "login" && styles.activeTabText]}>
                دخول
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tab, mode === "signup" && styles.activeTab]}
              onPress={() => {
                setMode("signup");
                setErrorMsg(null);
              }}
            >
              <Text style={[styles.tabText, mode === "signup" && styles.activeTabText]}>
                حساب جديد
              </Text>
            </TouchableOpacity>
          </View>

          {mode === "login" ? (
            <TextInput
              style={styles.input}
              placeholder="البريد الإلكتروني أو اسم المستخدم"
              placeholderTextColor="#888"
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              autoCorrect={false}
            />
          ) : (
            <>
              <TextInput
                style={styles.input}
                placeholder="اسم المستخدم (اختياري)"
                placeholderTextColor="#888"
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TextInput
                style={styles.input}
                placeholder="البريد الإلكتروني"
                placeholderTextColor="#888"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </>
          )}

          <View style={styles.passwordRow}>
            <TextInput
              style={styles.passwordInput}
              placeholder="كلمة المرور"
              placeholderTextColor="#888"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity
              onPress={() => setShowPassword((prev) => !prev)}
              style={styles.eyeBtn}
            >
              <Text style={styles.eyeText}>{showPassword ? "🙈" : "👁️"}</Text>
            </TouchableOpacity>
          </View>

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          {mode === "signup" && (
            <TextInput
              style={styles.input}
              placeholder="تأكيد كلمة السر"
              placeholderTextColor="#888"
              secureTextEntry={!showPassword}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />
          )}
          {mode === "login" && (
            <TouchableOpacity onPress={() => setMode("reset")}>
              <Text style={styles.linkText}>نسيت كلمة السر؟</Text>
            </TouchableOpacity>
          )}
          {mode === "reset" && (
            <TouchableOpacity onPress={() => setMode("login")}>
              <Text style={styles.linkText}>العودة إلى تسجيل الدخول</Text>
            </TouchableOpacity>
          )}
        {otpRequired && (
          <TextInput
            style={styles.input}
            placeholder="رمز التأكيد (OTP)"
            placeholderTextColor="#888"
            value={otpCode}
            onChangeText={setOtpCode}
            keyboardType="number-pad"
            autoCapitalize="none"
            autoCorrect={false}
          />
        )}
          <TouchableOpacity
            style={styles.submitBtn}
            onPress={otpRequired ? handleVerifyOtp : mode === "login" ? handleLogin : handleSignup}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.submitText}>
                {mode === "login" ? "دخول" : "تسجيل الحساب"}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    backgroundColor: "#16181d",
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: "#2b2f3a",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  title: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "700",
  },
  tabsRow: {
    flexDirection: "row",
    backgroundColor: "#222630",
    borderRadius: 10,
    padding: 4,
    marginBottom: 14,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: "center",
    borderRadius: 8,
  },
  activeTab: {
    backgroundColor: "#3b82f6",
  },
  tabText: {
    color: "#bbb",
    fontWeight: "600",
  },
  activeTabText: {
    color: "#fff",
  },
  input: {
    backgroundColor: "#20242e",
    color: "#fff",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#303645",
  },
  passwordRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#20242e",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#303645",
    marginBottom: 12,
  },
  passwordInput: {
    flex: 1,
    color: "#fff",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  eyeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  eyeText: {
    fontSize: 18,
  },
  errorText: {
    color: "#f87171",
    fontSize: 13,
    marginBottom: 10,
  },
  linkText: { color: "#4da6ff", fontSize: 13, textAlign: "center", marginVertical: 8 },
  submitBtn: {
    backgroundColor: "#2563eb",
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 4,
  },
  submitText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
});

export default AuthGateModal;
