const db = require('../models/database');
const { sendNotificationToUser } = require('../routes/notifications');
const { logger } = require('./logger');
const { websocketMessages, chatMessagesTotal } = require('./metrics');

function setupSocket(io, sessionMiddleware) {
  // Share session with socket.io
  io.use((socket, next) => {
    sessionMiddleware(socket.request, {}, next);
  });

  // Online users tracking
  const onlineUsers = new Map(); // Map<userId, Set<socketId>>
  const typingUsers = new Map(); // Map<roomId, Set<userId>>

  io.on('connection', (socket) => {
    const session = socket.request.session;
    const userId = session?.passport?.user;

    if (!userId) {
      socket.disconnect();
      return;
    }

    console.log(`User ${userId} connected`);

    // Add to online users
    if (!onlineUsers.has(userId)) {
      onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId).add(socket.id);

    // Broadcast online status
    io.emit('user:online', { userId, online: true });

    // Join user's personal room
    socket.join(`user:${userId}`);

    // Join chat rooms
    socket.on('room:join', (roomId) => {
      // Verify user has access to room
      const room = db.prepare('SELECT * FROM chat_rooms WHERE id = ?').get(roomId);
      if (room && (room.user1_id === userId || room.user2_id === userId)) {
        socket.join(`room:${roomId}`);
        console.log(`User ${userId} joined room ${roomId}`);
      }
    });

    // Leave chat room
    socket.on('room:leave', (roomId) => {
      socket.leave(`room:${roomId}`);
      // Clear typing status
      if (typingUsers.has(roomId)) {
        typingUsers.get(roomId).delete(userId);
      }
    });

    // Handle new message (text or with attachment)
    socket.on('message:send', (data) => {
      const { roomId, message, attachmentId } = data;

      // Verify user has access to room
      const room = db.prepare('SELECT * FROM chat_rooms WHERE id = ?').get(roomId);
      if (!room || (room.user1_id !== userId && room.user2_id !== userId)) {
        socket.emit('error', { message: '채팅방에 접근할 수 없습니다.' });
        return;
      }

      // Check if partner is an offline anonymous user
      const partnerId = room.user1_id === userId ? room.user2_id : room.user1_id;
      const partner = db.prepare('SELECT * FROM users WHERE id = ?').get(partnerId);

      if (partner.is_anonymous === 1 && !onlineUsers.has(partnerId)) {
        socket.emit('error', {
          message: '더이상 메시지를 수신할 수 없는 사용자입니다.',
          type: 'anonymous_offline'
        });
        return;
      }

      // Save message to database
      const stmt = db.prepare('INSERT INTO chat_messages (room_id, sender_id, message, attachment_id) VALUES (?, ?, ?, ?)');
      const result = stmt.run(roomId, userId, message || null, attachmentId || null);

      // Get saved message with attachment info
      const savedMessage = db.prepare(`
        SELECT cm.*, u.name as sender_name,
          a.filename as attachment_filename,
          a.original_name as attachment_original_name,
          a.mimetype as attachment_mimetype,
          a.size as attachment_size
        FROM chat_messages cm
        JOIN users u ON cm.sender_id = u.id
        LEFT JOIN attachments a ON cm.attachment_id = a.id
        WHERE cm.id = ?
      `).get(result.lastInsertRowid);

      // Log message sent
      const sender = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
      logger.info('Chat message sent', {
        event: 'message:send',
        userId,
        userName: sender?.name,
        roomId,
        messageId: savedMessage.id,
        hasAttachment: !!attachmentId,
        messageLength: message?.length || 0,
        timestamp: new Date().toISOString()
      });
      websocketMessages.inc({ type: 'chat', direction: 'received' });
      chatMessagesTotal.inc();

      // Broadcast to room (for users who have the chat open)
      io.to(`room:${roomId}`).emit('message:new', savedMessage);

      // Always send notification to partner (for toast/bubble)
      io.to(`user:${partnerId}`).emit('message:notification', savedMessage);

      // Send push notification to offline partner (only for non-anonymous users)
      if (!onlineUsers.has(partnerId) && partner.is_anonymous !== 1) {
        const sender = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
        const notifBody = message || '파일을 보냈습니다.';
        sendNotificationToUser(
          partnerId,
          `${sender.name}님의 메시지`,
          notifBody.substring(0, 100),
          `/chat/${roomId}`
        );
      }

      // Clear typing status
      if (typingUsers.has(roomId)) {
        typingUsers.get(roomId).delete(userId);
        io.to(`room:${roomId}`).emit('typing:update', {
          roomId,
          typingUsers: Array.from(typingUsers.get(roomId))
        });
      }
    });

    // Handle typing status with live preview
    socket.on('typing:start', (roomId, text) => {
      if (!typingUsers.has(roomId)) {
        typingUsers.set(roomId, new Set());
      }
      typingUsers.get(roomId).add(userId);

      // Log typing event
      const user = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
      logger.info('Typing started', {
        event: 'typing:start',
        userId,
        userName: user?.name,
        roomId,
        timestamp: new Date().toISOString()
      });
      websocketMessages.inc({ type: 'typing', direction: 'received' });

      // Broadcast typing status to room with live text preview
      socket.to(`room:${roomId}`).emit('typing:update', {
        roomId,
        typingUsers: Array.from(typingUsers.get(roomId)),
        typingUserNames: getTypingUserNames(roomId, userId),
        liveText: text || '',
        typingUserId: userId
      });
    });

    // Handle live text update (real-time character by character)
    socket.on('typing:live', (data) => {
      const { roomId, text } = data;
      const user = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);

      // Broadcast live text to room
      socket.to(`room:${roomId}`).emit('typing:live', {
        roomId,
        userId,
        userName: user?.name,
        text: text || ''
      });
    });

    socket.on('typing:stop', (roomId) => {
      if (typingUsers.has(roomId)) {
        typingUsers.get(roomId).delete(userId);

        // Log typing stop
        const user = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
        logger.info('Typing stopped', {
          event: 'typing:stop',
          userId,
          userName: user?.name,
          roomId,
          timestamp: new Date().toISOString()
        });

        // Broadcast typing status to room
        socket.to(`room:${roomId}`).emit('typing:update', {
          roomId,
          typingUsers: Array.from(typingUsers.get(roomId)),
          typingUserNames: getTypingUserNames(roomId, userId)
        });
      }
    });

    // Handle disconnect
    socket.on('disconnect', () => {
      console.log(`User ${userId} disconnected`);

      // Remove from online users
      if (onlineUsers.has(userId)) {
        onlineUsers.get(userId).delete(socket.id);
        if (onlineUsers.get(userId).size === 0) {
          onlineUsers.delete(userId);
          // Broadcast offline status
          io.emit('user:online', { userId, online: false });
        }
      }

      // Clear all typing statuses for this user
      for (const [roomId, users] of typingUsers.entries()) {
        if (users.has(userId)) {
          users.delete(userId);
          io.to(`room:${roomId}`).emit('typing:update', {
            roomId,
            typingUsers: Array.from(users)
          });
        }
      }
    });

    // Get online status of a user
    socket.on('user:checkOnline', (targetUserId) => {
      socket.emit('user:online', {
        userId: targetUserId,
        online: onlineUsers.has(targetUserId)
      });
    });
  });

  // Helper function to get typing user names
  function getTypingUserNames(roomId, excludeUserId) {
    if (!typingUsers.has(roomId)) return [];

    const names = [];
    for (const uid of typingUsers.get(roomId)) {
      if (uid !== excludeUserId) {
        const user = db.prepare('SELECT name FROM users WHERE id = ?').get(uid);
        if (user) names.push(user.name);
      }
    }
    return names;
  }
}

module.exports = setupSocket;
