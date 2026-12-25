import { checkRateLimit } from '../config/redis.js';

export function chatRateLimit(req, res, next) {
  const userKey = req.user?.id || req.ip;
  checkRateLimit(`chat:${userKey}`, 5, 10000, { record: false })
    .then(({ allowed, retryAfterMs }) => {
      if (!allowed) {
        res.set('Retry-After', String(Math.ceil(retryAfterMs / 1000)));
        return res.status(429).json({
          error: 'Rate limit exceeded: max 5 messages per 10 seconds',
          retryAfterMs,
        });
      }
      req.rateLimitKey = `chat:${userKey}`;
      return next();
    })
    .catch(next);
}
