const http = require("http");
const { PORT, BASE_PATH } = require("../config");
const basepath = require("../lib/basepath");

const urls = [
  "/",
  "/robots.txt",
  "/sitemap.xml",
  "/favicon.ico",
  "/favicon.svg",
  "/apple-touch-icon.png",
  "/assets/favicon-96x96.png",
  "/assets/web-app-manifest-192x192.png",
  "/assets/web-app-manifest-512x512.png",
  "/assets/site.webmanifest",
  "/assets/og-image.png",
  "/healthz",
  "/api/status",
  "/socket.io/socket.io.js",
  "/css/style.css",
  "/js/app.js",
  "/js/fx.js",
  "/js/game.js",
  "/js/tao-core.js",
  "/js/music.js",
  "/js/menu.js",
  "/assets/img/patpat.png",
  "/assets/img/tao-base.png",
  "/assets/audio/pat.ogg",
  "/assets/audio/pat1.ogg",
  "/assets/audio/pat2.ogg",
  "/assets/audio/pat.mp3",
  "/assets/audio/pat1.mp3",
  "/assets/audio/pat2.mp3",
  "/assets/audio/unwelcome-school.mp3",
  "/assets/fonts/ShipporiMinchoB1-ExtraBold.woff2",
  "/assets/fonts/IBMPlexMono-Regular.woff2",
  "/assets/fonts/IBMPlexMono-SemiBold.woff2",
];

let pass = 0, fail = 0;

async function check(route) {
  const fullPath = basepath.withBase(BASE_PATH, route);
  return new Promise((resolve) => {
    http.get(`http://localhost:${PORT}${fullPath}`, (res) => {
      res.resume();
      if (res.statusCode === 200) { pass++; console.log(`  OK  ${fullPath}`); }
      else { fail++; console.log(`FAIL  ${fullPath} -> ${res.statusCode}`); }
      resolve();
    }).on("error", (e) => {
      fail++;
      console.log(`ERR   ${fullPath} -> ${e.message}`);
      resolve();
    });
  });
}

(async () => {
  for (const u of urls) await check(u);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail > 0 ? 1 : 0);
})();
