const { createClient } = require('redis');

let redisClient = null;
let isConnected = false;

async function getRedisClient() {
  if (redisClient && isConnected) {
    return redisClient;
  }

  try {
    redisClient = createClient({
      url: process.env.REDIS_URL || 'redis://localhost:6379'
    });

    redisClient.on('error', (err) => {
      console.error('Redis Client Error:', err);
      isConnected = false;
    });

    redisClient.on('connect', () => {
      console.log('Redis connected');
      isConnected = true;
    });

    await redisClient.connect();
    return redisClient;
  } catch (err) {
    console.error('Redis connection failed:', err);
    return null;
  }
}

// Store file chunk in Redis
async function storeFileChunk(uploadId, chunkIndex, data) {
  const client = await getRedisClient();
  if (!client) return false;

  try {
    await client.hSet(`upload:${uploadId}`, `chunk:${chunkIndex}`, data);
    await client.expire(`upload:${uploadId}`, 3600); // 1 hour expiry
    return true;
  } catch (err) {
    console.error('Failed to store chunk:', err);
    return false;
  }
}

// Get all chunks for an upload
async function getFileChunks(uploadId) {
  const client = await getRedisClient();
  if (!client) return null;

  try {
    const chunks = await client.hGetAll(`upload:${uploadId}`);
    return chunks;
  } catch (err) {
    console.error('Failed to get chunks:', err);
    return null;
  }
}

// Delete upload from Redis
async function deleteUpload(uploadId) {
  const client = await getRedisClient();
  if (!client) return false;

  try {
    await client.del(`upload:${uploadId}`);
    return true;
  } catch (err) {
    console.error('Failed to delete upload:', err);
    return false;
  }
}

// Store upload metadata
async function storeUploadMetadata(uploadId, metadata) {
  const client = await getRedisClient();
  if (!client) return false;

  try {
    await client.hSet(`upload:${uploadId}`, 'metadata', JSON.stringify(metadata));
    await client.expire(`upload:${uploadId}`, 3600);
    return true;
  } catch (err) {
    console.error('Failed to store metadata:', err);
    return false;
  }
}

module.exports = {
  getRedisClient,
  storeFileChunk,
  getFileChunks,
  deleteUpload,
  storeUploadMetadata
};
