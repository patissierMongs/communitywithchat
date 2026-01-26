const promClient = require('prom-client');

// 기본 메트릭 수집 (CPU, 메모리, 이벤트 루프 등)
promClient.collectDefaultMetrics({
  prefix: 'community_',
  gcDurationBuckets: [0.001, 0.01, 0.1, 1, 2, 5]
});

// HTTP 요청 카운터
const httpRequestsTotal = new promClient.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'path', 'status']
});

// HTTP 요청 지속 시간 히스토그램
const httpRequestDuration = new promClient.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'path', 'status'],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]
});

// WebSocket 연결 게이지
const websocketConnections = new promClient.Gauge({
  name: 'websocket_connections_active',
  help: 'Number of active WebSocket connections'
});

// WebSocket 메시지 카운터
const websocketMessages = new promClient.Counter({
  name: 'websocket_messages_total',
  help: 'Total number of WebSocket messages',
  labelNames: ['type', 'direction'] // type: chat/typing/etc, direction: sent/received
});

// 게시글 카운터
const postsTotal = new promClient.Counter({
  name: 'posts_total',
  help: 'Total number of posts created',
  labelNames: ['action'] // created, updated, deleted
});

// 댓글 카운터
const commentsTotal = new promClient.Counter({
  name: 'comments_total',
  help: 'Total number of comments',
  labelNames: ['action']
});

// 채팅 메시지 카운터
const chatMessagesTotal = new promClient.Counter({
  name: 'chat_messages_total',
  help: 'Total number of chat messages sent'
});

// 활성 사용자 게이지
const activeUsers = new promClient.Gauge({
  name: 'active_users',
  help: 'Number of active users'
});

// 파일 업로드 카운터
const uploadsTotal = new promClient.Counter({
  name: 'uploads_total',
  help: 'Total number of file uploads',
  labelNames: ['type'] // image, document, etc
});

// 파일 업로드 크기 히스토그램
const uploadSize = new promClient.Histogram({
  name: 'upload_size_bytes',
  help: 'Size of uploaded files in bytes',
  buckets: [1024, 10240, 102400, 1048576, 10485760, 104857600] // 1KB to 100MB
});

// 데이터베이스 쿼리 히스토그램
const dbQueryDuration = new promClient.Histogram({
  name: 'db_query_duration_seconds',
  help: 'Duration of database queries in seconds',
  labelNames: ['operation'], // select, insert, update, delete
  buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1]
});

// Express 미들웨어
function metricsMiddleware(req, res, next) {
  const start = Date.now();

  res.on('finish', () => {
    const duration = (Date.now() - start) / 1000;
    const path = normalizePath(req.route?.path || req.path);

    httpRequestsTotal.inc({
      method: req.method,
      path: path,
      status: res.statusCode
    });

    httpRequestDuration.observe({
      method: req.method,
      path: path,
      status: res.statusCode
    }, duration);
  });

  next();
}

// 경로 정규화 (ID 파라미터 제거)
function normalizePath(path) {
  return path
    .replace(/\/\d+/g, '/:id')
    .replace(/\/[a-f0-9-]{36}/g, '/:uuid');
}

// 메트릭 엔드포인트 핸들러
async function metricsHandler(req, res) {
  try {
    res.set('Content-Type', promClient.register.contentType);
    res.send(await promClient.register.metrics());
  } catch (err) {
    res.status(500).send(err.message);
  }
}

module.exports = {
  promClient,
  httpRequestsTotal,
  httpRequestDuration,
  websocketConnections,
  websocketMessages,
  postsTotal,
  commentsTotal,
  chatMessagesTotal,
  activeUsers,
  uploadsTotal,
  uploadSize,
  dbQueryDuration,
  metricsMiddleware,
  metricsHandler
};
