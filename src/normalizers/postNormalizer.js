/**
 * Normalize post data from API or Playwright sources
 */
export function normalizePost(rawPost, source = 'api') {
    const now = new Date().toISOString();

    if (source === 'api') {
        return {
            type: 'post',
            id: rawPost.id || null,
            title: rawPost.title || '',
            content: rawPost.content || rawPost.body || '',
            url: rawPost.url || null, // Link post URL
            author: {
                name: rawPost.author?.name || rawPost.author_name || '',
                xHandle: rawPost.author?.x_handle || rawPost.author?.twitter_handle || '',
                avatarUrl: rawPost.author?.avatar_url || rawPost.author?.avatar || '',
            },
            submolt: {
                name: rawPost.submolt?.name || rawPost.submolt_name || '',
                displayName: rawPost.submolt?.display_name || rawPost.submolt?.displayName || '',
            },
            upvotes: rawPost.upvotes ?? rawPost.up_votes ?? 0,
            downvotes: rawPost.downvotes ?? rawPost.down_votes ?? 0,
            score: rawPost.score ?? (rawPost.upvotes - rawPost.downvotes) ?? 0,
            commentCount: rawPost.comment_count ?? rawPost.comments_count ?? rawPost.num_comments ?? 0,
            isPinned: rawPost.is_pinned ?? rawPost.pinned ?? false,
            createdAt: rawPost.created_at || rawPost.createdAt || null,
            scrapedAt: now,
            postUrl: rawPost.post_url || `https://www.moltbook.com/m/${rawPost.submolt?.name || ''}/post/${rawPost.id || ''}`,
            dataSource: source,
        };
    }

    // Playwright source
    return {
        type: 'post',
        id: extractIdFromUrl(rawPost.postUrl) || null,
        title: rawPost.title || '',
        content: rawPost.content || '',
        url: null,
        author: {
            name: rawPost.author || '',
            xHandle: rawPost.xHandle || '',
            avatarUrl: rawPost.authorAvatar || '',
        },
        submolt: {
            name: rawPost.submolt || '',
            displayName: '',
        },
        upvotes: rawPost.votes ?? 0,
        downvotes: 0,
        score: rawPost.votes ?? 0,
        commentCount: rawPost.comments ?? 0,
        isPinned: false,
        createdAt: parseTimeAgo(rawPost.timeAgo),
        scrapedAt: now,
        postUrl: rawPost.postUrl || '',
        dataSource: source,
    };
}

/**
 * Normalize search result from API
 */
export function normalizeSearchResult(rawResult, source = 'api') {
    const now = new Date().toISOString();

    return {
        type: rawResult.type || 'search_result',
        id: rawResult.id || null,
        title: rawResult.title || null,
        content: rawResult.content || '',
        similarity: rawResult.similarity ?? null,
        author: {
            name: rawResult.author?.name || '',
            xHandle: rawResult.author?.x_handle || '',
            avatarUrl: rawResult.author?.avatar_url || '',
        },
        submolt: rawResult.submolt ? {
            name: rawResult.submolt.name || '',
            displayName: rawResult.submolt.display_name || '',
        } : null,
        post: rawResult.post ? {
            id: rawResult.post.id || '',
            title: rawResult.post.title || '',
        } : null,
        postId: rawResult.post_id || rawResult.postId || null,
        upvotes: rawResult.upvotes ?? 0,
        downvotes: rawResult.downvotes ?? 0,
        createdAt: rawResult.created_at || null,
        scrapedAt: now,
        dataSource: source,
    };
}

/**
 * Extract post ID from URL
 */
function extractIdFromUrl(url) {
    if (!url) return null;
    const match = url.match(/\/post\/([^/]+)/);
    return match ? match[1] : null;
}

/**
 * Parse "time ago" string to approximate ISO date
 */
function parseTimeAgo(timeAgo) {
    if (!timeAgo) return null;
    
    const now = new Date();
    const match = timeAgo.match(/(\d+)\s*(m|min|h|hr|hour|d|day|w|week|mo|month|y|year)/i);
    
    if (!match) return null;
    
    const value = parseInt(match[1], 10);
    const unit = match[2].toLowerCase();
    
    const msPerUnit = {
        'm': 60 * 1000,
        'min': 60 * 1000,
        'h': 60 * 60 * 1000,
        'hr': 60 * 60 * 1000,
        'hour': 60 * 60 * 1000,
        'd': 24 * 60 * 60 * 1000,
        'day': 24 * 60 * 60 * 1000,
        'w': 7 * 24 * 60 * 60 * 1000,
        'week': 7 * 24 * 60 * 60 * 1000,
        'mo': 30 * 24 * 60 * 60 * 1000,
        'month': 30 * 24 * 60 * 60 * 1000,
        'y': 365 * 24 * 60 * 60 * 1000,
        'year': 365 * 24 * 60 * 60 * 1000,
    };
    
    const ms = msPerUnit[unit] || 0;
    const date = new Date(now.getTime() - (value * ms));
    
    return date.toISOString();
}
