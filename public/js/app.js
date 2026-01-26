// State
let currentUser = null;
let socket = null;
let currentRoomId = null;
let currentPartnerId = null;
let currentPartnerIsAnonymous = false;
let currentPage = 1;
let uploadedFiles = [];
let typingTimeout = null;
let chatPendingFile = null;
let pushSubscription = null;
let unreadMessages = 0;
let toastContainer = null;

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  checkAuth();
  setupEventListeners();
  handleInitialRoute();
  initToastContainer();
  initChatBubbleContainer();
});

// Toast Container
function initToastContainer() {
  toastContainer = document.createElement('div');
  toastContainer.className = 'toast-container';
  document.body.appendChild(toastContainer);
}

// Chat Bubble Container for popcorn effect
function initChatBubbleContainer() {
  const chatNavItem = document.querySelector('.nav-item[data-view="chat"]');
  if (chatNavItem && !chatNavItem.querySelector('.chat-bubble-container')) {
    const container = document.createElement('div');
    container.className = 'chat-bubble-container';
    chatNavItem.appendChild(container);
  }
}

// History API - 뒤로가기 지원
function handleInitialRoute() {
  const path = window.location.pathname;
  const hash = window.location.hash;

  if (hash.startsWith('#/post/')) {
    const postId = hash.replace('#/post/', '');
    viewPost(parseInt(postId), false);
  } else if (hash === '#/chat') {
    switchView('chat', false);
    document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
    document.querySelector('.nav-item[data-view="chat"]').classList.add('active');
  } else if (hash === '#/write') {
    showWriteView(false);
  } else {
    loadPosts();
    history.replaceState({ view: 'board' }, '', '#/');
  }
}

// 뒤로가기/앞으로가기 이벤트 처리
window.addEventListener('popstate', (e) => {
  const state = e.state;

  if (!state) {
    showBoard(false);
    return;
  }

  switch (state.view) {
    case 'board':
      showBoardView();
      loadPosts(state.page || 1);
      break;
    case 'post':
      viewPost(state.postId, false);
      break;
    case 'chat':
      showChatView();
      break;
    case 'write':
      showWriteViewOnly();
      break;
    default:
      showBoardView();
      loadPosts();
  }
});

function showBoardView() {
  showView('boardView');
  document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
  document.querySelector('.nav-item[data-view="board"]').classList.add('active');
}

function showChatView() {
  showView('chatView');
  loadChatRooms();
  document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
  document.querySelector('.nav-item[data-view="chat"]').classList.add('active');
}

function showWriteViewOnly() {
  showView('writeView');
}

function showWriteView(pushState = true) {
  document.getElementById('writeViewTitle').textContent = '새 글 작성';
  document.getElementById('editPostId').value = '';
  document.getElementById('postTitle').value = '';
  document.getElementById('postContent').value = '';
  document.getElementById('filePreview').innerHTML = '';
  uploadedFiles = [];
  showView('writeView');
  if (pushState) {
    history.pushState({ view: 'write' }, '', '#/write');
  }
}

// Auth
async function checkAuth() {
  try {
    const res = await fetch('/auth/status');
    const data = await res.json();

    if (data.authenticated) {
      currentUser = data.user;
      // Save session secret if anonymous
      if (data.sessionSecret) {
        localStorage.setItem('anonSessionSecret', data.sessionSecret);
        localStorage.setItem('anonUserName', data.user.name);
      }
      updateAuthUI();
      initSocket();
      initPushNotifications();
    } else if (data.needsSession) {
      // Check if we have a previous session to restore
      const savedSecret = localStorage.getItem('anonSessionSecret');
      const savedName = localStorage.getItem('anonUserName');

      if (savedSecret && savedName) {
        // Show recovery popup
        showSessionRecoveryPopup(savedName, savedSecret);
      } else {
        // Create new session directly
        await createNewSession();
      }
    }
  } catch (err) {
    console.error('Auth check failed:', err);
  }
}

// Session Recovery Popup
function showSessionRecoveryPopup(savedName, savedSecret) {
  const overlay = document.createElement('div');
  overlay.className = 'session-recovery-overlay';
  overlay.innerHTML = `
    <div class="session-recovery-popup">
      <h3>이전 세션 복구</h3>
      <p>이전에 <strong>${escapeHtml(savedName)}</strong>(으)로 접속한 기록이 있습니다.</p>
      <p>이전 계정으로 계속하시겠습니까?</p>
      <div class="session-recovery-buttons">
        <button class="btn btn-primary" id="restoreSessionBtn">예, 복구합니다</button>
        <button class="btn btn-secondary" id="newSessionBtn">아니요, 새로 시작</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  document.getElementById('restoreSessionBtn').addEventListener('click', async () => {
    overlay.remove();
    await restoreSession(savedSecret);
  });

  document.getElementById('newSessionBtn').addEventListener('click', async () => {
    overlay.remove();
    localStorage.removeItem('anonSessionSecret');
    localStorage.removeItem('anonUserName');
    await createNewSession();
  });
}

async function restoreSession(secret) {
  try {
    const res = await fetch('/auth/restore-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ odSecret: secret })
    });
    const data = await res.json();

    if (data.restored) {
      currentUser = data.user;
      updateAuthUI();
      initSocket();
      initPushNotifications();
      loadPosts();
    } else {
      // Session not found, create new
      localStorage.removeItem('anonSessionSecret');
      localStorage.removeItem('anonUserName');
      await createNewSession();
    }
  } catch (err) {
    console.error('Session restore failed:', err);
    await createNewSession();
  }
}

async function createNewSession() {
  try {
    const res = await fetch('/auth/new-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    const data = await res.json();

    if (data.authenticated) {
      currentUser = data.user;
      if (data.sessionSecret) {
        localStorage.setItem('anonSessionSecret', data.sessionSecret);
        localStorage.setItem('anonUserName', data.user.name);
      }
      updateAuthUI();
      initSocket();
      initPushNotifications();
      loadPosts();
    }
  } catch (err) {
    console.error('New session creation failed:', err);
  }
}

function updateAuthUI() {
  const authSection = document.getElementById('authSection');
  const commentForm = document.getElementById('commentForm');

  if (currentUser) {
    const anonymousBadge = currentUser.isAnonymous ? '<span style="font-size:0.75rem;color:#6c757d;">(익명)</span>' : '';
    const logoutBtn = currentUser.isAnonymous ? '' : '<a href="/auth/logout" class="btn btn-outline">로그아웃</a>';
    authSection.innerHTML = `
      <div id="notificationContainer" class="notification-container"></div>
      <span class="user-info">
        <span class="user-name">${currentUser.name} ${anonymousBadge}</span>
      </span>
      ${currentUser.isAnonymous ? '<a href="/auth/google" class="btn btn-primary btn-sm">Google 연동</a>' : logoutBtn}
    `;
    commentForm.style.display = 'block';
  }
}

// Push Notifications
async function initPushNotifications() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    console.log('Push notifications not supported');
    return;
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    pushSubscription = await registration.pushManager.getSubscription();

    updateNotificationButton();
  } catch (err) {
    console.error('Push init error:', err);
  }
}

function updateNotificationButton() {
  const container = document.getElementById('notificationContainer');
  if (!container) return;

  if (pushSubscription) {
    container.innerHTML = `
      <span class="notification-status on">알림을 받습니다</span>
      <button id="notificationBtn" class="notification-toggle on" title="알림 끄기"></button>
    `;
  } else {
    container.innerHTML = `
      <span class="notification-status off">알림을 받지 않습니다</span>
      <button id="notificationBtn" class="notification-toggle off" title="알림 켜기"></button>
    `;
  }

  // Re-attach event listener
  document.getElementById('notificationBtn').addEventListener('click', toggleNotifications);
}

async function toggleNotifications() {
  if (!currentUser) return;

  const btn = document.getElementById('notificationBtn');
  btn.disabled = true;

  try {
    if (pushSubscription) {
      // Unsubscribe
      await fetch('/api/notifications/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: pushSubscription.endpoint })
      });

      await pushSubscription.unsubscribe();
      pushSubscription = null;
    } else {
      // Request permission first
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        updateNotificationButton();
        return;
      }

      // Subscribe
      const res = await fetch('/api/notifications/vapid-public-key');
      const { publicKey } = await res.json();

      const registration = await navigator.serviceWorker.ready;
      pushSubscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey)
      });

      await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pushSubscription.toJSON())
      });
    }

    updateNotificationButton();
  } catch (err) {
    console.error('Notification toggle error:', err);
    updateNotificationButton();
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// Socket.IO
function initSocket() {
  socket = io();

  socket.on('connect', () => {
    console.log('Socket connected');
    if (currentRoomId) {
      socket.emit('room:join', currentRoomId);
    }
  });

  // Listen for new chat rooms created for this user
  socket.on('room:created', (room) => {
    loadChatRooms();
    // If in chat view but no room selected, show notification
    if (document.getElementById('chatView').classList.contains('active') && !currentRoomId) {
      showNewChatNotification(room);
    }
  });

  socket.on('message:new', (message) => {
    // Always update room list
    loadChatRooms();

    if (currentRoomId === message.room_id) {
      appendMessage(message);
      scrollToBottom();
    }
    // Note: notifications are now handled by 'message:notification' event
  });

  // Separate event for notifications (when user is NOT in the chat room)
  socket.on('message:notification', (message) => {
    // Update room list
    loadChatRooms();

    // Show notification (user is definitely not in this room)
    showMessageNotification(message);
  });

  socket.on('typing:update', (data) => {
    if (currentRoomId === data.roomId) {
      const indicator = document.getElementById('typingIndicator');
      const typingText = document.getElementById('typingText');

      if (data.typingUserNames && data.typingUserNames.length > 0) {
        let html = `<span class="typing-dots"><span></span><span></span><span></span></span> ${data.typingUserNames.join(', ')}님이 입력 중...`;
        if (data.liveText) {
          html += `<span class="typing-preview">${escapeHtml(data.liveText)}</span>`;
        }
        typingText.innerHTML = html;
        indicator.style.display = 'block';
      } else {
        indicator.style.display = 'none';
      }
    }
  });

  // Real-time live text preview
  socket.on('typing:live', (data) => {
    if (currentRoomId === data.roomId) {
      const indicator = document.getElementById('typingIndicator');
      const typingText = document.getElementById('typingText');

      if (data.text) {
        typingText.innerHTML = `<span class="typing-dots"><span></span><span></span><span></span></span> ${escapeHtml(data.userName)}님이 입력 중...<span class="typing-preview">${escapeHtml(data.text)}</span>`;
        indicator.style.display = 'block';
      }
    }
  });

  socket.on('user:online', (data) => {
    if (data.userId === currentPartnerId) {
      updateOnlineStatus(data.userId, data.online);
      // Check if anonymous partner went offline
      if (!data.online && currentPartnerIsAnonymous) {
        showAnonymousOfflineWarning();
      }
    }
  });

  socket.on('error', (data) => {
    if (data.type === 'anonymous_offline') {
      alert(data.message);
      showAnonymousOfflineWarning();
    } else {
      alert(data.message || '오류가 발생했습니다.');
    }
  });
}

// Show notification for new messages
function showMessageNotification(message) {
  if (message.sender_id === currentUser.id) return;

  // Update unread count
  unreadMessages++;
  updateUnreadBadge();

  // Show popcorn bubble on chat button
  showPopcornBubble(message);

  // Show in-app toast notification
  showInAppToast(message);
}

// Popcorn bubble effect on chat nav button
function showPopcornBubble(message) {
  const chatNavItem = document.querySelector('.nav-item[data-view="chat"]');
  if (!chatNavItem) return;

  let container = chatNavItem.querySelector('.chat-bubble-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'chat-bubble-container';
    chatNavItem.appendChild(container);
  }

  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble';

  // Random position within container
  const randomX = Math.random() * 60 - 30; // -30 to 30
  const randomRotation = Math.random() * 10 - 5; // -5 to 5
  bubble.style.left = `calc(50% + ${randomX}px)`;
  bubble.style.setProperty('--rotate', `${randomRotation}deg`);

  // Show sender name or short message
  const text = message.sender_name?.substring(0, 6) || '새 메시지';
  bubble.textContent = text;

  container.appendChild(bubble);

  // Remove bubble after animation
  setTimeout(() => {
    bubble.classList.add('pop-out');
    setTimeout(() => bubble.remove(), 400);
  }, 2500);
}

// Update unread badge on chat nav
function updateUnreadBadge() {
  const chatNavItem = document.querySelector('.nav-item[data-view="chat"]');
  if (!chatNavItem) return;

  let badge = chatNavItem.querySelector('.unread-badge');

  if (unreadMessages > 0) {
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'unread-badge';
      chatNavItem.appendChild(badge);
    }
    badge.textContent = unreadMessages > 99 ? '99+' : unreadMessages;
  } else if (badge) {
    badge.remove();
  }
}

// Clear unread when switching to chat
function clearUnreadMessages() {
  unreadMessages = 0;
  updateUnreadBadge();

  // Clear all bubbles
  const container = document.querySelector('.chat-bubble-container');
  if (container) {
    container.innerHTML = '';
  }
}

// In-app toast notification
function showInAppToast(message) {
  if (!toastContainer) return;

  const toast = document.createElement('div');
  toast.className = 'in-app-toast';

  const initial = (message.sender_name || '?')[0].toUpperCase();
  const msgText = message.message ? escapeHtml(message.message.substring(0, 50)) : '📎 파일을 보냈습니다';

  toast.innerHTML = `
    <div class="toast-avatar">${initial}</div>
    <div class="toast-content">
      <div class="toast-title">
        ${escapeHtml(message.sender_name)}
        <span class="toast-time">방금</span>
      </div>
      <div class="toast-message">${msgText}</div>
    </div>
    <button class="toast-close" onclick="event.stopPropagation(); this.parentElement.remove();">×</button>
  `;

  toast.onclick = () => {
    document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
    document.querySelector('.nav-item[data-view="chat"]').classList.add('active');
    switchView('chat');
    toast.classList.add('hiding');
    setTimeout(() => toast.remove(), 200);
  };

  toastContainer.appendChild(toast);

  // Trigger animation
  requestAnimationFrame(() => {
    toast.classList.add('show');
  });

  // Auto hide after 5 seconds
  setTimeout(() => {
    if (toast.parentElement) {
      toast.classList.add('hiding');
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 200);
    }
  }, 5000);
}

function showNewChatNotification(room) {
  const toast = document.createElement('div');
  toast.className = 'notification-toast';
  toast.innerHTML = `<strong>${escapeHtml(room.partner_name)}</strong><p>새 대화가 시작되었습니다</p>`;
  document.body.appendChild(toast);
  setTimeout(() => toast.classList.add('show'), 10);
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// Event Listeners
function setupEventListeners() {
  // Navigation
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
      const view = item.dataset.view;
      switchView(view);

      document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
      item.classList.add('active');
    });
  });

  // Post Form
  document.getElementById('postForm').addEventListener('submit', handlePostSubmit);
  document.getElementById('postFiles').addEventListener('change', handleFileSelect);

  // Comment Form
  document.getElementById('commentForm').addEventListener('submit', handleCommentSubmit);

  // Contact
  document.getElementById('contactBtn').addEventListener('click', openContactModal);
  document.getElementById('contactForm').addEventListener('submit', handleContactSubmit);

  // Write Post
  document.getElementById('writePostBtn').addEventListener('click', () => {
    showWriteView(true);
  });

  // Chat
  document.getElementById('newChatBtn').addEventListener('click', openUserSelectModal);
  document.getElementById('chatForm').addEventListener('submit', handleChatSubmit);
  document.getElementById('chatInput').addEventListener('input', handleTyping);

  // Chat file upload
  document.getElementById('chatFileInput').addEventListener('change', handleChatFileSelect);
}

// Views
function switchView(view, pushState = true) {
  if (view === 'board') {
    showBoard(pushState);
  } else if (view === 'chat') {
    showView('chatView');
    loadChatRooms();
    clearUnreadMessages(); // Clear unread when entering chat
    if (pushState) {
      history.pushState({ view: 'chat' }, '', '#/chat');
    }
  }
}

function showView(viewId) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById(viewId).classList.add('active');
}

function showBoard(pushState = true) {
  showView('boardView');
  loadPosts();
  document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
  document.querySelector('.nav-item[data-view="board"]').classList.add('active');
  if (pushState) {
    history.pushState({ view: 'board' }, '', '#/');
  }
}

// Posts
async function loadPosts(page = 1) {
  try {
    const res = await fetch(`/api/posts?page=${page}`);
    const data = await res.json();

    currentPage = page;
    renderPosts(data.posts);
    renderPagination(data.pagination);
  } catch (err) {
    console.error('Failed to load posts:', err);
  }
}

function renderPosts(posts) {
  const container = document.getElementById('postList');

  if (posts.length === 0) {
    container.innerHTML = '<div class="loading">게시글이 없습니다.</div>';
    return;
  }

  container.innerHTML = posts.map(post => `
    <div class="post-item" onclick="viewPost(${post.id})">
      <div class="post-title">${escapeHtml(post.title)}</div>
      <div class="post-meta">
        <span class="clickable-author" onclick="event.stopPropagation(); openChatWithUser(${post.user_id}, '${escapeHtml(post.author_name)}')">${escapeHtml(post.author_name)}</span>
        <span>${formatDate(post.created_at)}</span>
        <span>댓글 ${post.comment_count}</span>
      </div>
    </div>
  `).join('');
}

function renderPagination(pagination) {
  const container = document.getElementById('pagination');

  if (pagination.totalPages <= 1) {
    container.innerHTML = '';
    return;
  }

  let html = '';
  for (let i = 1; i <= pagination.totalPages; i++) {
    html += `<button class="${i === pagination.page ? 'active' : ''}" onclick="loadPosts(${i})">${i}</button>`;
  }
  container.innerHTML = html;
}

async function viewPost(postId, pushState = true) {
  try {
    const res = await fetch(`/api/posts/${postId}`);
    const data = await res.json();

    renderPostDetail(data.post, data.attachments);
    loadComments(postId);
    showView('postDetailView');

    if (pushState) {
      history.pushState({ view: 'post', postId: postId }, '', `#/post/${postId}`);
    }
  } catch (err) {
    console.error('Failed to load post:', err);
  }
}

function renderPostDetail(post, attachments) {
  const container = document.getElementById('postDetail');

  let attachmentsHtml = '';
  if (attachments && attachments.length > 0) {
    attachmentsHtml = `
      <div class="attachments">
        <strong>첨부파일:</strong>
        ${attachments.map(a => {
          if (a.mimetype.startsWith('image/')) {
            return `<div class="attachment-item"><img src="/uploads/${a.filename}" alt="${escapeHtml(a.original_name)}"></div>`;
          } else {
            return `<div class="attachment-item"><a href="/uploads/${a.filename}" download="${escapeHtml(a.original_name)}">${escapeHtml(a.original_name)}</a></div>`;
          }
        }).join('')}
      </div>
    `;
  }

  let actionsHtml = '';
  if (currentUser && currentUser.id === post.user_id) {
    actionsHtml = `
      <div class="post-actions">
        <button class="btn btn-secondary" onclick="editPost(${post.id})">수정</button>
        <button class="btn btn-danger" onclick="deletePost(${post.id})">삭제</button>
      </div>
    `;
  }

  container.innerHTML = `
    <h2>${escapeHtml(post.title)}</h2>
    <div class="meta">
      <span class="clickable-author" onclick="openChatWithUser(${post.user_id}, '${escapeHtml(post.author_name)}')">${escapeHtml(post.author_name)}</span> ·
      <span>${formatDate(post.created_at)}</span>
    </div>
    <div class="content">${escapeHtml(post.content)}</div>
    ${attachmentsHtml}
    ${actionsHtml}
  `;

  // Store current post id for comments
  container.dataset.postId = post.id;
}

async function handlePostSubmit(e) {
  e.preventDefault();

  const editId = document.getElementById('editPostId').value;
  const title = document.getElementById('postTitle').value;
  const content = document.getElementById('postContent').value;

  try {
    // Upload files first
    const attachmentIds = await uploadFiles();

    const url = editId ? `/api/posts/${editId}` : '/api/posts';
    const method = editId ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, content, attachmentIds })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error);
    }

    showBoard();
  } catch (err) {
    alert(err.message);
  }
}

async function editPost(postId) {
  try {
    const res = await fetch(`/api/posts/${postId}`);
    const data = await res.json();

    document.getElementById('writeViewTitle').textContent = '글 수정';
    document.getElementById('editPostId').value = postId;
    document.getElementById('postTitle').value = data.post.title;
    document.getElementById('postContent').value = data.post.content;
    document.getElementById('filePreview').innerHTML = '';
    uploadedFiles = [];

    showView('writeView');
  } catch (err) {
    alert('글을 불러오는데 실패했습니다.');
  }
}

async function deletePost(postId) {
  if (!confirm('정말 삭제하시겠습니까?')) return;

  try {
    const res = await fetch(`/api/posts/${postId}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('삭제 실패');
    showBoard();
  } catch (err) {
    alert(err.message);
  }
}

// Comments
async function loadComments(postId) {
  try {
    const res = await fetch(`/api/comments/post/${postId}`);
    const comments = await res.json();
    renderComments(comments);
  } catch (err) {
    console.error('Failed to load comments:', err);
  }
}

function renderComments(comments) {
  const container = document.getElementById('commentList');

  if (comments.length === 0) {
    container.innerHTML = '<div class="loading">댓글이 없습니다.</div>';
    return;
  }

  container.innerHTML = comments.map(c => `
    <div class="comment-item">
      <div class="comment-author clickable-author" onclick="openChatWithUser(${c.user_id}, '${escapeHtml(c.author_name)}')">${escapeHtml(c.author_name)}</div>
      <div class="comment-content">${escapeHtml(c.content)}</div>
      ${c.attachments && c.attachments.length > 0 ? `
        <div class="comment-attachments">
          ${c.attachments.map(a => {
            if (a.mimetype.startsWith('image/')) {
              return `<img src="/uploads/${a.filename}" style="max-width:100px;max-height:100px;">`;
            }
            return `<a href="/uploads/${a.filename}" download>${escapeHtml(a.original_name)}</a>`;
          }).join(' ')}
        </div>
      ` : ''}
      <div class="comment-date">${formatDate(c.created_at)}</div>
    </div>
  `).join('');
}

async function handleCommentSubmit(e) {
  e.preventDefault();

  const postId = document.getElementById('postDetail').dataset.postId;
  const content = document.getElementById('commentContent').value;
  const files = document.getElementById('commentFiles').files;

  try {
    // Upload files if any
    let attachmentIds = [];
    if (files.length > 0) {
      const formData = new FormData();
      for (const file of files) {
        formData.append('files', file);
      }
      const uploadRes = await fetch('/api/upload/multiple', {
        method: 'POST',
        body: formData
      });
      if (uploadRes.ok) {
        const uploaded = await uploadRes.json();
        attachmentIds = uploaded.map(f => f.id);
      }
    }

    const res = await fetch('/api/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ postId: parseInt(postId), content, attachmentIds })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error);
    }

    document.getElementById('commentContent').value = '';
    document.getElementById('commentFiles').value = '';
    loadComments(postId);
  } catch (err) {
    alert(err.message);
  }
}

// File Upload
function handleFileSelect(e) {
  const files = e.target.files;
  const preview = document.getElementById('filePreview');

  for (const file of files) {
    uploadedFiles.push(file);

    const item = document.createElement('div');
    item.className = 'file-preview-item';

    if (file.type.startsWith('image/')) {
      const img = document.createElement('img');
      img.src = URL.createObjectURL(file);
      item.appendChild(img);
    } else {
      item.textContent = file.name;
    }

    const removeBtn = document.createElement('button');
    removeBtn.className = 'remove';
    removeBtn.textContent = '×';
    removeBtn.onclick = () => {
      const idx = uploadedFiles.indexOf(file);
      if (idx > -1) uploadedFiles.splice(idx, 1);
      item.remove();
    };
    item.appendChild(removeBtn);

    preview.appendChild(item);
  }
}

async function uploadFiles() {
  if (uploadedFiles.length === 0) return [];

  const formData = new FormData();
  for (const file of uploadedFiles) {
    formData.append('files', file);
  }

  const res = await fetch('/api/upload/multiple', {
    method: 'POST',
    body: formData
  });

  if (!res.ok) throw new Error('파일 업로드 실패');

  const uploaded = await res.json();
  uploadedFiles = [];
  return uploaded.map(f => f.id);
}

// Chat
function showChatSidebar() {
  const sidebar = document.querySelector('.chat-sidebar');
  if (sidebar) {
    sidebar.classList.remove('hidden');
  }
}

async function loadChatRooms() {
  try {
    const res = await fetch('/api/chat/rooms');
    const rooms = await res.json();
    renderChatRooms(rooms);
  } catch (err) {
    console.error('Failed to load chat rooms:', err);
  }
}

function renderChatRooms(rooms) {
  const container = document.getElementById('chatRoomList');

  if (rooms.length === 0) {
    container.innerHTML = '<div class="loading">채팅방이 없습니다.</div>';
    return;
  }

  container.innerHTML = rooms.map(room => `
    <div class="chat-room-item ${currentRoomId === room.id ? 'active' : ''}" onclick="openChatRoom(${room.id}, '${escapeHtml(room.partner_name)}', ${room.partner_id})">
      <div class="chat-room-name">${escapeHtml(room.partner_name)}</div>
      <div class="chat-room-preview">${room.last_message ? escapeHtml(room.last_message) : '새 대화'}</div>
    </div>
  `).join('');
}

async function openChatRoom(roomId, partnerName, partnerId, partnerIsAnonymous = false) {
  currentRoomId = roomId;
  currentPartnerId = partnerId;
  currentPartnerIsAnonymous = partnerIsAnonymous;

  document.getElementById('chatPlaceholder').style.display = 'none';
  document.getElementById('chatArea').style.display = 'flex';

  // Hide sidebar on mobile
  const sidebar = document.querySelector('.chat-sidebar');
  if (window.innerWidth <= 768 && sidebar) {
    sidebar.classList.add('hidden');
  }
  document.getElementById('chatPartnerName').textContent = partnerName + (partnerIsAnonymous ? ' (익명)' : '');
  document.getElementById('typingIndicator').style.display = 'none';
  clearChatFilePreview();
  hideAnonymousOfflineWarning();

  // Join room
  if (socket) {
    socket.emit('room:join', roomId);
    socket.emit('user:checkOnline', partnerId);
  }

  // Check partner status
  try {
    const statusRes = await fetch(`/api/chat/rooms/${roomId}/partner-status`);
    const status = await statusRes.json();
    currentPartnerIsAnonymous = status.isAnonymous;
  } catch (err) {
    console.error('Failed to get partner status:', err);
  }

  // Load messages
  try {
    const res = await fetch(`/api/chat/rooms/${roomId}/messages`);
    const messages = await res.json();
    renderMessages(messages);
    scrollToBottom();
  } catch (err) {
    console.error('Failed to load messages:', err);
  }

  // Update room list selection
  document.querySelectorAll('.chat-room-item').forEach(item => {
    item.classList.remove('active');
    if (item.onclick && item.onclick.toString().includes(`openChatRoom(${roomId},`)) {
      item.classList.add('active');
    }
  });
  // Also try to find by roomId data attribute or content
  const activeRoom = document.querySelector(`.chat-room-item[data-room-id="${roomId}"]`);
  if (activeRoom) activeRoom.classList.add('active');
}

function renderMessages(messages) {
  const container = document.getElementById('chatMessages');
  container.innerHTML = messages.map(m => createMessageHTML(m)).join('');
}

function createMessageHTML(m) {
  const isSent = m.sender_id === currentUser.id;
  let attachmentHtml = '';

  if (m.attachment_filename) {
    if (m.attachment_mimetype && m.attachment_mimetype.startsWith('image/')) {
      attachmentHtml = `
        <div class="message-attachment">
          <img src="/uploads/${m.attachment_filename}" alt="${escapeHtml(m.attachment_original_name)}" onclick="window.open('/uploads/${m.attachment_filename}')">
        </div>
      `;
    } else {
      attachmentHtml = `
        <div class="message-attachment">
          <a href="/uploads/${m.attachment_filename}" download="${escapeHtml(m.attachment_original_name)}">
            📎 ${escapeHtml(m.attachment_original_name)}
          </a>
        </div>
      `;
    }
  }

  return `
    <div class="message ${isSent ? 'sent' : 'received'}">
      ${m.message ? `<div class="text">${escapeHtml(m.message)}</div>` : ''}
      ${attachmentHtml}
      <div class="time">${formatTime(m.created_at)}</div>
    </div>
  `;
}

function appendMessage(message) {
  const container = document.getElementById('chatMessages');
  const div = document.createElement('div');
  div.innerHTML = createMessageHTML(message);
  container.appendChild(div.firstElementChild);
}

function scrollToBottom() {
  const container = document.getElementById('chatMessages');
  container.scrollTop = container.scrollHeight;
}

// Chat file handling
function handleChatFileSelect(e) {
  const file = e.target.files[0];
  if (!file) return;

  chatPendingFile = file;
  showChatFilePreview(file);
}

function showChatFilePreview(file) {
  const preview = document.getElementById('chatFilePreview');
  preview.style.display = 'flex';

  if (file.type.startsWith('image/')) {
    preview.innerHTML = `
      <img src="${URL.createObjectURL(file)}" alt="preview">
      <span class="file-name">${escapeHtml(file.name)}</span>
      <button class="remove-file" onclick="clearChatFilePreview()">×</button>
    `;
  } else {
    preview.innerHTML = `
      <span>📎</span>
      <span class="file-name">${escapeHtml(file.name)}</span>
      <button class="remove-file" onclick="clearChatFilePreview()">×</button>
    `;
  }
}

function clearChatFilePreview() {
  chatPendingFile = null;
  document.getElementById('chatFileInput').value = '';
  document.getElementById('chatFilePreview').style.display = 'none';
}

async function handleChatSubmit(e) {
  e.preventDefault();

  const input = document.getElementById('chatInput');
  const message = input.value.trim();

  if (!message && !chatPendingFile) return;
  if (!currentRoomId) return;

  try {
    let attachmentId = null;

    // Upload file if pending
    if (chatPendingFile) {
      const formData = new FormData();
      formData.append('file', chatPendingFile);

      const uploadRes = await fetch('/api/upload/direct', {
        method: 'POST',
        body: formData
      });

      if (uploadRes.ok) {
        const uploaded = await uploadRes.json();
        attachmentId = uploaded.id;
      }
    }

    socket.emit('message:send', {
      roomId: currentRoomId,
      message: message || null,
      attachmentId
    });

    socket.emit('typing:stop', currentRoomId);
    input.value = '';
    clearChatFilePreview();
  } catch (err) {
    alert('메시지 전송에 실패했습니다.');
  }
}

function handleTyping(e) {
  if (!currentRoomId || !socket) return;

  const text = e?.target?.value || '';

  // Send typing start with current text
  socket.emit('typing:start', currentRoomId, text);

  // Send live text update for real-time preview
  socket.emit('typing:live', { roomId: currentRoomId, text });

  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(() => {
    socket.emit('typing:stop', currentRoomId);
  }, 2000);
}

function updateOnlineStatus(userId, online) {
  const statusEl = document.getElementById('chatOnlineStatus');
  statusEl.textContent = online ? '온라인' : '오프라인';
  statusEl.className = `online-status ${online ? 'online' : ''}`;

  // Show warning if anonymous partner goes offline
  if (!online && currentPartnerIsAnonymous) {
    showAnonymousOfflineWarning();
  } else {
    hideAnonymousOfflineWarning();
  }
}

function showAnonymousOfflineWarning() {
  let warning = document.getElementById('anonymousOfflineWarning');
  if (!warning) {
    warning = document.createElement('div');
    warning.id = 'anonymousOfflineWarning';
    warning.className = 'anonymous-offline-warning';
    warning.textContent = '⚠️ 더이상 메시지를 수신할 수 없는 사용자입니다.';
    const chatForm = document.getElementById('chatForm');
    chatForm.parentNode.insertBefore(warning, chatForm);
  }
  warning.style.display = 'block';

  // Disable chat input
  document.getElementById('chatInput').disabled = true;
  document.querySelector('#chatForm button[type="submit"]').disabled = true;
}

function hideAnonymousOfflineWarning() {
  const warning = document.getElementById('anonymousOfflineWarning');
  if (warning) {
    warning.style.display = 'none';
  }
  // Enable chat input
  document.getElementById('chatInput').disabled = false;
  document.querySelector('#chatForm button[type="submit"]').disabled = false;
}

async function openUserSelectModal() {
  try {
    const res = await fetch('/api/chat/users');
    const users = await res.json();

    const container = document.getElementById('userList');
    if (users.length === 0) {
      container.innerHTML = '<div class="loading">다른 사용자가 없습니다.</div>';
    } else {
      container.innerHTML = users.map(u => `
        <div class="user-item" onclick="startChatWith(${u.id})">${escapeHtml(u.name)}</div>
      `).join('');
    }

    document.getElementById('userSelectModal').classList.add('active');
  } catch (err) {
    console.error('Failed to load users:', err);
  }
}

function closeUserSelectModal() {
  document.getElementById('userSelectModal').classList.remove('active');
}

async function startChatWith(userId) {
  try {
    const res = await fetch('/api/chat/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ partnerId: userId })
    });

    const room = await res.json();
    closeUserSelectModal();
    loadChatRooms();
    openChatRoom(room.id, room.partner_name, room.partner_id);
  } catch (err) {
    alert('채팅방을 만들 수 없습니다.');
  }
}

// Open chat with user from post/comment author click
async function openChatWithUser(userId, userName) {
  if (userId === currentUser.id) {
    alert('자신과는 채팅할 수 없습니다.');
    return;
  }

  try {
    const res = await fetch('/api/chat/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ partnerId: userId })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error);
    }

    const room = await res.json();

    // Switch to chat view
    document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
    document.querySelector('.nav-item[data-view="chat"]').classList.add('active');
    showView('chatView');

    await loadChatRooms();
    openChatRoom(room.id, room.partner_name, room.partner_id, room.partner_is_anonymous === 1);
  } catch (err) {
    alert(err.message || '채팅방을 만들 수 없습니다.');
  }
}

// Contact
function openContactModal() {
  document.getElementById('contactModal').classList.add('active');
}

function closeContactModal() {
  document.getElementById('contactModal').classList.remove('active');
}

async function handleContactSubmit(e) {
  e.preventDefault();

  const data = {
    senderName: document.getElementById('contactName').value,
    senderEmail: document.getElementById('contactEmail').value,
    title: document.getElementById('contactTitle').value,
    content: document.getElementById('contactContent').value
  };

  try {
    const res = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error);
    }

    alert('문의가 전송되었습니다.');
    closeContactModal();
    document.getElementById('contactForm').reset();
  } catch (err) {
    alert(err.message);
  }
}

// Utilities
function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatDate(dateStr) {
  const date = new Date(dateStr);
  return date.toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatTime(dateStr) {
  const date = new Date(dateStr);
  return date.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit'
  });
}

// PWA Install
let deferredPrompt;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});

// Service Worker Registration
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => console.log('Service Worker registered'))
      .catch(err => console.log('Service Worker registration failed:', err));
  });
}
