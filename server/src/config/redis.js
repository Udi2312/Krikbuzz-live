import Redis from 'ioredis';
import { env } from './env.js';

let pubClient = null;
let subClient = null;
let redisReady = false;

// In-memory fallback for sliding-window rate limiting when REDIS_URL is unset
const memoryRateWindows = new Map();

export function initRedis() {
  if (!env.redisUrl) {
    return { enabled: false };
  }
  if (pubClient && subClient) {
    return { enabled: true };
  }

  pubClient = new Redis(env.redisUrl, {
    maxRetriesPerRequest: 2,
    lazyConnect: false,
  });
  subClient = new Redis(env.redisUrl, {
    maxRetriesPerRequest: 2,
    lazyConnect: false,
  });

  pubClient.on('ready', () => {
    redisReady = true;
  });
  pubClient.on('error', (err) => {
    console.warn('Redis pub error:', err.message);
  });
  subClient.on('error', (err) => {
    console.warn('Redis sub error:', err.message);
  });

  return { enabled: true };
}

export function isRedisEnabled() {
  return Boolean(env.redisUrl && pubClient && redisReady);
}

export async function publishMatchEvent(matchId, event) {
  if (!env.redisUrl || !pubClient) return false;
  try {
    await pubClient.publish(`krikbuzz:match:${matchId}`, JSON.stringify(event));
    return true;
  } catch (err) {
    console.warn('Redis publish failed, falling back to local broadcast:', err.message);
    return false;
  }
}

export async function subscribeMatchEvents(onEvent) {
  if (!env.redisUrl || !subClient) return false;

  try {
    await subClient.psubscribe('krikbuzz:match:*');
    subClient.on('pmessage', (_pattern, channel, message) => {
      try {
        const matchId = channel.replace('krikbuzz:match:', '');
        const event = JSON.parse(message);
        onEvent(matchId, event);
      } catch (err) {
        console.error('Failed to parse Redis pub/sub message:', err);
      }
    });
    return true;
  } catch (err) {
    console.warn('Redis subscribe failed, continuing with local WS fan-out:', err.message);
    return false;
  }
}

/**
 * Sliding-window rate limit check.
 * Allows maxRequests within windowMs. Returns { allowed, remaining, retryAfterMs }.
 */
export async function checkRateLimit(key, maxRequests = 5, windowMs = 10000, { record = true } = {}) {
  const now = Date.now();
  const windowStart = now - windowMs;

  if (env.redisUrl && pubClient && redisReady) {
    try {
      const redisKey = `ratelimit:${key}`;
      const member = `${now}:${Math.random().toString(36).slice(2, 8)}`;
      const tx = pubClient.multi();
      tx.zremrangebyscore(redisKey, 0, windowStart);
      tx.zcard(redisKey);
      const results = await tx.exec();
      const count = results?.[1]?.[1] ?? 0;

      if (count >= maxRequests) {
        const oldest = await pubClient.zrange(redisKey, 0, 0, 'WITHSCORES');
        const oldestTs = oldest.length >= 2 ? Number(oldest[1]) : now;
        const retryAfterMs = Math.max(250, oldestTs + windowMs - now);
        return { allowed: false, remaining: 0, retryAfterMs };
      }

      if (record) {
        await pubClient.zadd(redisKey, now, member);
        await pubClient.pexpire(redisKey, windowMs);
      }
      return { allowed: true, remaining: Math.max(0, maxRequests - count - (record ? 1 : 0)), retryAfterMs: 0 };
    } catch {
      // Fall back to in-memory limiter if Redis hiccups
    }
  }

  const timestamps = memoryRateWindows.get(key) || [];
  const active = timestamps.filter((ts) => ts > windowStart);

  if (active.length >= maxRequests) {
    memoryRateWindows.set(key, active);
    const retryAfterMs = Math.max(250, active[0] + windowMs - now);
    return { allowed: false, remaining: 0, retryAfterMs };
  }

  if (record) {
    active.push(now);
  }
  memoryRateWindows.set(key, active);
  return { allowed: true, remaining: Math.max(0, maxRequests - active.length), retryAfterMs: 0 };
}

export async function recordRateLimit(key, windowMs = 10000) {
  const now = Date.now();
  const windowStart = now - windowMs;

  if (env.redisUrl && pubClient && redisReady) {
    try {
      const redisKey = `ratelimit:${key}`;
      const member = `${now}:${Math.random().toString(36).slice(2, 8)}`;
      await pubClient.zadd(redisKey, now, member);
      await pubClient.pexpire(redisKey, windowMs);
      return;
    } catch {
      // Fall back to in-memory
    }
  }

  const timestamps = memoryRateWindows.get(key) || [];
  const active = timestamps.filter((ts) => ts > windowStart);
  active.push(now);
  memoryRateWindows.set(key, active);
}

export function resetMemoryRateLimits() {
  memoryRateWindows.clear();
}

export async function closeRedis() {
  if (pubClient) {
    await pubClient.quit().catch(() => {});
    pubClient = null;
  }
  if (subClient) {
    await subClient.quit().catch(() => {});
    subClient = null;
  }
  redisReady = false;
}
