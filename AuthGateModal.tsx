import React, { useState } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { supabase } from "./supabase";

interface AuthGateModalProps {
  visible?: boolean;
  onClose?: () => void;
  onSuccess?: () => void;
}

export function AuthGateModal({ visible = true, onClose, onSuccess }: AuthGateModalProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleLogin = async () => {
    setErrorMsg("");
    const cleanInput = identifier.trim();
    if (!cleanInput || !password) {
      setErrorMsg("يرجى إدخال اسم المستخدم أو البريد الإلكتروني وكلمة السر");
      return;
    }

    setLoading(true);
    try {
      let targetEmail = cleanInput;

      if (!cleanInput.includes("@")) {
        const { data, error } = await supabase
          .from("profiles")
          .select("email")
          .ilike("username", cleanInput)
          .single();

        if (error || !data?.email) {
          setErrorMsg("تعذر العثور على بريد إلكتروني مرتبط باسم المستخدم هذا");
          return;
        }
        targetEmail = data.email;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: targetEmail,
        password,
      });

      if (signInError) {
        setErrorMsg(signInError.message || "بيانات الدخول غير صحيحة");
        return;
      }

      onSuccess?.();
      onClose?.();
    } catch {
      setErrorMsg("حدث خطأ أثناء تسجيل الدخول");
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async () => {
    setErrorMsg("");
    const cleanUsername = username.trim();
    const cleanEmail = email.trim();

    if (!cleanUsername || !cleanEmail || !password) {
      setErrorMsg("يرجى تعبئة جميع الحقول المطلوبة");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg("كلمتا السر غير متطابقتين");
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            username: cleanUsername,
            display_name: cleanUsername,
          },
        },
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      if (data?.user) {
        await supabase.from("profiles").upsert(
          {
            id: data.user.id,
            username: cleanUsername,
            email: cleanEmail,
          },
          { onConflict: "id" }
        );
      }

      setMode("login");
      setIdentifier(cleanEmail);
      setPassword("");
      setConfirmPassword("");
      setErrorMsg("تم إنشاء الحساب بنجاح، يمكنك تسجيل الدخول الآن");
    } catch {
      setErrorMsg("حدث خطأ أثناء إنشاء الحساب");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.topRow}>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
            <Text style={styles.brand}>TANRA</Text>
            <View style={{ width: 28 }} />
          </View>

          <View style={styles.tabs}>
            <TouchableOpacity
              style={[styles.tab, mode === "login" && styles.activeTab]}
              onPress={() => {
                setMode("login");
                setErrorMsg("");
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
                setErrorMsg("");
              }}
            >
              <Text style={[styles.tabText, mode === "signup" && styles.activeTabText]}>
                إنشاء حساب
              </Text>
            </TouchableOpacity>
          </View>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          {mode === "login" ? (
            <View style={styles.form}>
              <Text style={styles.label}>اسم المستخدم أو البريد الإلكتروني</Text>
              <TextInput
                style={styles.input}
                value={identifier}
                onChangeText={setIdentifier}
                placeholder="اسم المستخدم أو البريد الإلكتروني"
                placeholderTextColor="#8c7aa8"
                autoCapitalize="none"
              />

              <Text style={styles.label}>كلمة السر</Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  style={styles.passwordInput}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="••••••••"
                  placeholderTextColor="#8c7aa8"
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

              <TouchableOpacity
                style={styles.submitBtn}
                onPress={handleLogin}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.submitText}>دخول</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.form}>
              <Text style={styles.label}>اسم المستخدم</Text>
              <TextInput
                style={styles.input}
                value={username}
                onChangeText={setUsername}
                placeholder="fouad"
                placeholderTextColor="#8c7aa8"
                autoCapitalize="none"
              />

              <Text style={styles.label}>البريد الإلكتروني</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="name@example.com"
                placeholderTextColor="#8c7aa8"
                keyboardType="email-address"
                autoCapitalize="none"
              />

              <Text style={styles.label}>كلمة السر</Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  style={styles.passwordInput}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="••••••••"
                  placeholderTextColor="#8c7aa8"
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

              <Text style={styles.label}>تأكيد كلمة السر</Text>
              <TextInput
                style={styles.input}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="••••••••"
                placeholderTextColor="#8c7aa8"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
              />

              <TouchableOpacity
                style={styles.submitBtn}
                onPress={handleSignup}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.submitText}>إنشاء حساب</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

export default AuthGateModal;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "center",
    padding: 16,
  },
  card: {
    backgroundColor: "#160d29",
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: "#2e1c52",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  closeBtn: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: {
    color: "#d8cce8",
    fontSize: 18,
  },
  brand: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: 1,
  },
  tabs: {
    flexDirection: "row",
    backgroundColor: "#0e081c",
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  activeTab: {
    backgroundColor: "#7c3aed",
  },
  tabText: {
    color: "#b9a8d4",
    fontWeight: "600",
  },
  activeTabText: {
    color: "#ffffff",
  },
  errorBox: {
    backgroundColor: "rgba(127, 29, 29, 0.55)",
    borderColor: "#ef4444",
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 14,
  },
  errorText: {
    color: "#fecaca",
    fontSize: 13,
    textAlign: "right",
  },
  form: {
    gap: 10,
  },
  label: {
    color: "#e9e2f5",
    fontSize: 13,
    textAlign: "right",
    marginTop: 4,
  },
  input: {
    backgroundColor: "#22163b",
    color: "#ffffff",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    textAlign: "right",
  },
  passwordWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#22163b",
    borderRadius: 12,
  },
  passwordInput: {
    flex: 1,
    color: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 12,
    textAlign: "right",
  },
  eyeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  eyeText: {
    fontSize: 16,
  },
  submitBtn: {
    backgroundColor: "#7c3aed",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 10,
  },
  submitText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 15,
  },
});
