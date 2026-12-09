import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Platform } from "react-native";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface InstallAppBannerProps {
  visible?: boolean;
  onDismiss?: () => void;
}

export function InstallAppBanner({ visible = true, onDismiss }: InstallAppBannerProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(() =>
    typeof window !== "undefined" ? (window as any).__deferredInstallPrompt || null : null
  );
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [installed, setInstalled] = useState<boolean>(false);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;

    const standalone =
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
    if (standalone) {
      setInstalled(true);
      return;
    }

    const onBeforeInstall = (e: any) => {
      e.preventDefault?.();
e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setStatusMsg("");
    };

    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setStatusMsg("تم تثبيت التطبيق بنجاح.");
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    const onPromptReady = (ev: any) => {
      const evt = ev?.detail || (window as any).__deferredInstallPrompt;
      if (evt) {
        (window as any).__deferredInstallPrompt = evt;
        setDeferredPrompt(evt);
        setStatusMsg("");
      }
    };
    window.addEventListener("pwa-prompt-ready", onPromptReady);
    window.addEventListener("appinstalled", onAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("pwa-prompt-ready", onPromptReady);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  if (!visible || installed || Platform.OS !== "web") return null;

  const handleInstallClick = async () => {
    setStatusMsg("");
    const activePrompt =
      deferredPrompt ||
      (typeof window !== "undefined" ? (window as any).__deferredInstallPrompt : null);
    if (activePrompt) {
      try {
        await activePrompt.prompt();
        const choice = await activePrompt.userChoice;
        if (choice && choice.outcome === "accepted") {
          setInstalled(true);
        } else {
          setStatusMsg("تم إغلاق نافذة التثبيت، يمكنك المحاولة مرة أخرى.");
        }
        (window as any).__deferredInstallPrompt = null;
        setDeferredPrompt(null);
      } catch (_) {
        setStatusMsg("تعذر فتح نافذة التثبيت المباشرة، جرّب من قائمة المتصفح.");
      }
      return;
    }

    const ua = typeof navigator !== "undefined" ? navigator.userAgent.toLowerCase() : "";
    if (/iphone|ipad|ipod/.test(ua)) {
      setStatusMsg('على iPhone/Safari: اضغط زر المشاركة (Share) ثم اختر "إضافة إلى الشاشة الرئيسية".');
    } else {
      setStatusMsg('افتح قائمة المتصفح (⋮) واختر "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية".');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <Text style={styles.title}>تثبيت التطبيق</Text>
        <View style={styles.actions}>
          <TouchableOpacity style={styles.installBtn} onPress={handleInstallClick} activeOpacity={0.8}>
            <Text style={styles.installText}>تثبيت</Text>
          </TouchableOpacity>
          {onDismiss ? (
            <TouchableOpacity style={styles.closeBtn} onPress={onDismiss} activeOpacity={0.8}>
              <Text style={styles.closeText}>إغلاق</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
      {statusMsg ? <Text style={styles.hint}>{statusMsg}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#1b1636",
    borderColor: "#3b2f73",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginHorizontal: 12,
    marginVertical: 8,
  },
  row: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
  },
  actions: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
  },
  installBtn: {
    backgroundColor: "#6d4aff",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
  },
  installText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
  },
  closeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  closeText: {
    color: "#b7aedc",
    fontSize: 12,
  },
  hint: {
    color: "#d6ceff",
    fontSize: 12,
    marginTop: 8,
    textAlign: "right",
  },
});

export default InstallAppBanner;
