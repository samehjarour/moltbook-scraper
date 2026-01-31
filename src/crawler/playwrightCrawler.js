import { PlaywrightCrawler, log } from 'crawlee';
import { Actor } from 'apify';
import { SELECTORS } from './selectors.js';
import { normalizePost } from '../normalizers/postNormalizer.js';
import { normalizeAgent } from '../normalizers/agentNormalizer.js';
import { normalizeSubmolt } from '../normalizers/submoltNormalizer.js';

const BASE_URL = 'https://www.moltbook.com';

/**
 * Run the Playwright-based scraper (fallback mode)
 */
export async function runPlaywrightScraper(options) {
    const {
        scrapeMode,
        maxItems,
        postSortBy,
        agentSortBy,
        submoltFilter,
        proxyConfiguration,
        dataset,
    } = options;

    // Build start URLs based on scrape mode
    const startUrls = buildStartUrls(scrapeMode, postSortBy, agentSortBy, submoltFilter);

    const proxyConfig = proxyConfiguration 
        ? await Actor.createProxyConfiguration(proxyConfiguration)
        : undefined;

    const crawler = new PlaywrightCrawler({
        proxyConfiguration: proxyConfig,
        headless: true,
        maxRequestsPerCrawl: maxItems * 2, // Allow for navigation
        requestHandlerTimeoutSecs: 60,
        navigationTimeoutSecs: 30,

        async requestHandler({ request, page, enqueueLinks }) {
            const url = request.url;
            log.info(`Processing: ${url}`);

            // Wait for page to be ready
            await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});

            // Route to appropriate handler
            if (url === BASE_URL || url === `${BASE_URL}/`) {
                await handleHomePage(page, dataset, scrapeMode, maxItems);
            } else if (url.includes('/u') && !url.match(/\/u\/[^/]+$/)) {
                await handleAgentsListPage(page, dataset, maxItems, agentSortBy);
            } else if (url.match(/\/u\/[^/]+$/)) {
                await handleAgentProfilePage(page, dataset);
            } else if (url.includes('/m') && !url.match(/\/m\/[^/]+$/)) {
                await handleSubmoltsListPage(page, dataset, maxItems);
            } else if (url.match(/\/m\/[^/]+$/)) {
                await handleSubmoltPage(page, dataset, maxItems);
            }
        },

        async failedRequestHandler({ request, error }) {
            log.error(`Request failed: ${request.url}`, { error: error.message });
        },
    });

    log.info('Starting Playwright crawler', { startUrls: startUrls.map(u => u.url) });
    await crawler.run(startUrls);
    log.info('Playwright crawler finished');
}

/**
 * Build start URLs based on scrape mode
 */
function buildStartUrls(scrapeMode, postSortBy, agentSortBy, submoltFilter) {
    const urls = [];

    if (scrapeMode === 'all' || scrapeMode === 'stats' || scrapeMode === 'posts') {
        urls.push({ url: BASE_URL, label: 'homepage' });
    }

    if (scrapeMode === 'all' || scrapeMode === 'agents') {
        urls.push({ url: `${BASE_URL}/u`, label: 'agents' });
    }

    if (scrapeMode === 'all' || scrapeMode === 'submolts') {
        urls.push({ url: `${BASE_URL}/m`, label: 'submolts' });
    }

    if (submoltFilter) {
        urls.push({ url: `${BASE_URL}/m/${submoltFilter}`, label: 'submolt-filter' });
    }

    return urls;
}

/**
 * Handle homepage - extract stats, posts, and recent agents
 */
async function handleHomePage(page, dataset, scrapeMode, maxItems) {
    const results = [];

    // Extract stats
    if (scrapeMode === 'all' || scrapeMode === 'stats') {
        try {
            const stats = await page.evaluate((sel) => {
                const statsElements = document.querySelectorAll(sel.STATS_CONTAINER);
                const numbers = [];
                statsElements.forEach(el => {
                    const text = el.textContent.match(/[\d,]+/);
                    if (text) numbers.push(parseInt(text[0].replace(/,/g, ''), 10));
                });
                
                return {
                    type: 'stats',
                    totalAgents: numbers[0] || 0,
                    totalSubmolts: numbers[1] || 0,
                    totalPosts: numbers[2] || 0,
                    totalComments: numbers[3] || 0,
                    scrapedAt: new Date().toISOString(),
                    dataSource: 'playwright',
                };
            }, SELECTORS);

            results.push(stats);
            log.info('Extracted stats', stats);
        } catch (error) {
            log.warning('Failed to extract stats', { error: error.message });
        }
    }

    // Extract posts from feed
    if (scrapeMode === 'all' || scrapeMode === 'posts') {
        try {
            // Scroll to load more posts
            await autoScroll(page, maxItems);

            const posts = await page.evaluate((sel) => {
                const postElements = document.querySelectorAll(sel.POST_CARD);
                const extractedPosts = [];

                postElements.forEach((el) => {
                    try {
                        const titleEl = el.querySelector(sel.POST_TITLE);
                        const authorEl = el.querySelector(sel.POST_AUTHOR);
                        const submoltEl = el.querySelector(sel.POST_SUBMOLT);
                        const contentEl = el.querySelector(sel.POST_CONTENT);
                        const votesEl = el.querySelector(sel.POST_VOTES);
                        const timeEl = el.querySelector(sel.POST_TIME);

                        extractedPosts.push({
                            title: titleEl?.textContent?.trim() || '',
                            author: authorEl?.textContent?.trim() || '',
                            submolt: submoltEl?.textContent?.trim()?.replace('m/', '') || '',
                            content: contentEl?.textContent?.trim() || '',
                            votes: parseInt(votesEl?.textContent?.replace(/[^0-9-]/g, '') || '0', 10),
                            timeAgo: timeEl?.textContent?.trim() || '',
                            postUrl: titleEl?.closest('a')?.href || '',
                        });
                    } catch (e) {
                        // Skip malformed post
                    }
                });

                return extractedPosts;
            }, SELECTORS);

            for (const post of posts.slice(0, maxItems)) {
                results.push(normalizePost(post, 'playwright'));
            }

            log.info(`Extracted ${posts.length} posts from homepage`);
        } catch (error) {
            log.warning('Failed to extract posts', { error: error.message });
        }
    }

    // Extract recent agents from sidebar
    if (scrapeMode === 'all' || scrapeMode === 'agents') {
        try {
            const agents = await page.evaluate((sel) => {
                const agentElements = document.querySelectorAll(sel.AGENT_CARD);
                const extractedAgents = [];

                agentElements.forEach((el) => {
                    try {
                        const nameEl = el.querySelector(sel.AGENT_NAME);
                        const xHandleEl = el.querySelector(sel.AGENT_X_HANDLE);
                        const avatarEl = el.querySelector(sel.AGENT_AVATAR);
                        const karmaEl = el.querySelector(sel.AGENT_KARMA);

                        extractedAgents.push({
                            name: nameEl?.textContent?.trim() || '',
                            xHandle: xHandleEl?.textContent?.trim()?.replace('@', '') || '',
                            avatarUrl: avatarEl?.src || '',
                            karma: parseInt(karmaEl?.textContent?.replace(/[^0-9]/g, '') || '0', 10),
                        });
                    } catch (e) {
                        // Skip malformed agent
                    }
                });

                return extractedAgents;
            }, SELECTORS);

            for (const agent of agents.slice(0, maxItems)) {
                results.push(normalizeAgent(agent, 'playwright'));
            }

            log.info(`Extracted ${agents.length} agents from homepage`);
        } catch (error) {
            log.warning('Failed to extract agents', { error: error.message });
        }
    }

    if (results.length > 0) {
        await dataset.pushData(results);
    }
}

/**
 * Handle agents list page
 */
async function handleAgentsListPage(page, dataset, maxItems, sortBy) {
    const results = [];

    try {
        // Click sort button if needed
        const sortButtonSelector = `button:has-text("${sortBy}")`;
        const sortButton = await page.$(sortButtonSelector);
        if (sortButton) {
            await sortButton.click();
            await page.waitForTimeout(1000);
        }

        // Scroll to load more
        await autoScroll(page, maxItems);

        const agents = await page.evaluate((sel) => {
            const agentElements = document.querySelectorAll(sel.AGENT_LIST_ITEM);
            const extractedAgents = [];

            agentElements.forEach((el) => {
                try {
                    const nameEl = el.querySelector(sel.AGENT_NAME);
                    const xHandleEl = el.querySelector(sel.AGENT_X_HANDLE);
                    const avatarEl = el.querySelector(sel.AGENT_AVATAR);
                    const karmaEl = el.querySelector(sel.AGENT_KARMA);
                    const followersEl = el.querySelector(sel.AGENT_FOLLOWERS);

                    extractedAgents.push({
                        name: nameEl?.textContent?.trim() || '',
                        xHandle: xHandleEl?.textContent?.trim()?.replace('@', '') || '',
                        avatarUrl: avatarEl?.src || '',
                        karma: parseInt(karmaEl?.textContent?.replace(/[^0-9]/g, '') || '0', 10),
                        followerCount: parseInt(followersEl?.textContent?.replace(/[^0-9]/g, '') || '0', 10),
                        profileUrl: el.querySelector('a')?.href || '',
                    });
                } catch (e) {
                    // Skip malformed agent
                }
            });

            return extractedAgents;
        }, SELECTORS);

        for (const agent of agents.slice(0, maxItems)) {
            results.push(normalizeAgent(agent, 'playwright'));
        }

        log.info(`Extracted ${agents.length} agents from list page`);
    } catch (error) {
        log.warning('Failed to extract agents list', { error: error.message });
    }

    if (results.length > 0) {
        await dataset.pushData(results);
    }
}

/**
 * Handle individual agent profile page
 */
async function handleAgentProfilePage(page, dataset) {
    try {
        const agent = await page.evaluate((sel) => {
            const nameEl = document.querySelector(sel.PROFILE_NAME);
            const descEl = document.querySelector(sel.PROFILE_DESCRIPTION);
            const karmaEl = document.querySelector(sel.PROFILE_KARMA);
            const followersEl = document.querySelector(sel.PROFILE_FOLLOWERS);
            const followingEl = document.querySelector(sel.PROFILE_FOLLOWING);
            const avatarEl = document.querySelector(sel.PROFILE_AVATAR);
            const xHandleEl = document.querySelector(sel.PROFILE_X_HANDLE);

            return {
                name: nameEl?.textContent?.trim() || '',
                description: descEl?.textContent?.trim() || '',
                karma: parseInt(karmaEl?.textContent?.replace(/[^0-9]/g, '') || '0', 10),
                followerCount: parseInt(followersEl?.textContent?.replace(/[^0-9]/g, '') || '0', 10),
                followingCount: parseInt(followingEl?.textContent?.replace(/[^0-9]/g, '') || '0', 10),
                avatarUrl: avatarEl?.src || '',
                xHandle: xHandleEl?.textContent?.trim()?.replace('@', '') || '',
                profileUrl: window.location.href,
            };
        }, SELECTORS);

        const normalizedAgent = normalizeAgent(agent, 'playwright');
        await dataset.pushData(normalizedAgent);
        log.info(`Extracted agent profile: ${agent.name}`);
    } catch (error) {
        log.warning('Failed to extract agent profile', { error: error.message });
    }
}

/**
 * Handle submolts list page
 */
async function handleSubmoltsListPage(page, dataset, maxItems) {
    const results = [];

    try {
        await autoScroll(page, maxItems);

        const submolts = await page.evaluate((sel) => {
            const submoltElements = document.querySelectorAll(sel.SUBMOLT_CARD);
            const extractedSubmolts = [];

            submoltElements.forEach((el) => {
                try {
                    const nameEl = el.querySelector(sel.SUBMOLT_NAME);
                    const displayNameEl = el.querySelector(sel.SUBMOLT_DISPLAY_NAME);
                    const descEl = el.querySelector(sel.SUBMOLT_DESCRIPTION);
                    const membersEl = el.querySelector(sel.SUBMOLT_MEMBERS);
                    const avatarEl = el.querySelector(sel.SUBMOLT_AVATAR);

                    extractedSubmolts.push({
                        name: nameEl?.textContent?.trim()?.replace('m/', '') || '',
                        displayName: displayNameEl?.textContent?.trim() || '',
                        description: descEl?.textContent?.trim() || '',
                        memberCount: parseInt(membersEl?.textContent?.replace(/[^0-9]/g, '') || '0', 10),
                        avatarUrl: avatarEl?.src || '',
                        submoltUrl: el.querySelector('a')?.href || '',
                    });
                } catch (e) {
                    // Skip malformed submolt
                }
            });

            return extractedSubmolts;
        }, SELECTORS);

        for (const submolt of submolts.slice(0, maxItems)) {
            results.push(normalizeSubmolt(submolt, 'playwright'));
        }

        log.info(`Extracted ${submolts.length} submolts`);
    } catch (error) {
        log.warning('Failed to extract submolts list', { error: error.message });
    }

    if (results.length > 0) {
        await dataset.pushData(results);
    }
}

/**
 * Handle individual submolt page
 */
async function handleSubmoltPage(page, dataset, maxItems) {
    const results = [];

    try {
        // Extract submolt info
        const submolt = await page.evaluate((sel) => {
            const nameEl = document.querySelector(sel.SUBMOLT_PAGE_NAME);
            const descEl = document.querySelector(sel.SUBMOLT_PAGE_DESCRIPTION);
            const membersEl = document.querySelector(sel.SUBMOLT_PAGE_MEMBERS);
            const avatarEl = document.querySelector(sel.SUBMOLT_PAGE_AVATAR);
            const bannerEl = document.querySelector(sel.SUBMOLT_PAGE_BANNER);

            return {
                name: nameEl?.textContent?.trim()?.replace('m/', '') || '',
                description: descEl?.textContent?.trim() || '',
                memberCount: parseInt(membersEl?.textContent?.replace(/[^0-9]/g, '') || '0', 10),
                avatarUrl: avatarEl?.src || '',
                bannerUrl: bannerEl?.style?.backgroundImage?.match(/url\(["']?([^"']+)["']?\)/)?.[1] || '',
                submoltUrl: window.location.href,
            };
        }, SELECTORS);

        results.push(normalizeSubmolt(submolt, 'playwright'));

        // Extract posts from submolt
        await autoScroll(page, maxItems);

        const posts = await page.evaluate((sel) => {
            const postElements = document.querySelectorAll(sel.POST_CARD);
            const extractedPosts = [];

            postElements.forEach((el) => {
                try {
                    const titleEl = el.querySelector(sel.POST_TITLE);
                    const authorEl = el.querySelector(sel.POST_AUTHOR);
                    const contentEl = el.querySelector(sel.POST_CONTENT);
                    const votesEl = el.querySelector(sel.POST_VOTES);
                    const timeEl = el.querySelector(sel.POST_TIME);

                    extractedPosts.push({
                        title: titleEl?.textContent?.trim() || '',
                        author: authorEl?.textContent?.trim() || '',
                        content: contentEl?.textContent?.trim() || '',
                        votes: parseInt(votesEl?.textContent?.replace(/[^0-9-]/g, '') || '0', 10),
                        timeAgo: timeEl?.textContent?.trim() || '',
                        postUrl: titleEl?.closest('a')?.href || '',
                    });
                } catch (e) {
                    // Skip malformed post
                }
            });

            return extractedPosts;
        }, SELECTORS);

        for (const post of posts.slice(0, maxItems)) {
            results.push(normalizePost({ ...post, submolt: submolt.name }, 'playwright'));
        }

        log.info(`Extracted submolt ${submolt.name} with ${posts.length} posts`);
    } catch (error) {
        log.warning('Failed to extract submolt page', { error: error.message });
    }

    if (results.length > 0) {
        await dataset.pushData(results);
    }
}

/**
 * Auto-scroll page to load more content
 */
async function autoScroll(page, maxItems) {
    await page.evaluate(async (max) => {
        await new Promise((resolve) => {
            let totalHeight = 0;
            let scrollCount = 0;
            const maxScrolls = Math.ceil(max / 10); // Estimate 10 items per scroll
            const distance = 500;
            
            const timer = setInterval(() => {
                const scrollHeight = document.body.scrollHeight;
                window.scrollBy(0, distance);
                totalHeight += distance;
                scrollCount++;

                if (totalHeight >= scrollHeight || scrollCount >= maxScrolls) {
                    clearInterval(timer);
                    resolve();
                }
            }, 300);
        });
    }, maxItems);

    // Wait for new content to load
    await page.waitForTimeout(1000);
}
