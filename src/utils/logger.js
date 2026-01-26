const winston = require('winston');
const Transport = require('winston-transport');
const net = require('net');

// Logstash TCP Transport
class LogstashTransport extends Transport {
  constructor(opts) {
    super(opts);
    this.host = opts.host || 'localhost';
    this.port = opts.port || 5000;
    this.retryInterval = opts.retryInterval || 5000;
    this.maxRetries = opts.maxRetries || 10;
    this.retries = 0;
    this.connected = false;
    this.buffer = [];
    this.connect();
  }

  connect() {
    this.socket = new net.Socket();

    this.socket.on('connect', () => {
      this.connected = true;
      this.retries = 0;
      console.log('Connected to Logstash');

      // 버퍼에 있는 로그 전송
      while (this.buffer.length > 0) {
        const log = this.buffer.shift();
        this.send(log);
      }
    });

    this.socket.on('error', (err) => {
      this.connected = false;
      console.error('Logstash connection error:', err.message);
    });

    this.socket.on('close', () => {
      this.connected = false;
      if (this.retries < this.maxRetries) {
        this.retries++;
        setTimeout(() => this.connect(), this.retryInterval);
      }
    });

    this.socket.connect(this.port, this.host);
  }

  send(log) {
    if (this.socket && this.connected) {
      try {
        this.socket.write(JSON.stringify(log) + '\n');
      } catch (err) {
        this.buffer.push(log);
      }
    } else {
      this.buffer.push(log);
      if (this.buffer.length > 1000) {
        this.buffer.shift(); // 버퍼 오버플로우 방지
      }
    }
  }

  log(info, callback) {
    setImmediate(() => this.emit('logged', info));

    const log = {
      timestamp: new Date().toISOString(),
      level: info.level,
      message: info.message,
      service: 'community-app',
      ...info
    };

    this.send(log);
    callback();
  }
}

// 로거 설정
const logFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json()
);

const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length ? JSON.stringify(meta) : '';
    return `${timestamp} [${level}]: ${message} ${metaStr}`;
  })
);

// 환경에 따른 트랜스포트 설정
const transports = [
  new winston.transports.Console({
    format: process.env.NODE_ENV === 'production' ? logFormat : consoleFormat
  })
];

// Logstash 연결 (LOGSTASH_HOST 환경변수가 있으면 연결)
if (process.env.LOGSTASH_HOST) {
  transports.push(
    new LogstashTransport({
      host: process.env.LOGSTASH_HOST,
      port: parseInt(process.env.LOGSTASH_PORT) || 5000
    })
  );
}

// 파일 로깅 (선택사항)
if (process.env.LOG_FILE) {
  transports.push(
    new winston.transports.File({
      filename: 'logs/error.log',
      level: 'error',
      format: logFormat
    }),
    new winston.transports.File({
      filename: 'logs/combined.log',
      format: logFormat
    })
  );
}

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: logFormat,
  defaultMeta: { service: 'community-app' },
  transports
});

// HTTP 요청 로깅 미들웨어
function requestLogger(req, res, next) {
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;

    logger.info('HTTP Request', {
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      duration,
      ip: req.ip || req.connection.remoteAddress,
      userAgent: req.get('User-Agent'),
      userId: req.user?.id
    });
  });

  next();
}

// Socket.IO 이벤트 로깅
function socketLogger(socket, event, data) {
  logger.debug('Socket Event', {
    event,
    socketId: socket.id,
    userId: socket.user?.id,
    data: typeof data === 'object' ? JSON.stringify(data).substring(0, 200) : data
  });
}

module.exports = {
  logger,
  requestLogger,
  socketLogger,
  LogstashTransport
};
