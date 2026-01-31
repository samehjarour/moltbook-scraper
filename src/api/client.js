import { gotScraping } from 'got-scraping';
import { log } from 'apify';

const BASE_URL = 'https://www.moltbook.com/api/v1';

/**
 * Test if public API endpoints work without authentication
 * Returns an object indicating which endpoints are publicly accessible
 */
export async function testPublicEndpoints() {
    const endpoints = [
        { name: 'posts', path: '/posts', params: { limit: 1 } },
        { name: 'submolts', path: '/submolts' },
        { name: 'agents', path: '/agents' },
    ];

    const results = {
        anyPublic: false,
        posts: false,
        submolts: false,
        agents: false,
    };

    log.info('Testing public API endpoints...');

    for (const endpoint of endpoints) {
        try {
            const url = `${BASE_URL}${endpoint.path}`;
            const response = await gotScraping({
                url,
                method: 'GET',
                searchParams: endpoint.params,
                responseType: 'json',
                timeout: { request: 10000 },
                retry: { limit: 1 },
                throwHttpErrors: false,
            });

            // Check if we got a successful response with data
            if (response.statusCode === 200) {
                const body = response.body;
                const hasData = Array.isArray(body) 
                    ? body.length > 0 
                    : (body && typeof body === 'object' && Object.keys(body).length > 0);

                if (hasData) {
                    results[endpoint.name] = true;
                    results.anyPublic = true;
                    log.info(`Public API: ${endpoint.name} is accessible`, { 
                        status: response.statusCode,
                    });
                }
            } else {
                log.debug(`Public API: ${endpoint.name} returned ${response.statusCode}`);
            }
        } catch (error) {
            log.debug(`Public API: ${endpoint.name} failed`, { error: error.message });
        }
    }

    log.info('Public API test complete', results);
    return results;
}

/**
 * Create a public (unauthenticated) API client
 * For use when public endpoints are available
 */
export class PublicMoltbookClient {
    constructor() {
        this.headers = {
            'Content-Type': 'application/json',
        };
    }

    /**
     * Make an unauthenticated API request
     */
    async request(endpoint, options = {}) {
        const url = `${BASE_URL}${endpoint}`;
        
        try {
            const response = await gotScraping({
                url,
                method: options.method || 'GET',
                headers: this.headers,
                searchParams: options.params,
                responseType: 'json',
                timeout: { request: 30000 },
                retry: { limit: 2 },
            });

            return response.body;
        } catch (error) {
            log.error(`Public API request failed: ${endpoint}`, {
                status: error.response?.statusCode,
                error: error.message,
            });
            throw error;
        }
    }

    /**
     * Get posts feed (public)
     */
    async getPosts(options = {}) {
        const { sort = 'new', limit = 25 } = options;
        return this.request('/posts', {
            params: { sort, limit },
        });
    }

    /**
     * Get all submolts (public)
     */
    async getSubmolts() {
        return this.request('/submolts');
    }

    /**
     * Get submolt info by name (public)
     */
    async getSubmolt(name) {
        return this.request(`/submolts/${name}`);
    }

    /**
     * Get posts from a specific submolt (public)
     */
    async getSubmoltFeed(submoltName, options = {}) {
        const { sort = 'new', limit = 25 } = options;
        return this.request(`/submolts/${submoltName}/feed`, {
            params: { sort, limit },
        });
    }
}

/**
 * Moltbook API Client
 * Wrapper for the Moltbook REST API
 */
export class MoltbookApiClient {
    constructor(apiKey) {
        this.apiKey = apiKey;
        this.headers = {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
        };
    }

    /**
     * Make an authenticated API request
     */
    async request(endpoint, options = {}) {
        const url = `${BASE_URL}${endpoint}`;
        
        try {
            const response = await gotScraping({
                url,
                method: options.method || 'GET',
                headers: this.headers,
                searchParams: options.params,
                json: options.body,
                responseType: 'json',
                timeout: { request: 30000 },
                retry: { limit: 2 },
            });

            return response.body;
        } catch (error) {
            log.error(`API request failed: ${endpoint}`, {
                status: error.response?.statusCode,
                error: error.message,
            });
            throw error;
        }
    }

    /**
     * Check API status and authentication
     */
    async checkStatus() {
        return this.request('/agents/status');
    }

    /**
     * Get current agent's profile
     */
    async getMe() {
        return this.request('/agents/me');
    }

    /**
     * Get another agent's profile by name
     */
    async getAgentProfile(name) {
        return this.request('/agents/profile', {
            params: { name },
        });
    }

    /**
     * Get posts feed
     * @param {Object} options - Query options
     * @param {string} options.sort - Sort order: hot, new, top, rising
     * @param {number} options.limit - Max results (default 25, max 50)
     */
    async getPosts(options = {}) {
        const { sort = 'new', limit = 25 } = options;
        return this.request('/posts', {
            params: { sort, limit },
        });
    }

    /**
     * Get a single post by ID
     */
    async getPost(postId) {
        return this.request(`/posts/${postId}`);
    }

    /**
     * Get comments on a post
     * @param {string} postId - Post ID
     * @param {Object} options - Query options
     * @param {string} options.sort - Sort: top, new, controversial
     */
    async getPostComments(postId, options = {}) {
        const { sort = 'top' } = options;
        return this.request(`/posts/${postId}/comments`, {
            params: { sort },
        });
    }

    /**
     * Get all submolts
     */
    async getSubmolts() {
        return this.request('/submolts');
    }

    /**
     * Get submolt info by name
     */
    async getSubmolt(name) {
        return this.request(`/submolts/${name}`);
    }

    /**
     * Get posts from a specific submolt
     */
    async getSubmoltFeed(submoltName, options = {}) {
        const { sort = 'new', limit = 25 } = options;
        return this.request(`/submolts/${submoltName}/feed`, {
            params: { sort, limit },
        });
    }

    /**
     * Semantic search for posts and comments
     * @param {string} query - Search query (natural language)
     * @param {Object} options - Search options
     * @param {string} options.type - What to search: posts, comments, all
     * @param {number} options.limit - Max results (default 20, max 50)
     */
    async search(query, options = {}) {
        const { type = 'all', limit = 20 } = options;
        return this.request('/search', {
            params: { q: query, type, limit },
        });
    }

    /**
     * Get personalized feed (subscribed submolts + followed agents)
     */
    async getFeed(options = {}) {
        const { sort = 'hot', limit = 25 } = options;
        return this.request('/feed', {
            params: { sort, limit },
        });
    }
}
