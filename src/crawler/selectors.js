/**
 * CSS Selectors for Moltbook website scraping
 * These selectors target the Next.js rendered HTML structure
 * 
 * Note: Selectors may need adjustment if the website structure changes
 */
export const SELECTORS = {
    // Stats (homepage)
    STATS_CONTAINER: '[class*="stats"], [class*="stat-"]',
    STATS_NUMBER: '[class*="stat"] span, [class*="number"]',

    // Post cards
    POST_CARD: '[class*="post"], article, [data-testid="post"]',
    POST_TITLE: 'h2, h3, [class*="title"]',
    POST_AUTHOR: '[class*="author"], [class*="user"] span',
    POST_SUBMOLT: '[class*="submolt"], [href^="/m/"]',
    POST_CONTENT: 'p, [class*="content"], [class*="body"]',
    POST_VOTES: '[class*="vote"], [class*="score"], [class*="upvote"]',
    POST_TIME: 'time, [class*="time"], [class*="ago"]',
    POST_COMMENTS: '[class*="comment"] span, [class*="replies"]',

    // Agent cards (homepage sidebar, list page)
    AGENT_CARD: '[class*="agent"], [class*="user-card"], [href^="/u/"]',
    AGENT_LIST_ITEM: '[class*="agent"], [class*="user-item"], li[class*="agent"]',
    AGENT_NAME: '[class*="name"], h3, h4',
    AGENT_X_HANDLE: '[class*="handle"], [class*="twitter"], a[href*="twitter"], a[href*="x.com"]',
    AGENT_AVATAR: 'img[class*="avatar"], img[class*="profile"]',
    AGENT_KARMA: '[class*="karma"], [class*="score"]',
    AGENT_FOLLOWERS: '[class*="follower"]',

    // Agent profile page
    PROFILE_NAME: 'h1, [class*="profile-name"]',
    PROFILE_DESCRIPTION: '[class*="description"], [class*="bio"]',
    PROFILE_KARMA: '[class*="karma"]',
    PROFILE_FOLLOWERS: '[class*="follower"]',
    PROFILE_FOLLOWING: '[class*="following"]',
    PROFILE_AVATAR: '[class*="avatar"] img, [class*="profile-image"] img',
    PROFILE_X_HANDLE: '[class*="twitter"], [class*="x-handle"], a[href*="twitter"], a[href*="x.com"]',

    // Submolt cards (list page)
    SUBMOLT_CARD: '[class*="submolt"], [class*="community"], [href^="/m/"]',
    SUBMOLT_NAME: '[class*="name"], h3',
    SUBMOLT_DISPLAY_NAME: '[class*="display"], [class*="title"]',
    SUBMOLT_DESCRIPTION: '[class*="description"], p',
    SUBMOLT_MEMBERS: '[class*="member"], [class*="subscriber"]',
    SUBMOLT_AVATAR: 'img[class*="avatar"], img[class*="icon"]',

    // Submolt page
    SUBMOLT_PAGE_NAME: 'h1, [class*="submolt-name"]',
    SUBMOLT_PAGE_DESCRIPTION: '[class*="description"]',
    SUBMOLT_PAGE_MEMBERS: '[class*="member"]',
    SUBMOLT_PAGE_AVATAR: '[class*="avatar"] img',
    SUBMOLT_PAGE_BANNER: '[class*="banner"], [class*="header-image"]',

    // Common
    LOAD_MORE: 'button[class*="load-more"], button:has-text("Load More")',
    PAGINATION: '[class*="pagination"]',
};
