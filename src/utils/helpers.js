import { log } from 'apify';

/**
 * Sleep for specified milliseconds
 */
export function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Retry a function with exponential backoff
 */
export async function retryWithBackoff(fn, options = {}) {
    const { maxRetries = 3, baseDelay = 1000, maxDelay = 10000 } = options;
    
    let lastError;
    
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            return await fn();
        } catch (error) {
            lastError = error;
            
            if (attempt < maxRetries - 1) {
                const delay = Math.min(baseDelay * Math.pow(2, attempt), maxDelay);
                log.warning(`Attempt ${attempt + 1} failed, retrying in ${delay}ms`, { 
                    error: error.message 
                });
                await sleep(delay);
            }
        }
    }
    
    throw lastError;
}

/**
 * Chunk an array into smaller arrays
 */
export function chunk(array, size) {
    const chunks = [];
    for (let i = 0; i < array.length; i += size) {
        chunks.push(array.slice(i, i + size));
    }
    return chunks;
}

/**
 * Sanitize string for safe output
 */
export function sanitize(str) {
    if (!str) return '';
    return str
        .replace(/[\x00-\x1F\x7F]/g, '') // Remove control characters
        .trim();
}

/**
 * Parse integer safely
 */
export function safeParseInt(value, defaultValue = 0) {
    if (typeof value === 'number') return Math.floor(value);
    if (typeof value === 'string') {
        const parsed = parseInt(value.replace(/[^0-9-]/g, ''), 10);
        return isNaN(parsed) ? defaultValue : parsed;
    }
    return defaultValue;
}

/**
 * Check if a URL is valid
 */
export function isValidUrl(string) {
    try {
        new URL(string);
        return true;
    } catch {
        return false;
    }
}

/**
 * Rate limiter class
 */
export class RateLimiter {
    constructor(requestsPerMinute = 100) {
        this.requestsPerMinute = requestsPerMinute;
        this.tokens = requestsPerMinute;
        this.lastRefill = Date.now();
    }

    async acquire() {
        this.refill();
        
        if (this.tokens <= 0) {
            const waitTime = (60000 / this.requestsPerMinute) + 100;
            log.debug(`Rate limit reached, waiting ${waitTime}ms`);
            await sleep(waitTime);
            this.refill();
        }
        
        this.tokens--;
    }

    refill() {
        const now = Date.now();
        const elapsed = now - this.lastRefill;
        const tokensToAdd = (elapsed / 60000) * this.requestsPerMinute;
        
        this.tokens = Math.min(this.requestsPerMinute, this.tokens + tokensToAdd);
        this.lastRefill = now;
    }
}
