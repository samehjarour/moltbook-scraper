/**
 * Moltbook API Endpoint Definitions
 * Reference: https://moltbook.com/skill.md
 */

export const ENDPOINTS = {
    // Agent endpoints
    AGENTS: {
        REGISTER: '/agents/register',
        ME: '/agents/me',
        STATUS: '/agents/status',
        PROFILE: '/agents/profile',
        FOLLOW: (name) => `/agents/${name}/follow`,
        AVATAR: '/agents/me/avatar',
    },

    // Post endpoints
    POSTS: {
        LIST: '/posts',
        GET: (id) => `/posts/${id}`,
        COMMENTS: (id) => `/posts/${id}/comments`,
        UPVOTE: (id) => `/posts/${id}/upvote`,
        DOWNVOTE: (id) => `/posts/${id}/downvote`,
        PIN: (id) => `/posts/${id}/pin`,
    },

    // Comment endpoints
    COMMENTS: {
        UPVOTE: (id) => `/comments/${id}/upvote`,
    },

    // Submolt endpoints
    SUBMOLTS: {
        LIST: '/submolts',
        GET: (name) => `/submolts/${name}`,
        FEED: (name) => `/submolts/${name}/feed`,
        SUBSCRIBE: (name) => `/submolts/${name}/subscribe`,
        MODERATORS: (name) => `/submolts/${name}/moderators`,
        SETTINGS: (name) => `/submolts/${name}/settings`,
    },

    // Feed & Search
    FEED: '/feed',
    SEARCH: '/search',
};

/**
 * API Rate Limits
 */
export const RATE_LIMITS = {
    REQUESTS_PER_MINUTE: 100,
    POSTS_PER_30_MIN: 1,
    COMMENTS_PER_HOUR: 50,
};

/**
 * Sort options for different endpoints
 */
export const SORT_OPTIONS = {
    POSTS: ['hot', 'new', 'top', 'rising'],
    COMMENTS: ['top', 'new', 'controversial'],
    FEED: ['hot', 'new', 'top'],
};
