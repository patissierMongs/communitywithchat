const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/database');
const { isAuthenticated } = require('../middleware/auth');
const { storeFileChunk, getFileChunks, deleteUpload, storeUploadMetadata } = require('../utils/redis');

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Multer configuration for direct uploads (fallback)
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${uuidv4()}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB limit
  },
  fileFilter: (req, file, cb) => {
    // Allow images and common file types
    const allowedTypes = /jpeg|jpg|png|gif|webp|pdf|doc|docx|txt|zip/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);

    if (extname || mimetype) {
      return cb(null, true);
    }
    cb(new Error('허용되지 않는 파일 형식입니다.'));
  }
});

// Initialize chunked upload (via Redis)
router.post('/init', isAuthenticated, async (req, res) => {
  try {
    const { filename, fileSize, totalChunks, mimetype } = req.body;

    if (!filename || !fileSize || !totalChunks) {
      return res.status(400).json({ error: '필수 정보가 누락되었습니다.' });
    }

    const uploadId = uuidv4();
    const metadata = {
      filename,
      fileSize,
      totalChunks,
      mimetype,
      uploadedChunks: 0,
      userId: req.user.id,
      createdAt: new Date().toISOString()
    };

    const stored = await storeUploadMetadata(uploadId, metadata);
    if (!stored) {
      return res.status(500).json({ error: 'Redis 연결 실패. 직접 업로드를 사용하세요.' });
    }

    res.json({ uploadId, message: '업로드 초기화 완료' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Upload chunk (via Redis)
router.post('/chunk', isAuthenticated, async (req, res) => {
  try {
    const { uploadId, chunkIndex, data } = req.body;

    if (!uploadId || chunkIndex === undefined || !data) {
      return res.status(400).json({ error: '필수 정보가 누락되었습니다.' });
    }

    const stored = await storeFileChunk(uploadId, chunkIndex, data);
    if (!stored) {
      return res.status(500).json({ error: '청크 저장 실패' });
    }

    res.json({ message: `청크 ${chunkIndex} 업로드 완료` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Complete chunked upload
router.post('/complete', isAuthenticated, async (req, res) => {
  try {
    const { uploadId } = req.body;

    if (!uploadId) {
      return res.status(400).json({ error: 'uploadId가 필요합니다.' });
    }

    const chunks = await getFileChunks(uploadId);
    if (!chunks || !chunks.metadata) {
      return res.status(404).json({ error: '업로드를 찾을 수 없습니다.' });
    }

    const metadata = JSON.parse(chunks.metadata);

    // Combine chunks and save to disk
    const filename = `${uuidv4()}${path.extname(metadata.filename)}`;
    const filepath = path.join(uploadsDir, filename);

    const chunkBuffers = [];
    for (let i = 0; i < metadata.totalChunks; i++) {
      const chunkData = chunks[`chunk:${i}`];
      if (!chunkData) {
        return res.status(400).json({ error: `청크 ${i}가 누락되었습니다.` });
      }
      // Decode base64
      chunkBuffers.push(Buffer.from(chunkData, 'base64'));
    }

    const fileBuffer = Buffer.concat(chunkBuffers);
    fs.writeFileSync(filepath, fileBuffer);

    // Save to database
    const stmt = db.prepare(`
      INSERT INTO attachments (filename, original_name, mimetype, size)
      VALUES (?, ?, ?, ?)
    `);
    const result = stmt.run(filename, metadata.filename, metadata.mimetype, fileBuffer.length);

    // Cleanup Redis
    await deleteUpload(uploadId);

    res.json({
      id: result.lastInsertRowid,
      filename,
      originalName: metadata.filename,
      size: fileBuffer.length,
      url: `/uploads/${filename}`
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Direct file upload (fallback when Redis unavailable)
router.post('/direct', isAuthenticated, upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: '파일이 없습니다.' });
    }

    const stmt = db.prepare(`
      INSERT INTO attachments (filename, original_name, mimetype, size)
      VALUES (?, ?, ?, ?)
    `);
    const result = stmt.run(
      req.file.filename,
      req.file.originalname,
      req.file.mimetype,
      req.file.size
    );

    res.json({
      id: result.lastInsertRowid,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      url: `/uploads/${req.file.filename}`
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Multiple files upload
router.post('/multiple', isAuthenticated, upload.array('files', 10), (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: '파일이 없습니다.' });
    }

    const results = [];
    const stmt = db.prepare(`
      INSERT INTO attachments (filename, original_name, mimetype, size)
      VALUES (?, ?, ?, ?)
    `);

    for (const file of req.files) {
      const result = stmt.run(file.filename, file.originalname, file.mimetype, file.size);
      results.push({
        id: result.lastInsertRowid,
        filename: file.filename,
        originalName: file.originalname,
        size: file.size,
        url: `/uploads/${file.filename}`
      });
    }

    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
