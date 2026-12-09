const fs = require("fs");
const indexPath = "dist/index.html";
if (fs.existsSync(indexPath)) {
  let html = fs.readFileSync(indexPath, "utf8");
  if (!html.includes("__deferredInstallPrompt")) {
    html = html.replace(
      "</head>",
      `  <script>
    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();
      window.__deferredInstallPrompt = e;
      window.dispatchEvent(new CustomEvent("pwa-prompt-ready", { detail: e }));
    });
  </script>
</head>`
    );
  }
  if (!html.includes('rel="manifest"')) {
    html = html.replace(
      "</head>",
      '  <link rel="manifest" href="/manifest.json" />\n</head>'
    );
  }
  if (!html.includes("apple-mobile-web-app-capable")) {
    html = html.replace(
      "</head>",
      '  <meta name="apple-mobile-web-app-capable" content="yes" />\n  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />\n  <meta name="apple-mobile-web-app-title" content="TANRA" />\n  <link rel="apple-touch-icon" href="/icon-192.png" />\n</head>'
    );
  }
  if (!html.includes("/sw.js")) {
    html = html.replace(
      "</body>",
      '  <script>\n    if ("serviceWorker" in navigator) {\n      window.addEventListener("load", function () {\n        navigator.serviceWorker.register("/sw.js").catch(function () {});\n      });\n    }\n  </script>\n</body>'
    );
  }
  fs.writeFileSync(indexPath, html, "utf8");
}
