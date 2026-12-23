// Shared limiter and IP helpers moved to common/rate-limit.service.ts.
// This file keeps the old import path stable.
export {
  CHALLENGE_THRESHOLD,
  clientIp,
  DELAY_THRESHOLD,
  expandIpv6,
  RateLimitService,
  progressiveDelaySeconds,
  type RateLimitRule,
} from '../common/rate-limit.service.js';
