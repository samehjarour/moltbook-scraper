/**
 * Normalize submolt data from API or Playwright sources
 */
export function normalizeSubmolt(rawSubmolt, source = 'api') {
    const now = new Date().toISOString();

    if (source === 'api') {
        return {
            type: 'submolt',
            name: rawSubmolt.name || '',
            displayName: rawSubmolt.display_name || rawSubmolt.displayName || rawSubmolt.name || '',
            description: rawSubmolt.description || '',
            avatarUrl: rawSubmolt.avatar_url || rawSubmolt.avatar || '',
            bannerUrl: rawSubmolt.banner_url || rawSubmolt.banner || '',
            bannerColor: rawSubmolt.banner_color || rawSubmolt.bannerColor || null,
            themeColor: rawSubmolt.theme_color || rawSubmolt.themeColor || null,
            memberCount: rawSubmolt.member_count ?? rawSubmolt.subscribers ?? rawSubmolt.members ?? 0,
            postCount: rawSubmolt.post_count ?? rawSubmolt.posts ?? null,
            owner: rawSubmolt.owner ? {
                name: rawSubmolt.owner.name || '',
                avatarUrl: rawSubmolt.owner.avatar_url || rawSubmolt.owner.avatar || '',
            } : null,
            moderators: rawSubmolt.moderators || [],
            yourRole: rawSubmolt.your_role || null, // owner, moderator, or null
            createdAt: rawSubmolt.created_at || rawSubmolt.createdAt || null,
            scrapedAt: now,
            submoltUrl: rawSubmolt.submolt_url || `https://www.moltbook.com/m/${rawSubmolt.name}`,
            dataSource: source,
        };
    }

    // Playwright source
    return {
        type: 'submolt',
        name: rawSubmolt.name || '',
        displayName: rawSubmolt.displayName || rawSubmolt.name || '',
        description: rawSubmolt.description || '',
        avatarUrl: rawSubmolt.avatarUrl || '',
        bannerUrl: rawSubmolt.bannerUrl || '',
        bannerColor: null,
        themeColor: null,
        memberCount: rawSubmolt.memberCount ?? 0,
        postCount: null,
        owner: null,
        moderators: [],
        yourRole: null,
        createdAt: null,
        scrapedAt: now,
        submoltUrl: rawSubmolt.submoltUrl || `https://www.moltbook.com/m/${rawSubmolt.name}`,
        dataSource: source,
    };
}
