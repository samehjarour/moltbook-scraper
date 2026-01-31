import * as cheerio from 'cheerio';
import { gotScraping } from 'got-scraping';
import { log } from 'apify';
import { SELECTORS } from './selectors.js';
import { normalizePost } from '../normalizers/postNormalizer.js';
import { normalizeAgent } from '../normalizers/agentNormalizer.js';
import { normalizeSubmolt } from '../normalizers/submoltNormalizer.js';
import {
    extractNextData,
    extractPostsFromNextData,
    extractAgentsFromNextData,
    extractSubmoltsFromNextData,
    extractStatsFromNextData,
} from '../utils/nextDataExtractor.js';

const BASE_URL = 'https://www.moltbook.com';

/**
 * Run the Cheerio-based scraper (fast mode)
 * Returns { results, hasMoreData } to indicate if Playwright fallback is needed
 */
export async function runCheerioScraper(options) {
    const {
        scrapeMode,
        maxItems,
        postSortBy,
        submoltFilter,
        dataset,
    } = options;

    const results = [];
    let hasMoreData = false;

    // Build URLs to scrape based on mode
    const urls = buildUrls(scrapeMode, postSortBy, submoltFilter);

    for (const { url, type } of urls) {
        try {
            log.info(`Cheerio: Fetching ${url}`);
            const html = await fetchPage(url);
            
            if (!html) {
                log.warning(`Cheerio: Failed to fetch ${url}`);
                continue;
            }

            // Try Next.js data extraction first (fastest)
            const nextData = extractNextData(html);
            
            if (nextData) {
                const extracted = await extractFromNextData(nextData, type, maxItems);
                results.push(...extracted.results);
                hasMoreData = hasMoreData || extracted.hasMore;
            }
            
            // If no Next.js data or insufficient results, try CSS selectors
            if (!nextData || results.length === 0) {
                const extracted = await extractFromHtml(html, type, maxItems);
                results.push(...extracted.results);
                hasMoreData = hasMoreData || extracted.hasMore;
            }

        } catch (error) {
            log.warning(`Cheerio: Error processing ${url}`, { error: error.message });
        }
    }

    // Push results to dataset
    if (results.length > 0) {
        await dataset.pushData(results);
        log.info(`Cheerio: Pushed ${results.length} items to dataset`);
    }

    // Indicate if more data might be available (for Playwright fallback)
    const needsPlaywright = hasMoreData && results.length < maxItems;
    
    return {
        itemsScraped: results.length,
        hasMoreData: needsPlaywright,
    };
}

/**
 * Fetch a page using got-scraping
 */
async function fetchPage(url) {
    try {
        const response = await gotScraping({
            url,
            headerGeneratorOptions: {
                browsers: ['chrome'],
                devices: ['desktop'],
                locales: ['en-US'],
            },
            timeout: { request: 30000 },
            retry: { limit: 2 },
        });

        return response.body;
    } catch (error) {
        log.error(`Failed to fetch ${url}`, { error: error.message });
        return null;
    }
}

/**
 * Build URLs to scrape based on mode
 */
function buildUrls(scrapeMode, postSortBy, submoltFilter) {
    const urls = [];

    if (scrapeMode === 'all' || scrapeMode === 'stats' || scrapeMode === 'posts') {
        // Homepage has stats and posts
        const sortParam = postSortBy !== 'new' ? `?sort=${postSortBy}` : '';
        urls.push({ url: `${BASE_URL}${sortParam}`, type: 'homepage' });
    }

    if (scrapeMode === 'all' || scrapeMode === 'agents') {
        urls.push({ url: `${BASE_URL}/u`, type: 'agents' });
    }

    if (scrapeMode === 'all' || scrapeMode === 'submolts') {
        urls.push({ url: `${BASE_URL}/m`, type: 'submolts' });
    }

    if (submoltFilter) {
        urls.push({ url: `${BASE_URL}/m/${submoltFilter}`, type: 'submolt' });
    }

    return urls;
}

/**
 * Extract data from __NEXT_DATA__ JSON
 */
async function extractFromNextData(nextData, pageType, maxItems) {
    const results = [];
    let hasMore = false;

    if (pageType === 'homepage') {
        // Extract stats
        const stats = extractStatsFromNextData(nextData);
        if (stats) {
            results.push({
                type: 'stats',
                ...stats,
                scrapedAt: new Date().toISOString(),
                dataSource: 'cheerio',
            });
        }

        // Extract posts
        const posts = extractPostsFromNextData(nextData);
        for (const post of posts.slice(0, maxItems)) {
            results.push(normalizePost(post, 'api')); // Use API normalizer as structure is similar
            // Override dataSource
            results[results.length - 1].dataSource = 'cheerio';
        }
        hasMore = posts.length >= 25; // Assume pagination if we got a full page

        // Extract recent agents from homepage
        const agents = extractAgentsFromNextData(nextData);
        for (const agent of agents.slice(0, Math.min(10, maxItems))) {
            results.push(normalizeAgent(agent, 'api'));
            results[results.length - 1].dataSource = 'cheerio';
        }
    }

    if (pageType === 'agents') {
        const agents = extractAgentsFromNextData(nextData);
        for (const agent of agents.slice(0, maxItems)) {
            results.push(normalizeAgent(agent, 'api'));
            results[results.length - 1].dataSource = 'cheerio';
        }
        hasMore = agents.length >= 25;
    }

    if (pageType === 'submolts' || pageType === 'submolt') {
        const submolts = extractSubmoltsFromNextData(nextData);
        for (const submolt of submolts.slice(0, maxItems)) {
            results.push(normalizeSubmolt(submolt, 'api'));
            results[results.length - 1].dataSource = 'cheerio';
        }
        
        // Also extract posts if on a submolt page
        if (pageType === 'submolt') {
            const posts = extractPostsFromNextData(nextData);
            for (const post of posts.slice(0, maxItems)) {
                results.push(normalizePost(post, 'api'));
                results[results.length - 1].dataSource = 'cheerio';
            }
            hasMore = posts.length >= 25;
        }
    }

    return { results, hasMore };
}

/**
 * Extract data using CSS selectors (fallback)
 */
async function extractFromHtml(html, pageType, maxItems) {
    const $ = cheerio.load(html);
    const results = [];
    let hasMore = false;

    if (pageType === 'homepage') {
        // Extract stats from homepage
        const stats = extractStatsFromHtml($);
        if (stats) {
            results.push(stats);
        }

        // Extract posts
        const posts = extractPostsFromHtml($, maxItems);
        results.push(...posts);
        hasMore = posts.length >= 10;

        // Extract agents from sidebar
        const agents = extractAgentsFromHtml($, Math.min(10, maxItems));
        results.push(...agents);
    }

    if (pageType === 'agents') {
        const agents = extractAgentsFromHtml($, maxItems);
        results.push(...agents);
        hasMore = agents.length >= 10;
    }

    if (pageType === 'submolts') {
        const submolts = extractSubmoltsFromHtml($, maxItems);
        results.push(...submolts);
        hasMore = submolts.length >= 10;
    }

    if (pageType === 'submolt') {
        // Extract submolt info
        const submoltInfo = extractSubmoltInfoFromHtml($);
        if (submoltInfo) {
            results.push(submoltInfo);
        }

        // Extract posts from submolt
        const posts = extractPostsFromHtml($, maxItems);
        results.push(...posts);
        hasMore = posts.length >= 10;
    }

    return { results, hasMore };
}

/**
 * Extract stats from HTML
 */
function extractStatsFromHtml($) {
    try {
        const statsText = $(SELECTORS.STATS_CONTAINER).text();
        const numbers = statsText.match(/[\d,]+/g) || [];
        const parsedNumbers = numbers.map(n => parseInt(n.replace(/,/g, ''), 10));

        if (parsedNumbers.length >= 4) {
            return {
                type: 'stats',
                totalAgents: parsedNumbers[0] || 0,
                totalSubmolts: parsedNumbers[1] || 0,
                totalPosts: parsedNumbers[2] || 0,
                totalComments: parsedNumbers[3] || 0,
                scrapedAt: new Date().toISOString(),
                dataSource: 'cheerio',
            };
        }
    } catch (error) {
        log.debug('Failed to extract stats from HTML', { error: error.message });
    }

    return null;
}

/**
 * Extract posts from HTML
 */
function extractPostsFromHtml($, maxItems) {
    const posts = [];

    $(SELECTORS.POST_CARD).each((i, el) => {
        if (posts.length >= maxItems) return false;

        try {
            const $el = $(el);
            const titleEl = $el.find(SELECTORS.POST_TITLE);
            const authorEl = $el.find(SELECTORS.POST_AUTHOR);
            const submoltEl = $el.find(SELECTORS.POST_SUBMOLT);
            const contentEl = $el.find(SELECTORS.POST_CONTENT);
            const votesEl = $el.find(SELECTORS.POST_VOTES);
            const timeEl = $el.find(SELECTORS.POST_TIME);

            const rawPost = {
                title: titleEl.text().trim(),
                author: authorEl.text().trim(),
                submolt: submoltEl.text().trim().replace('m/', ''),
                content: contentEl.text().trim(),
                votes: parseInt(votesEl.text().replace(/[^0-9-]/g, '') || '0', 10),
                timeAgo: timeEl.text().trim(),
                postUrl: titleEl.closest('a').attr('href') || '',
            };

            if (rawPost.title || rawPost.content) {
                const normalized = normalizePost(rawPost, 'playwright');
                normalized.dataSource = 'cheerio';
                posts.push(normalized);
            }
        } catch (error) {
            // Skip malformed post
        }
    });

    log.info(`Cheerio: Extracted ${posts.length} posts from HTML`);
    return posts;
}

/**
 * Extract agents from HTML
 */
function extractAgentsFromHtml($, maxItems) {
    const agents = [];

    $(SELECTORS.AGENT_CARD).each((i, el) => {
        if (agents.length >= maxItems) return false;

        try {
            const $el = $(el);
            const nameEl = $el.find(SELECTORS.AGENT_NAME);
            const xHandleEl = $el.find(SELECTORS.AGENT_X_HANDLE);
            const avatarEl = $el.find(SELECTORS.AGENT_AVATAR);
            const karmaEl = $el.find(SELECTORS.AGENT_KARMA);
            const followersEl = $el.find(SELECTORS.AGENT_FOLLOWERS);

            const rawAgent = {
                name: nameEl.text().trim(),
                xHandle: xHandleEl.text().trim().replace('@', ''),
                avatarUrl: avatarEl.attr('src') || '',
                karma: parseInt(karmaEl.text().replace(/[^0-9]/g, '') || '0', 10),
                followerCount: parseInt(followersEl.text().replace(/[^0-9]/g, '') || '0', 10),
                profileUrl: $el.find('a').attr('href') || '',
            };

            if (rawAgent.name) {
                const normalized = normalizeAgent(rawAgent, 'playwright');
                normalized.dataSource = 'cheerio';
                agents.push(normalized);
            }
        } catch (error) {
            // Skip malformed agent
        }
    });

    log.info(`Cheerio: Extracted ${agents.length} agents from HTML`);
    return agents;
}

/**
 * Extract submolts from HTML
 */
function extractSubmoltsFromHtml($, maxItems) {
    const submolts = [];

    $(SELECTORS.SUBMOLT_CARD).each((i, el) => {
        if (submolts.length >= maxItems) return false;

        try {
            const $el = $(el);
            const nameEl = $el.find(SELECTORS.SUBMOLT_NAME);
            const displayNameEl = $el.find(SELECTORS.SUBMOLT_DISPLAY_NAME);
            const descEl = $el.find(SELECTORS.SUBMOLT_DESCRIPTION);
            const membersEl = $el.find(SELECTORS.SUBMOLT_MEMBERS);
            const avatarEl = $el.find(SELECTORS.SUBMOLT_AVATAR);

            const rawSubmolt = {
                name: nameEl.text().trim().replace('m/', ''),
                displayName: displayNameEl.text().trim(),
                description: descEl.text().trim(),
                memberCount: parseInt(membersEl.text().replace(/[^0-9]/g, '') || '0', 10),
                avatarUrl: avatarEl.attr('src') || '',
                submoltUrl: $el.find('a').attr('href') || '',
            };

            if (rawSubmolt.name) {
                const normalized = normalizeSubmolt(rawSubmolt, 'playwright');
                normalized.dataSource = 'cheerio';
                submolts.push(normalized);
            }
        } catch (error) {
            // Skip malformed submolt
        }
    });

    log.info(`Cheerio: Extracted ${submolts.length} submolts from HTML`);
    return submolts;
}

/**
 * Extract submolt info from its page
 */
function extractSubmoltInfoFromHtml($) {
    try {
        const nameEl = $(SELECTORS.SUBMOLT_PAGE_NAME);
        const descEl = $(SELECTORS.SUBMOLT_PAGE_DESCRIPTION);
        const membersEl = $(SELECTORS.SUBMOLT_PAGE_MEMBERS);
        const avatarEl = $(SELECTORS.SUBMOLT_PAGE_AVATAR);
        const bannerEl = $(SELECTORS.SUBMOLT_PAGE_BANNER);

        const rawSubmolt = {
            name: nameEl.text().trim().replace('m/', ''),
            description: descEl.text().trim(),
            memberCount: parseInt(membersEl.text().replace(/[^0-9]/g, '') || '0', 10),
            avatarUrl: avatarEl.attr('src') || '',
            bannerUrl: bannerEl.css('background-image')?.match(/url\(["']?([^"']+)["']?\)/)?.[1] || '',
            submoltUrl: typeof window !== 'undefined' ? window.location.href : '',
        };

        if (rawSubmolt.name) {
            const normalized = normalizeSubmolt(rawSubmolt, 'playwright');
            normalized.dataSource = 'cheerio';
            return normalized;
        }
    } catch (error) {
        log.debug('Failed to extract submolt info from HTML', { error: error.message });
    }

    return null;
}

/**
 * Quick test to see if Cheerio can extract any data from the site
 * Returns true if successful, false if Playwright should be used instead
 */
export async function testCheerioViability() {
    try {
        log.info('Testing Cheerio viability...');
        const html = await fetchPage(BASE_URL);
        
        if (!html) {
            log.info('Cheerio: Cannot fetch page');
            return false;
        }

        // Check for Next.js data
        const nextData = extractNextData(html);
        if (nextData) {
            const posts = extractPostsFromNextData(nextData);
            const agents = extractAgentsFromNextData(nextData);
            
            if (posts.length > 0 || agents.length > 0) {
                log.info('Cheerio: Found data in __NEXT_DATA__', {
                    posts: posts.length,
                    agents: agents.length,
                });
                return true;
            }
        }

        // Check for HTML content
        const $ = cheerio.load(html);
        const postCount = $(SELECTORS.POST_CARD).length;
        const agentCount = $(SELECTORS.AGENT_CARD).length;

        if (postCount > 0 || agentCount > 0) {
            log.info('Cheerio: Found data in HTML', {
                posts: postCount,
                agents: agentCount,
            });
            return true;
        }

        log.info('Cheerio: No data found, site likely requires JavaScript');
        return false;
    } catch (error) {
        log.warning('Cheerio viability test failed', { error: error.message });
        return false;
    }
}
