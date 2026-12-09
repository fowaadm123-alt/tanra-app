import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Platform } from "react-native";

export function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(() =>
    typeof window !== "undefined" ? (window as any).__deferredInstallPrompt || null : null
  );
  const [installed, setInstalled] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;

    const ua = window.navigator?.userAgent || "";
    const iosDevice =
      /iPad|iPhone|iPod/.test(ua) ||
      (window.navigator?.platform === "MacIntel" && (window.navigator as any)?.maxTouchPoints > 1);
    setIsIos(iosDevice);

    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as any)?.standalone === true;
    if (isStandalone) {
      setInstalled(true);
      return;
    }

    if ((window as any).__deferredInstallPrompt) {
      setDeferredPrompt((window as any).__deferredInstallPrompt);
    }

    const onBeforeInstall = (e: any) => {
      e.preventDefault?.();
      (window as any).__deferredInstallPrompt = e;
      setDeferredPrompt(e);
      setStatusMsg("");
    };

    const onPromptReady = (ev: any) => {
      const evt = ev?.detail || (window as any).__deferredInstallPrompt;
      if (evt) {
        (window as any).__deferredInstallPrompt = evt;
        setDeferredPrompt(evt);
        setStatusMsg("");
      }
    };

    const onAppInstalled = () => {
      (window as any).__deferredInstallPrompt = null;
      setDeferredPrompt(null);
      setInstalled(true);
      setStatusMsg("");
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("pwa-prompt-ready", onPromptReady);
    window.addEventListener("appinstalled", onAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("pwa-prompt-ready", onPromptReady);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  if (Platform.OS !== "web" || installed) return null;

  const handleInstallClick = async () => {
    if (isIos) {
      setStatusMsg("على آيفون: اضغط زر المشاركة (مربع بسهم للأعلى) ثم اختر «إضافة إلى الشاشة الرئيسية».");
      return;
    }

    const promptEvent =
      deferredPrompt ||
      (typeof window !== "undefined" ? (window as any).__deferredInstallPrompt : null);

    if (!promptEvent || typeof promptEvent.prompt !== "function") {
      setStatusMsg("المتصفح لم يرسل نافذة التثبيت التلقائية بعد؛ أعد تحميل الصفحة أو ثبّت من قائمة المتصفح.");
      return;
    }

    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice && choice.outcome === "accepted") {
        setInstalled(true);
        setStatusMsg("");
      } else {
        setStatusMsg("تم إغلاق نافذة التثبيت.");
      }
      (window as any).__deferredInstallPrompt = null;
      setDeferredPrompt(null);
    } catch (_) {
      setStatusMsg("تعذر فتح نافذة التثبيت المباشرة.");
    }
  };

  return (
    <View style={styles.banner}>
      <View style={styles.content}>
        <Text style={styles.title}>تثبيت التطبيق</Text>
        {!!statusMsg && <Text style={styles.subtitle}>{statusMsg}</Text>}
      </View>
      <TouchableOpacity style={styles.installBtn} onPress={handleInstallClick} activeOpacity={0.8}>
        <Text style={styles.installText}>تثبيت</Text>
      </TouchableOpacity>
    </View>
  );
}

export default InstallAppBanner;

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#1b1436",
    borderColor: "#3b2c6e",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginHorizontal: 12,
    marginVertical: 8,
  },
  content: {
    flex: 1,
    marginStart: 10,
  },
  title: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "right",
  },
  subtitle: {
    color: "#cbd5e1",
    fontSize: 12,
    marginTop: 2,
    textAlign: "right",
  },
  installBtn: {
    backgroundColor: "#6d4aff",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  installText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
  },
});
