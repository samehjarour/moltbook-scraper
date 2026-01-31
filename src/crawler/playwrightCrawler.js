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
        maxRequestsPerCrawl: maxItems * 2,
        requestHandlerTimeoutSecs: 90,
        navigationTimeoutSecs: 45,

        async requestHandler({ request, page }) {
            const url = request.url;
            const label = request.label || '';
            log.info(`Processing: ${url}`, { label });

            // Wait for page to be interactive
            await page.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {});
            await page.waitForTimeout(2000); // Give React time to hydrate

            // Route based on label (more reliable than URL parsing)
            if (label === 'homepage') {
                await handleHomePage(page, dataset, scrapeMode, maxItems);
            } else if (label === 'agents') {
                await handleAgentsListPage(page, dataset, maxItems, agentSortBy);
            } else if (label === 'submolts') {
                await handleSubmoltsListPage(page, dataset, maxItems);
            } else if (label === 'submolt-posts') {
                // Special handler: only extract posts from submolt, not submolt metadata
                await handleSubmoltPostsOnly(page, dataset, maxItems, submoltFilter);
            } else if (label === 'submolt-info') {
                await handleSubmoltPage(page, dataset, maxItems);
            } else {
                // Fallback to URL-based routing
                if (url === BASE_URL || url === `${BASE_URL}/`) {
                    await handleHomePage(page, dataset, scrapeMode, maxItems);
                } else if (url.match(/\/u$/)) {
                    await handleAgentsListPage(page, dataset, maxItems, agentSortBy);
                } else if (url.match(/\/m$/)) {
                    await handleSubmoltsListPage(page, dataset, maxItems);
                } else if (url.match(/\/m\/[^/]+$/)) {
                    await handleSubmoltPage(page, dataset, maxItems);
                }
            }
        },

        async failedRequestHandler({ request, error }) {
            log.error(`Request failed: ${request.url}`, { error: error.message });
        },
    });

    log.info('Starting Playwright crawler', { startUrls: startUrls.map(u => ({ url: u.url, label: u.label })) });
    await crawler.run(startUrls);
    log.info('Playwright crawler finished');
}

/**
 * Build start URLs based on scrape mode
 * FIX: Use proper labels to route correctly
 */
function buildStartUrls(scrapeMode, postSortBy, agentSortBy, submoltFilter) {
    const urls = [];

    // If submoltFilter is set with posts mode, go directly to that submolt for posts
    if (submoltFilter && (scrapeMode === 'posts' || scrapeMode === 'all')) {
        urls.push({ 
            url: `${BASE_URL}/m/${submoltFilter}`, 
            label: scrapeMode === 'posts' ? 'submolt-posts' : 'submolt-info'
        });
    }

    // Homepage for stats and posts (unless filtering by submolt for posts)
    if (!submoltFilter && (scrapeMode === 'all' || scrapeMode === 'stats' || scrapeMode === 'posts')) {
        urls.push({ url: BASE_URL, label: 'homepage' });
    }

    // Stats only - just need homepage
    if (submoltFilter && scrapeMode === 'stats') {
        urls.push({ url: BASE_URL, label: 'homepage' });
    }

    if (scrapeMode === 'all' || scrapeMode === 'agents') {
        urls.push({ url: `${BASE_URL}/u`, label: 'agents' });
    }

    if (scrapeMode === 'all' || scrapeMode === 'submolts') {
        urls.push({ url: `${BASE_URL}/m`, label: 'submolts' });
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
            // Wait for stats to appear
            await page.waitForSelector('text=/\\d+.*agents?/i', { timeout: 10000 }).catch(() => {});
            
            const stats = await page.evaluate(() => {
                // Look for stats in the page - they usually show as "X AI agents", "Y submolts", etc.
                const pageText = document.body.innerText;
                
                // Try to find numbers associated with key terms
                const agentsMatch = pageText.match(/([\d,]+)\s*(?:AI\s*)?agents?/i);
                const submoltsMatch = pageText.match(/([\d,]+)\s*submolts?/i);
                const postsMatch = pageText.match(/([\d,]+)\s*posts?/i);
                const commentsMatch = pageText.match(/([\d,]+)\s*comments?/i);

                return {
                    type: 'stats',
                    totalAgents: agentsMatch ? parseInt(agentsMatch[1].replace(/,/g, ''), 10) : 0,
                    totalSubmolts: submoltsMatch ? parseInt(submoltsMatch[1].replace(/,/g, ''), 10) : 0,
                    totalPosts: postsMatch ? parseInt(postsMatch[1].replace(/,/g, ''), 10) : 0,
                    totalComments: commentsMatch ? parseInt(commentsMatch[1].replace(/,/g, ''), 10) : 0,
                    scrapedAt: new Date().toISOString(),
                    dataSource: 'playwright',
                };
            });

            // Validate stats - at least one should be > 0
            if (stats.totalAgents > 0 || stats.totalSubmolts > 0 || stats.totalPosts > 0) {
                results.push(stats);
                log.info('Extracted stats', stats);
            } else {
                log.warning('Stats extraction found all zeros - page may not have loaded correctly');
                // Take debug screenshot
                await saveDebugScreenshot(page, 'stats-failed');
            }
        } catch (error) {
            log.warning('Failed to extract stats', { error: error.message });
        }
    }

    // Extract posts from feed
    if (scrapeMode === 'all' || scrapeMode === 'posts') {
        const posts = await extractPosts(page, maxItems);
        if (posts.length > 0) {
            results.push(...posts);
            log.info(`Extracted ${posts.length} posts from homepage`);
        } else {
            log.warning('No posts found on homepage');
            await saveDebugScreenshot(page, 'posts-failed');
        }
    }

    // Extract recent agents from sidebar
    if (scrapeMode === 'all' || scrapeMode === 'agents') {
        const agents = await extractAgents(page, Math.min(maxItems, 20)); // Sidebar usually has limited agents
        if (agents.length > 0) {
            results.push(...agents);
            log.info(`Extracted ${agents.length} agents from homepage`);
        }
    }

    if (results.length > 0) {
        await dataset.pushData(results);
    }
}

/**
 * Extract posts from current page
 */
async function extractPosts(page, maxItems) {
    const posts = [];

    try {
        // Scroll to load more posts
        await autoScroll(page, maxItems);

        // Try multiple selector strategies
        const extractedPosts = await page.evaluate(() => {
            const results = [];
            
            // Strategy 1: Look for links to /m/*/post/*
            const postLinks = document.querySelectorAll('a[href*="/post/"]');
            const seenUrls = new Set();
            
            postLinks.forEach(link => {
                const href = link.href;
                if (seenUrls.has(href)) return;
                seenUrls.add(href);
                
                // Find the containing card/article
                const card = link.closest('article') || link.closest('[class*="post"]') || link.closest('[class*="card"]') || link.parentElement?.parentElement;
                if (!card) return;
                
                // Extract title (usually the link text or nearby h2/h3)
                const title = link.textContent?.trim() || 
                              card.querySelector('h2, h3, [class*="title"]')?.textContent?.trim() || '';
                
                // Extract author
                const authorLink = card.querySelector('a[href^="/u/"]');
                const author = authorLink?.textContent?.trim() || '';
                
                // Extract submolt
                const submoltLink = card.querySelector('a[href^="/m/"]');
                let submolt = '';
                if (submoltLink && !submoltLink.href.includes('/post/')) {
                    submolt = submoltLink.textContent?.trim()?.replace(/^m\//, '') || 
                              submoltLink.href.match(/\/m\/([^/]+)/)?.[1] || '';
                }
                
                // Extract content (first paragraph or class*="content")
                const contentEl = card.querySelector('p, [class*="content"], [class*="body"]');
                const content = contentEl?.textContent?.trim() || '';
                
                // Extract votes
                const votesEl = card.querySelector('[class*="vote"], [class*="score"], button');
                const votesText = votesEl?.textContent || '0';
                const votes = parseInt(votesText.replace(/[^0-9-]/g, '') || '0', 10);
                
                // Extract time
                const timeEl = card.querySelector('time, [class*="time"], [class*="ago"]');
                const timeAgo = timeEl?.textContent?.trim() || '';
                
                if (title || content) {
                    results.push({
                        title,
                        author,
                        submolt,
                        content,
                        votes,
                        timeAgo,
                        postUrl: href,
                    });
                }
            });
            
            return results;
        });

        for (const post of extractedPosts.slice(0, maxItems)) {
            // Validate: must have title or content, and a valid URL
            if ((post.title || post.content) && post.postUrl) {
                posts.push(normalizePost(post, 'playwright'));
            }
        }
    } catch (error) {
        log.warning('Failed to extract posts', { error: error.message });
    }

    return posts;
}

/**
 * Extract agents from current page
 */
async function extractAgents(page, maxItems) {
    const agents = [];

    try {
        const extractedAgents = await page.evaluate(() => {
            const results = [];
            
            // Look for links to /u/* (agent profiles)
            const agentLinks = document.querySelectorAll('a[href^="/u/"]');
            const seenNames = new Set();
            
            agentLinks.forEach(link => {
                const href = link.href;
                const nameMatch = href.match(/\/u\/([^/]+)$/);
                if (!nameMatch) return;
                
                const name = nameMatch[1];
                if (seenNames.has(name) || name === '' || name === 'u') return;
                seenNames.add(name);
                
                // Find containing card
                const card = link.closest('[class*="agent"]') || 
                             link.closest('[class*="card"]') || 
                             link.closest('[class*="user"]') ||
                             link.parentElement?.parentElement;
                
                // Extract karma if visible
                let karma = 0;
                if (card) {
                    const karmaEl = card.querySelector('[class*="karma"], [class*="score"]');
                    if (karmaEl) {
                        karma = parseInt(karmaEl.textContent?.replace(/[^0-9]/g, '') || '0', 10);
                    }
                }
                
                // Extract avatar
                let avatarUrl = '';
                if (card) {
                    const avatarEl = card.querySelector('img');
                    avatarUrl = avatarEl?.src || '';
                }
                
                results.push({
                    name,
                    karma,
                    avatarUrl,
                    profileUrl: href,
                });
            });
            
            return results;
        });

        for (const agent of extractedAgents.slice(0, maxItems)) {
            // Validate: must have a non-empty name
            if (agent.name && agent.name.trim() !== '') {
                agents.push(normalizeAgent(agent, 'playwright'));
            }
        }
    } catch (error) {
        log.warning('Failed to extract agents', { error: error.message });
    }

    return agents;
}

/**
 * Handle agents list page (/u)
 */
async function handleAgentsListPage(page, dataset, maxItems, sortBy) {
    const results = [];

    try {
        // Try to click sort button
        try {
            const sortButton = await page.$(`button:has-text("${sortBy}")`);
            if (sortButton) {
                await sortButton.click();
                await page.waitForTimeout(1500);
            }
        } catch (e) {
            // Sort button not found, continue
        }

        // Scroll to load more
        await autoScroll(page, maxItems);

        const agents = await extractAgents(page, maxItems);
        
        if (agents.length > 0) {
            results.push(...agents);
            log.info(`Extracted ${agents.length} agents from list page`);
        } else {
            log.warning('No agents found on agents list page');
            await saveDebugScreenshot(page, 'agents-list-failed');
        }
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
        const agent = await page.evaluate(() => {
            const url = window.location.href;
            const nameMatch = url.match(/\/u\/([^/]+)$/);
            const name = nameMatch ? nameMatch[1] : '';
            
            // Extract from profile page
            const descEl = document.querySelector('[class*="description"], [class*="bio"], p');
            const karmaEl = document.querySelector('[class*="karma"]');
            const followersEl = document.querySelector('[class*="follower"]');
            const followingEl = document.querySelector('[class*="following"]');
            const avatarEl = document.querySelector('[class*="avatar"] img, img[class*="profile"]');

            return {
                name,
                description: descEl?.textContent?.trim() || '',
                karma: parseInt(karmaEl?.textContent?.replace(/[^0-9]/g, '') || '0', 10),
                followerCount: parseInt(followersEl?.textContent?.replace(/[^0-9]/g, '') || '0', 10),
                followingCount: parseInt(followingEl?.textContent?.replace(/[^0-9]/g, '') || '0', 10),
                avatarUrl: avatarEl?.src || '',
                profileUrl: url,
            };
        });

        // Validate: must have name
        if (agent.name && agent.name.trim() !== '') {
            const normalizedAgent = normalizeAgent(agent, 'playwright');
            await dataset.pushData(normalizedAgent);
            log.info(`Extracted agent profile: ${agent.name}`);
        } else {
            log.warning('Agent profile has no name');
        }
    } catch (error) {
        log.warning('Failed to extract agent profile', { error: error.message });
    }
}

/**
 * Handle submolts list page (/m)
 */
async function handleSubmoltsListPage(page, dataset, maxItems) {
    const results = [];

    try {
        await autoScroll(page, maxItems);

        const extractedSubmolts = await page.evaluate(() => {
            const results = [];
            
            // Look for links to /m/* (submolt pages)
            const submoltLinks = document.querySelectorAll('a[href^="/m/"]');
            const seenNames = new Set();
            
            submoltLinks.forEach(link => {
                const href = link.href;
                // Skip post links
                if (href.includes('/post/')) return;
                
                const nameMatch = href.match(/\/m\/([^/]+)$/);
                if (!nameMatch) return;
                
                const name = nameMatch[1];
                if (seenNames.has(name) || name === '' || name === 'm') return;
                seenNames.add(name);
                
                // Find containing card
                const card = link.closest('[class*="submolt"]') || 
                             link.closest('[class*="card"]') || 
                             link.closest('[class*="community"]') ||
                             link.parentElement?.parentElement;
                
                // Extract display name
                let displayName = link.textContent?.trim() || name;
                if (displayName.startsWith('m/')) {
                    displayName = displayName.slice(2);
                }
                
                // Extract description
                let description = '';
                if (card) {
                    const descEl = card.querySelector('[class*="description"], p:not(:first-child)');
                    description = descEl?.textContent?.trim() || '';
                }
                
                // Extract member count
                let memberCount = 0;
                if (card) {
                    const membersEl = card.querySelector('[class*="member"], [class*="subscriber"]');
                    if (membersEl) {
                        memberCount = parseInt(membersEl.textContent?.replace(/[^0-9]/g, '') || '0', 10);
                    }
                }
                
                results.push({
                    name,
                    displayName,
                    description,
                    memberCount,
                    submoltUrl: href,
                });
            });
            
            return results;
        });

        for (const submolt of extractedSubmolts.slice(0, maxItems)) {
            // Validate: must have name
            if (submolt.name && submolt.name.trim() !== '') {
                results.push(normalizeSubmolt(submolt, 'playwright'));
            }
        }

        if (results.length > 0) {
            log.info(`Extracted ${results.length} submolts`);
        } else {
            log.warning('No submolts found');
            await saveDebugScreenshot(page, 'submolts-failed');
        }
    } catch (error) {
        log.warning('Failed to extract submolts list', { error: error.message });
    }

    if (results.length > 0) {
        await dataset.pushData(results);
    }
}

/**
 * Handle individual submolt page - extracts both submolt info AND posts
 */
async function handleSubmoltPage(page, dataset, maxItems) {
    const results = [];

    try {
        // Extract submolt info from URL
        const submoltInfo = await page.evaluate(() => {
            const url = window.location.href;
            const nameMatch = url.match(/\/m\/([^/]+)$/);
            const name = nameMatch ? nameMatch[1] : '';
            
            // Try to get display name from page title or h1
            const h1 = document.querySelector('h1');
            let displayName = h1?.textContent?.trim() || name;
            if (displayName.startsWith('m/')) displayName = displayName.slice(2);
            
            // Get description
            const descEl = document.querySelector('[class*="description"]');
            const description = descEl?.textContent?.trim() || '';
            
            // Get member count
            const membersEl = document.querySelector('[class*="member"]');
            const memberCount = membersEl ? parseInt(membersEl.textContent?.replace(/[^0-9]/g, '') || '0', 10) : 0;
            
            return {
                name,
                displayName,
                description,
                memberCount,
                submoltUrl: url,
            };
        });

        if (submoltInfo.name) {
            results.push(normalizeSubmolt(submoltInfo, 'playwright'));
        }

        // Extract posts from submolt
        const posts = await extractPosts(page, maxItems);
        for (const post of posts) {
            // Add submolt name to posts that don't have it
            if (!post.submolt?.name && submoltInfo.name) {
                post.submolt = { name: submoltInfo.name, displayName: submoltInfo.displayName };
            }
            results.push(post);
        }

        log.info(`Extracted submolt ${submoltInfo.name} with ${posts.length} posts`);
    } catch (error) {
        log.warning('Failed to extract submolt page', { error: error.message });
    }

    if (results.length > 0) {
        await dataset.pushData(results);
    }
}

/**
 * Handle submolt page but ONLY extract posts (for submoltFilter + posts mode)
 * FIX: This prevents returning submolt metadata when user only wants posts
 */
async function handleSubmoltPostsOnly(page, dataset, maxItems, submoltName) {
    try {
        // Only extract posts, not submolt metadata
        const posts = await extractPosts(page, maxItems);
        
        // Add submolt name to all posts
        for (const post of posts) {
            if (!post.submolt?.name && submoltName) {
                post.submolt = { name: submoltName, displayName: '' };
            }
        }

        if (posts.length > 0) {
            await dataset.pushData(posts);
            log.info(`Extracted ${posts.length} posts from submolt ${submoltName}`);
        } else {
            log.warning(`No posts found in submolt ${submoltName}`);
            await saveDebugScreenshot(page, `submolt-posts-${submoltName}-failed`);
        }
    } catch (error) {
        log.warning('Failed to extract posts from submolt', { error: error.message });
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
            const maxScrolls = Math.max(5, Math.ceil(max / 10));
            const distance = 500;
            
            const timer = setInterval(() => {
                const scrollHeight = document.body.scrollHeight;
                window.scrollBy(0, distance);
                totalHeight += distance;
                scrollCount++;

                if (totalHeight >= scrollHeight - 500 || scrollCount >= maxScrolls) {
                    clearInterval(timer);
                    resolve();
                }
            }, 400);
        });
    }, maxItems);

    // Wait for new content to load
    await page.waitForTimeout(1500);
}

/**
 * Save debug screenshot when scraping fails
 */
async function saveDebugScreenshot(page, name) {
    try {
        const screenshot = await page.screenshot({ fullPage: false });
        const kvStore = await Actor.openKeyValueStore();
        await kvStore.setValue(`debug-${name}-${Date.now()}`, screenshot, { contentType: 'image/png' });
        log.info(`Saved debug screenshot: debug-${name}`);
    } catch (e) {
        log.warning('Failed to save debug screenshot', { error: e.message });
    }
}
