require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const session = require('express-session');
const passport = require('passport');
const cors = require('cors');
const path = require('path');

const db = require('./models/database');
const setupPassport = require('./middleware/passport');
const authRoutes = require('./routes/auth');
const postRoutes = require('./routes/posts');
const commentRoutes = require('./routes/comments');
const uploadRoutes = require('./routes/upload');
const contactRoutes = require('./routes/contact');
const chatRoutes = require('./routes/chat');
const notificationRoutes = require('./routes/notifications');
const setupSocket = require('./utils/socket');
const { metricsMiddleware, metricsHandler, websocketConnections } = require('./utils/metrics');
const { logger, requestLogger } = require('./utils/logger');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Trust proxy (for Cloudflare Tunnel, nginx, etc.)
app.set('trust proxy', 1);

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '../public')));
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Metrics & Logging middleware
app.use(metricsMiddleware);
app.use(requestLogger);

// Session
const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET || 'community-secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    maxAge: 24 * 60 * 60 * 1000 // 24 hours
  }
});

app.use(sessionMiddleware);

// Passport
setupPassport(passport);
app.use(passport.initialize());
app.use(passport.session());

// Make io accessible to routes
app.set('io', io);

// Routes
app.use('/auth', authRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/notifications', notificationRoutes);

// Health check endpoint (for load balancer and monitoring)
app.get('/health', (req, res) => {
  try {
    // Check database connection
    db.prepare('SELECT 1').get();

    res.status(200).json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      version: process.env.npm_package_version || '1.0.0'
    });
  } catch (err) {
    res.status(503).json({
      status: 'unhealthy',
      error: err.message
    });
  }
});

// Readiness check (for Kubernetes/orchestration)
app.get('/ready', (req, res) => {
  try {
    db.prepare('SELECT 1').get();
    res.status(200).json({ ready: true });
  } catch (err) {
    res.status(503).json({ ready: false, error: err.message });
  }
});

// Prometheus metrics endpoint
app.get('/metrics', metricsHandler);

// User info endpoint
app.get('/api/me', (req, res) => {
  if (req.isAuthenticated()) {
    res.json({
      authenticated: true,
      user: {
        id: req.user.id,
        name: req.user.name,
        email: req.user.email
      }
    });
  } else {
    res.json({ authenticated: false });
  }
});

// Socket.IO setup
setupSocket(io, sessionMiddleware);

// SPA fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Track WebSocket connections for metrics
io.on('connection', (socket) => {
  websocketConnections.inc();
  socket.on('disconnect', () => {
    websocketConnections.dec();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  logger.info(`Server running on http://localhost:${PORT}`, { port: PORT });
});
