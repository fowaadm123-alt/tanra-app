const fs = require("fs");
const indexPath = "dist/index.html";
if (fs.existsSync(indexPath)) {
  let html = fs.readFileSync(indexPath, "utf8");
  if (!html.includes('rel="manifest"')) {
    html = html.replace(
      "</head>",
      '  <link rel="manifest" href="/manifest.json" />\n</head>'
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
