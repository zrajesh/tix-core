
const crypto = require('crypto');
const { redis } = require('../config/redis');
const { config } = require('../config');
const {
     TooManyRequestsError,
     ServiceUnavailableError,
} = require('../utils/error');
const logger = require('../config/logger');

const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local maxRequests = tonumber(ARGV[3])
local member = ARGV[4]
local windowStart = now - windowMs

redis.call('ZREMRANGEBYSCORE', key, '-inf', windowStart)

local requestCount = redis.call('ZCARD', key)

if requestCount >= maxRequests then
    local oldestRequest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
    local resetTime = tonumber(oldestRequest[2]) + windowMs
    local retryAfter = math.max(1, math.ceil((resetTime - now) / 1000))

    return { 0, requestCount, resetTime, retryAfter }
end

redis.call('ZADD', key, now, member)

requestCount = requestCount + 1

local oldestRequest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
local resetTime = tonumber(oldestRequest[2]) + windowMs

redis.call('PEXPIRE', key, windowMs)

return { 1, requestCount, resetTime, 0 }
`;

async function rateLimiter(key, maxRequests, windowMs) {
     const now = Date.now();

     try {
          const member = crypto.randomUUID();

          const result = await redis.eval(
               SLIDING_WINDOW_SCRIPT,
               1,
               key,
               now,
               windowMs,
               maxRequests,
               member
          );

          const [allowed, requestCount, resetTime, retryAfter] = result;

          return {
               allowed: Number(allowed) === 1,
               remaining: Math.max(
                    0,
                    maxRequests - Number(requestCount)
               ),
               resetTime: Number(resetTime),
               retryAfter: Number(retryAfter),
          };
     } catch (err) {
          logger.error('Rate limiter Redis operation failed:', err);
          throw err;
     }
}

function setRateLimitHeaders(res, maxRequests, result) {
     const resetSeconds = Math.max(
          0,
          Math.ceil((result.resetTime - Date.now()) / 1000)
     );

     // Standard RateLimit headers
     res.setHeader('RateLimit-Limit', maxRequests);
     res.setHeader('RateLimit-Remaining', result.remaining);
     res.setHeader('RateLimit-Reset', resetSeconds);

     // Backward-compatible headers
     res.setHeader('X-RateLimit-Limit', maxRequests);
     res.setHeader('X-RateLimit-Remaining', result.remaining);
     res.setHeader(
          'X-RateLimit-Reset',
          Math.ceil(result.resetTime / 1000)
     );

     if (!result.allowed && result.retryAfter) {
          res.setHeader('Retry-After', result.retryAfter);
     }
}

async function applyRateLimit(req, res, {
     key,
     maxRequests,
     windowMs,
     message,
     failOpen = false,
}) {
     let result;

     try {
          result = await rateLimiter(key, maxRequests, windowMs);
     } catch (err) {
          if (failOpen) {
               logger.warn(
                    `Rate limiter failing open for key: ${key}`
               );
               return;
          }

          throw new ServiceUnavailableError(
               'Rate limiting service is temporarily unavailable. Please try again later.',
               'RATE_LIMITER_UNAVAILABLE'
          );
     }

     setRateLimitHeaders(res, maxRequests, result);

     if (!result.allowed) {
          throw new TooManyRequestsError(
               `${message} Please try again in ${result.retryAfter} seconds`,
               result.retryAfter
          );
     }
}

function ipRateLimit(options = {}) {
     const maxRequests = options.max ?? config.RATE_LIMIT_MAX_REQUESTS;
     const windowMs = options.windowMs ?? config.RATE_LIMIT_WINDOW_MS;

     return async (req, res, next) => {
          try {
               const ip = req.ip ||
                    req.connection?.remoteAddress ||
                    'unknown';

               await applyRateLimit(req, res, {
                    key: `ratelimit:ip:${ip}`,
                    maxRequests,
                    windowMs,
                    message: 'Too many requests.',
                    failOpen: options.failOpen ?? false,
               });

               return next();
          } catch (err) {
               if (err instanceof TooManyRequestsError) {
                    logger.warn(
                         `Rate limit exceeded for IP: ${req.ip}`
                    );
               }

               return next(err);
          }
     };
}

function userRateLimit(options = {}) {
     const maxRequests = options.max ??
          config.RATE_LIMIT_MAX_REQUESTS * 10;

     const windowMs = options.windowMs ??
          config.RATE_LIMIT_WINDOW_MS;

     return async (req, res, next) => {
          try {
               if (!req.user || !req.user.id) {
                    return next();
               }

               const userId = req.user.id;

               await applyRateLimit(req, res, {
                    key: `ratelimit:user:${userId}`,
                    maxRequests,
                    windowMs,
                    message: 'Too many requests.',
                    failOpen: options.failOpen ?? false,
               });

               return next();
          } catch (err) {
               if (err instanceof TooManyRequestsError) {
                    logger.warn(
                         `Rate limit exceeded for user: ${req.user?.id}`
                    );
               }

               return next(err);
          }
     };
}

function endpointRateLimit(maxRequests, windowMs, options = {}) {
     return async (req, res, next) => {
          try {
               const ip = req.ip ||
                    req.connection?.remoteAddress ||
                    'unknown';

               const routePath = req.route?.path || req.path;
               const endpoint = `${req.method}:${req.baseUrl}${routePath}`;

               await applyRateLimit(req, res, {
                    key: `ratelimit:endpoint:${endpoint}:${ip}`,
                    maxRequests,
                    windowMs,
                    message: 'Too many requests to this endpoint.',
                    failOpen: options.failOpen ?? false,
               });

               return next();
          } catch (err) {
               if (err instanceof TooManyRequestsError) {
                    logger.warn(
                         `Endpoint rate limit exceeded for ${req.method}:${req.path}`
                    );
               }

               return next(err);
          }
     };
}

function combinedRateLimit(ipOptions = {}, userOptions = {}) {
     return async (req, res, next) => {
          try {
               const ip = req.ip ||
                    req.connection?.remoteAddress ||
                    'unknown';

               const ipMax = ipOptions.max ??
                    config.RATE_LIMIT_MAX_REQUESTS;

               const ipWindow = ipOptions.windowMs ??
                    config.RATE_LIMIT_WINDOW_MS;

               await applyRateLimit(req, res, {
                    key: `ratelimit:ip:${ip}`,
                    maxRequests: ipMax,
                    windowMs: ipWindow,
                    message: 'Too many requests.',
                    failOpen: ipOptions.failOpen ?? false,
               });

               if (req.user?.id) {
                    const userMax = userOptions.max ??
                         config.RATE_LIMIT_MAX_REQUESTS * 10;

                    const userWindow = userOptions.windowMs ??
                         config.RATE_LIMIT_WINDOW_MS;

                    await applyRateLimit(req, res, {
                         key: `ratelimit:user:${req.user.id}`,
                         maxRequests: userMax,
                         windowMs: userWindow,
                         message: 'Too many requests.',
                         failOpen: userOptions.failOpen ?? false,
                    });
               }

               return next();
          } catch (err) {
               return next(err);
          }
     };
}

module.exports = {
     ipRateLimit,
     userRateLimit,
     endpointRateLimit,
     combinedRateLimit,
};
