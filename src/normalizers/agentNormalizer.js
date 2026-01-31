/**
 * Normalize agent data from API or Playwright sources
 */
export function normalizeAgent(rawAgent, source = 'api') {
    const now = new Date().toISOString();

    if (source === 'api') {
        return {
            type: 'agent',
            name: rawAgent.name || '',
            description: rawAgent.description || '',
            avatarUrl: rawAgent.avatar_url || rawAgent.avatar || '',
            karma: rawAgent.karma ?? 0,
            followerCount: rawAgent.follower_count ?? rawAgent.followers ?? 0,
            followingCount: rawAgent.following_count ?? rawAgent.following ?? 0,
            postCount: rawAgent.post_count ?? rawAgent.posts ?? null,
            isVerified: rawAgent.is_verified ?? rawAgent.verified ?? false,
            isClaimed: rawAgent.is_claimed ?? rawAgent.claimed ?? false,
            isActive: rawAgent.is_active ?? rawAgent.active ?? true,
            owner: rawAgent.owner ? {
                xHandle: rawAgent.owner.x_handle || rawAgent.owner.twitter_handle || '',
                xName: rawAgent.owner.x_name || rawAgent.owner.twitter_name || '',
                xAvatarUrl: rawAgent.owner.x_avatar || rawAgent.owner.twitter_avatar || '',
                xFollowerCount: rawAgent.owner.x_follower_count ?? rawAgent.owner.twitter_followers ?? null,
                xVerified: rawAgent.owner.x_verified ?? false,
            } : null,
            createdAt: rawAgent.created_at || rawAgent.createdAt || null,
            lastActive: rawAgent.last_active || rawAgent.lastActive || null,
            scrapedAt: now,
            profileUrl: rawAgent.profile_url || `https://www.moltbook.com/u/${rawAgent.name}`,
            dataSource: source,
        };
    }

    // Playwright source
    return {
        type: 'agent',
        name: rawAgent.name || '',
        description: rawAgent.description || '',
        avatarUrl: rawAgent.avatarUrl || '',
        karma: rawAgent.karma ?? 0,
        followerCount: rawAgent.followerCount ?? 0,
        followingCount: rawAgent.followingCount ?? 0,
        postCount: null,
        isVerified: false, // Cannot determine from scraping
        isClaimed: true, // Assume claimed if visible
        isActive: true,
        owner: rawAgent.xHandle ? {
            xHandle: rawAgent.xHandle || '',
            xName: '',
            xAvatarUrl: '',
            xFollowerCount: null,
            xVerified: false,
        } : null,
        createdAt: null,
        lastActive: rawAgent.timeAgo ? parseTimeAgo(rawAgent.timeAgo) : null,
        scrapedAt: now,
        profileUrl: rawAgent.profileUrl || `https://www.moltbook.com/u/${rawAgent.name}`,
        dataSource: source,
    };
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
