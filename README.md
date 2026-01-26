# Community Chat Application Templates

실시간 채팅과 게시판 기능을 갖춘 커뮤니티 웹 애플리케이션의 템플릿 모음입니다.

## 📁 프로젝트 구조

```
├── src/                    # 백엔드 소스코드
│   ├── middleware/         # Express 미들웨어
│   │   ├── auth.js         # 인증 미들웨어
│   │   └── passport.js     # Google OAuth 설정
│   ├── models/
│   │   └── database.js     # SQLite 데이터베이스 스키마
│   ├── routes/             # API 라우트
│   │   ├── auth.js         # 인증 (Google OAuth, 익명)
│   │   ├── chat.js         # 채팅방 API
│   │   ├── posts.js        # 게시글 CRUD
│   │   ├── comments.js     # 댓글 CRUD
│   │   ├── upload.js       # 파일 업로드
│   │   ├── contact.js      # 문의하기
│   │   └── notifications.js # 푸시 알림 (VAPID)
│   ├── utils/
│   │   ├── socket.js       # Socket.IO 실시간 채팅
│   │   ├── logger.js       # Winston + Logstash 로깅
│   │   ├── metrics.js      # Prometheus 메트릭
│   │   └── redis.js        # Redis 클라이언트
│   ├── server.js           # Express 서버 진입점
│   └── seed.js             # 초기 데이터 시드
├── public/                 # 프론트엔드 정적 파일
│   ├── css/style.css       # 스타일시트 (다크모드 지원)
│   ├── js/app.js           # 클라이언트 JavaScript
│   ├── index.html          # SPA 메인 HTML
│   ├── manifest.json       # PWA 매니페스트
│   └── sw.js               # 서비스 워커
├── infrastructure/         # 모니터링 인프라 설정
│   ├── prometheus/         # Prometheus 설정
│   ├── grafana/            # Grafana 대시보드
│   ├── alertmanager/       # 알림 설정
│   └── logstash/           # 로그 수집
├── nginx/                  # Nginx 리버스 프록시
│   ├── nginx.conf          # 메인 설정
│   ├── conf.d/             # 사이트 설정
│   └── ssl/                # SSL 인증서 (샘플)
├── scripts/                # 배포 스크립트
├── docker-compose.yml      # 앱 컨테이너
└── Dockerfile              # 앱 이미지 빌드
```

---

## 🚀 빠른 시작

### 1. 환경 설정

```bash
cp .env.example .env
# .env 파일을 열어 필요한 값 설정
```

### 2. 의존성 설치 및 실행

```bash
npm install
npm start
```

### 3. Docker로 실행

```bash
docker-compose up -d
```

---

## 📋 템플릿 목록

### 백엔드 템플릿

#### 1. Google OAuth + 익명 로그인 (`src/middleware/passport.js`, `src/routes/auth.js`)
```javascript
// passport.js - Google OAuth 설정
passport.use(new GoogleStrategy({
  clientID: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  callbackURL: '/auth/google/callback',
  proxy: true // Cloudflare Tunnel 등 프록시 환경 지원
}, (accessToken, refreshToken, profile, done) => {
  // 사용자 조회/생성 로직
}));

// auth.js - 익명 세션 복구
router.post('/restore-session', (req, res) => {
  const { odSecret } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE session_secret = ?').get(odSecret);
  // localStorage에 저장된 시크릿으로 이전 세션 복구
});
```

#### 2. Socket.IO 실시간 채팅 (`src/utils/socket.js`)
```javascript
// 메시지 전송 + 알림
io.to(`room:${roomId}`).emit('message:new', savedMessage);
io.to(`user:${partnerId}`).emit('message:notification', savedMessage);

// 타이핑 인디케이터 (실시간 미리보기 포함)
socket.on('typing:live', (data) => {
  socket.to(`room:${roomId}`).emit('typing:live', {
    userId, userName, text: data.text
  });
});

// 온라인 상태 추적
const onlineUsers = new Map(); // Map<userId, Set<socketId>>
```

#### 3. VAPID 푸시 알림 (`src/routes/notifications.js`)
```javascript
const webpush = require('web-push');
webpush.setVapidDetails(
  process.env.VAPID_SUBJECT,
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

// 구독 저장
router.post('/subscribe', isAuthenticated, (req, res) => {
  const { endpoint, keys } = req.body;
  db.prepare('INSERT INTO push_subscriptions ...').run(...);
});
```

#### 4. Prometheus 메트릭 (`src/utils/metrics.js`)
```javascript
const client = require('prom-client');

const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration',
  labelNames: ['method', 'route', 'status']
});

const websocketConnections = new client.Gauge({
  name: 'websocket_connections_total',
  help: 'Active WebSocket connections'
});
```

#### 5. Winston + Logstash 로깅 (`src/utils/logger.js`)
```javascript
// Logstash TCP 전송
class LogstashTransport extends Transport {
  log(info, callback) {
    const socket = new net.Socket();
    socket.connect(this.port, this.host, () => {
      socket.write(JSON.stringify(info) + '\n');
    });
  }
}
```

---

### 프론트엔드 템플릿

#### 1. PWA 서비스 워커 (`public/sw.js`)
```javascript
// 캐시 전략 - Network First with Cache Fallback
self.addEventListener('fetch', (event) => {
  event.respondWith(
    fetch(event.request)
      .then(response => {
        cache.put(event.request, response.clone());
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

// 푸시 알림 처리
self.addEventListener('push', (event) => {
  const data = event.data.json();
  self.registration.showNotification(data.title, { body: data.body });
});
```

#### 2. 세션 복구 팝업 (`public/js/app.js`)
```javascript
function showSessionRecoveryPopup(savedName, savedSecret) {
  // localStorage에 저장된 이전 익명 세션 복구 여부 확인
  const overlay = document.createElement('div');
  overlay.className = 'session-recovery-overlay';
  // "예, 복구합니다" / "아니요, 새로 시작" 버튼
}
```

#### 3. 토스트 알림 + 팝콘 버블 애니메이션 (`public/css/style.css`)
```css
/* 팝콘처럼 튀어오르는 버블 */
@keyframes popcornBubble {
  0% { opacity: 0; transform: scale(0) translateY(0); }
  20% { opacity: 1; transform: scale(1.2) translateY(-10px); }
  40% { transform: scale(0.9) translateY(-25px) rotate(-5deg); }
  100% { opacity: 1; transform: scale(1) translateY(-20px); }
}

/* 인앱 토스트 알림 */
.in-app-toast {
  transform: translateX(120%);
  transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.in-app-toast.show { transform: translateX(0); }
```

---

### 인프라 템플릿

#### 1. Nginx 리버스 프록시 (`nginx/conf.d/default.conf`)
```nginx
upstream app {
    server app:3000;
}

server {
    listen 80;

    location / {
        proxy_pass http://app;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";  # WebSocket 지원
    }
}
```

#### 2. Prometheus 알림 규칙 (`infrastructure/prometheus/rules/alerts.yml`)
```yaml
groups:
  - name: app-alerts
    rules:
      - alert: HighErrorRate
        expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.1
        for: 5m
        labels:
          severity: critical
```

#### 3. Grafana 대시보드 (`infrastructure/grafana/dashboards/`)
- `nodejs-app.json` - Node.js 앱 성능 모니터링
- `docker-monitoring.json` - Docker 컨테이너 메트릭
- `system-overview.json` - 시스템 리소스 개요

#### 4. Docker Compose 프로덕션 (`docker-compose.yml`)
```yaml
services:
  app:
    build: .
    environment:
      - NODE_ENV=production
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
    deploy:
      resources:
        limits:
          memory: 512M
```

---

### 데이터베이스 스키마 (`src/models/database.js`)

```sql
-- 사용자 (Google OAuth + 익명)
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  google_id TEXT UNIQUE,
  name TEXT NOT NULL,
  email TEXT,
  is_anonymous INTEGER DEFAULT 0,
  session_secret TEXT  -- 익명 세션 복구용
);

-- 채팅방 (1:1)
CREATE TABLE chat_rooms (
  id INTEGER PRIMARY KEY,
  user1_id INTEGER REFERENCES users(id),
  user2_id INTEGER REFERENCES users(id),
  UNIQUE(user1_id, user2_id)
);

-- 채팅 메시지 (파일 첨부 지원)
CREATE TABLE chat_messages (
  id INTEGER PRIMARY KEY,
  room_id INTEGER REFERENCES chat_rooms(id),
  sender_id INTEGER REFERENCES users(id),
  message TEXT,
  attachment_id INTEGER REFERENCES attachments(id)
);

-- 푸시 구독
CREATE TABLE push_subscriptions (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  endpoint TEXT UNIQUE,
  p256dh TEXT,
  auth TEXT
);
```

---

## 🔧 환경 변수 설정

```bash
# .env.example 참조
PORT=3000
SESSION_SECRET=your-secret

# Google OAuth
GOOGLE_CLIENT_ID=xxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=xxx

# VAPID (npx web-push generate-vapid-keys)
VAPID_PUBLIC_KEY=xxx
VAPID_PRIVATE_KEY=xxx
VAPID_SUBJECT=mailto:admin@example.com

# SMTP (선택)
SMTP_HOST=smtp.gmail.com
SMTP_USER=your-email@gmail.com
SMTP_PASS=app-password
```

---

## 📚 주요 기능

| 기능 | 설명 | 관련 파일 |
|------|------|----------|
| Google OAuth | 소셜 로그인 | `passport.js`, `auth.js` |
| 익명 로그인 | 세션 복구 지원 | `auth.js`, `app.js` |
| 실시간 채팅 | Socket.IO 기반 | `socket.js` |
| 타이핑 미리보기 | 실시간 텍스트 전송 | `socket.js` |
| 푸시 알림 | VAPID Web Push | `notifications.js`, `sw.js` |
| 인앱 토스트 | 팝콘 애니메이션 | `app.js`, `style.css` |
| 파일 업로드 | Multer 기반 | `upload.js` |
| PWA | 오프라인 지원 | `sw.js`, `manifest.json` |
| 다크모드 | 시스템 설정 연동 | `style.css` |
| 메트릭 수집 | Prometheus | `metrics.js` |
| 로그 수집 | Winston + Logstash | `logger.js` |

---

## 📄 라이선스

MIT License
