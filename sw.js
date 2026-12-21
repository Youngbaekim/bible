// 1426 다본문 성경 service worker (youngbaekim.github.io/bible/)
// VERSION is bumped automatically by deploy.ps1 on every deploy.
// 같은 주소(youngbaekim.github.io)의 다른 앱(devotion, utmost 등)과 저장공간을 함께 쓰므로
// 이름이 'bible-'로 시작하는 저장공간만 만들고 지운다.
const VERSION = '20261221-094754';
const SHELL = 'bible-shell-' + VERSION;   // pages, icons: replaced every deploy
const DATA  = 'bible-data-v1';            // bible / commentary JSON: kept across deploys
const FONTS = 'bible-fonts-v1';           // web fonts: kept across deploys
const LIBS  = 'bible-libs-v1';            // 버전 고정 외부 라이브러리(supabase-js): kept across deploys
const NAV_WAIT = 3000;                    // 첫 화면: 인터넷 응답을 이 시간(ms)만 기다리고 저장본으로 표시
const DATA_WAIT = 5000;                   // 성경·주석 데이터: 이 시간 뒤 저장본이 있으면 저장본으로
const BYPASS = ['supabase.co', 'bible-api.com', 'bolls.life', 'accounts.google.com'];
const SCOPE = self.registration.scope;    // https://youngbaekim.github.io/bible/

self.addEventListener('install', () => {});  // wait; the page asks before switching

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('bible-') && ![SHELL, DATA, FONTS, LIBS].includes(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

const isFont = u => u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com' ||
  (u.hostname === 'cdn.jsdelivr.net' && u.pathname.includes('pretendard'));

// 인터넷 우선 + 시간 제한: 절전에서 깬 직후처럼 응답 없이 멈춘 연결이면 wait(ms) 뒤 저장본으로 표시.
// 인터넷 응답은 계속 받아 저장본을 갱신하므로 다음 실행 때 최신판이 반영됨. 저장본이 없으면 인터넷 응답을 끝까지 기다림.
function networkFirst(req, cacheName, wait) {
  const net = fetch(req)
    .then(res => { if (res.ok) { const c = res.clone(); caches.open(cacheName).then(x => x.put(req, c)).catch(() => {}); } return res; });
  const safeNet = net.catch(() => caches.match(req).then(hit => hit || Promise.reject(new Error('offline'))));
  if (!wait) return safeNet;
  return new Promise(resolve => {
    let settled = false;
    const done = r => { if (!settled) { settled = true; resolve(r); } };
    const t = setTimeout(() => {
      caches.match(req).then(hit => { if (hit) done(hit); });   // 저장본이 없으면 인터넷을 계속 기다림
    }, wait);
    safeNet.then(r => { clearTimeout(t); done(r); }, () => { clearTimeout(t); caches.match(req).then(hit => done(hit || Response.error())); });
  });
}
const isLib = u => u.hostname === 'cdn.jsdelivr.net' && u.pathname.startsWith('/npm/@supabase/supabase-js@2.');

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (BYPASS.some(d => url.hostname.includes(d))) return;

  if (isFont(url)) {
    e.respondWith(caches.open(FONTS).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone()).catch(() => {});
      return res;
    }));
    return;
  }

  if (isLib(url)) {   // 주소에 버전이 고정되어 있어 저장본을 계속 사용(첫 화면을 막는 스크립트라 인터넷 대기 없음)
    e.respondWith(caches.open(LIBS).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone()).catch(() => {});
      return res;
    }));
    return;
  }

  if (!req.url.startsWith(SCOPE)) return;   // 다른 앱 경로는 관여하지 않음

  if (req.mode === 'navigate' || url.pathname.endsWith('.html') || req.url === SCOPE) {
    e.respondWith(networkFirst(req, SHELL, NAV_WAIT));
    return;
  }
  if (req.url.startsWith(SCOPE + 'bible/') || req.url.startsWith(SCOPE + 'commentary/') || req.url.startsWith(SCOPE + 'orig/')) {
    e.respondWith(networkFirst(req, DATA, DATA_WAIT));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok) { const c = res.clone(); caches.open(SHELL).then(x => x.put(req, c)); }
    return res;
  })));
});
