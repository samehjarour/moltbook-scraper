import { Actor, log } from 'apify';
import { MoltbookApiClient } from './api/client.js';
import { runPlaywrightScraper } from './crawler/playwrightCrawler.js';
import { runCheerioScraper, testCheerioViability } from './crawler/cheerioCrawler.js';
import { normalizePost, normalizeSearchResult } from './normalizers/postNormalizer.js';
import { normalizeAgent } from './normalizers/agentNormalizer.js';
import { normalizeSubmolt } from './normalizers/submoltNormalizer.js';

await Actor.init();

try {
    const input = await Actor.getInput() ?? {};
    
    const {
        scrapeMode = 'all',
        searchQuery = '',
        maxItems = 100,
        postSortBy = 'new',
        agentSortBy = 'karma',
        submoltFilter = '',
        agentNames = [],
        includeComments = false,
        proxyConfiguration,
        forcePlaywright = false, // New option to bypass faster methods
    } = input;

    // Get API key from input or environment variable
    const apiKey = input.apiKey || process.env.MOLTBOOK_API_KEY;
    
    log.info('Starting Moltbook Scraper', {
        scrapeMode,
        maxItems,
        hasApiKey: !!apiKey,
        forcePlaywright,
    });

    const dataset = await Actor.openDataset();

    // Priority order:
    // 1. Authenticated API (if key provided) - fastest, full features
    // 2. Cheerio (no key) - fast HTML parsing
    // 3. Playwright (fallback) - browser-based, handles JS-rendered content

    if (apiKey) {
        // Authenticated API Mode - fastest and most complete
        log.info('Mode: Authenticated API');
        await runAuthenticatedApiScraper({
            apiKey,
            scrapeMode,
            searchQuery,
            maxItems,
            postSortBy,
            submoltFilter,
            agentNames,
            includeComments,
            dataset,
        });
    } else if (forcePlaywright) {
        // User explicitly requested Playwright
        log.info('Mode: Playwright (forced)');
        await runPlaywrightScraper({
            scrapeMode,
            maxItems,
            postSortBy,
            agentSortBy,
            submoltFilter,
            proxyConfiguration,
            dataset,
        });
    } else {
        // No API key - use cascade: Cheerio -> Playwright
        await runScrapingCascade({
            scrapeMode,
            maxItems,
            postSortBy,
            agentSortBy,
            submoltFilter,
            proxyConfiguration,
            dataset,
        });
    }

    log.info('Moltbook Scraper finished successfully');
} catch (error) {
    log.error('Moltbook Scraper failed', { error: error.message });
    throw error;
} finally {
    await Actor.exit();
}

/**
 * Run the scraping cascade (Cheerio -> Playwright)
 * Used when no API key is provided
 */
async function runScrapingCascade(options) {
    const {
        scrapeMode,
        maxItems,
        postSortBy,
        agentSortBy,
        submoltFilter,
        proxyConfiguration,
        dataset,
    } = options;

    let itemsScraped = 0;
    let usePlaywright = false;

    // Try Cheerio first (fast HTML parsing)
    log.info('Testing Cheerio viability...');
    const cheerioViable = await testCheerioViability();

    if (cheerioViable) {
        log.info('Mode: Cheerio (fast HTML scraping)');
        try {
            const result = await runCheerioScraper({
                scrapeMode,
                maxItems,
                postSortBy,
                submoltFilter,
                dataset,
            });
            itemsScraped = result.itemsScraped;
            usePlaywright = result.hasMoreData && itemsScraped < maxItems;
            log.info(`Cheerio scraped ${itemsScraped} items`);
        } catch (error) {
            log.warning('Cheerio scraper failed', { error: error.message });
            usePlaywright = true;
        }
    } else {
        log.info('Cheerio not viable for this site (JavaScript-rendered content)');
        usePlaywright = true;
    }

    // Playwright fallback for remaining data or if Cheerio failed
    if (usePlaywright && itemsScraped < maxItems) {
        log.info('Mode: Playwright (browser-based scraping)', {
            itemsAlreadyScraped: itemsScraped,
            remainingItems: maxItems - itemsScraped,
        });
        await runPlaywrightScraper({
            scrapeMode,
            maxItems: maxItems - itemsScraped,
            postSortBy,
            agentSortBy,
            submoltFilter,
            proxyConfiguration,
            dataset,
        });
    }

    log.info('Scraping completed', { totalItemsScraped: itemsScraped });
}

/**
 * Run the authenticated API-based scraper
 */
async function runAuthenticatedApiScraper(options) {
    const {
        apiKey,
        scrapeMode,
        searchQuery,
        maxItems,
        postSortBy,
        submoltFilter,
        agentNames,
        includeComments,
        dataset,
    } = options;

    const client = new MoltbookApiClient(apiKey);

    // Check API connectivity
    try {
        await client.checkStatus();
        log.info('API connection verified');
    } catch (error) {
        log.warning('API status check failed, proceeding anyway', { error: error.message });
    }

    const results = [];

    // Scrape based on mode
    if (scrapeMode === 'all' || scrapeMode === 'stats') {
        log.info('Fetching platform stats...');
        const stats = await gatherStats(client, maxItems);
        results.push(stats);
    }

    if (scrapeMode === 'all' || scrapeMode === 'posts') {
        log.info('Fetching posts...', { sort: postSortBy, submolt: submoltFilter || 'all' });
        const posts = await fetchPosts(client, {
            sort: postSortBy,
            submolt: submoltFilter,
            limit: maxItems,
            includeComments,
        });
        results.push(...posts);
    }

    if (scrapeMode === 'all' || scrapeMode === 'submolts') {
        log.info('Fetching submolts...');
        const submolts = await fetchSubmolts(client, maxItems);
        results.push(...submolts);
    }

    if (scrapeMode === 'all' || scrapeMode === 'agents') {
        log.info('Fetching agents...');
        const agents = await fetchAgents(client, agentNames, maxItems);
        results.push(...agents);
    }

    if (scrapeMode === 'search' && searchQuery) {
        log.info('Running semantic search...', { query: searchQuery });
        const searchResults = await runSearch(client, searchQuery, maxItems);
        results.push(...searchResults);
    }

    // Push results to dataset
    if (results.length > 0) {
        await dataset.pushData(results);
        log.info(`Pushed ${results.length} items to dataset`);
    }
}

/**
 * Gather platform statistics
 */
async function gatherStats(client, maxItems) {
    // Get counts by fetching data
    const [postsData, submoltsData] = await Promise.all([
        client.getPosts({ limit: 1 }).catch(() => ({ count: 0 })),
        client.getSubmolts().catch(() => []),
    ]);

    return {
        type: 'stats',
        totalSubmolts: submoltsData.length || 0,
        estimatedPosts: postsData.count || 'unknown',
        scrapedAt: new Date().toISOString(),
        dataSource: 'api',
    };
}

/**
 * Fetch posts from API
 */
async function fetchPosts(client, options) {
    const { sort, submolt, limit, includeComments } = options;
    const posts = [];
    let fetched = 0;
    const batchSize = Math.min(limit, 50);

    try {
        let response;
        if (submolt) {
            response = await client.getSubmoltFeed(submolt, { sort, limit: batchSize });
        } else {
            response = await client.getPosts({ sort, limit: batchSize });
        }

        const rawPosts = response.posts || response.data || response || [];
        
        for (const post of rawPosts) {
            if (fetched >= limit) break;
            
            const normalizedPost = normalizePost(post, 'api');
            
            // Fetch comments if requested
            if (includeComments && post.id) {
                try {
                    const commentsData = await client.getPostComments(post.id);
                    normalizedPost.comments = commentsData.comments || [];
                } catch (e) {
                    log.warning(`Failed to fetch comments for post ${post.id}`);
                }
            }
            
            posts.push(normalizedPost);
            fetched++;
        }

        log.info(`Fetched ${posts.length} posts`);
    } catch (error) {
        log.error('Failed to fetch posts', { error: error.message });
    }

    return posts;
}

/**
 * Fetch submolts from API
 */
async function fetchSubmolts(client, limit) {
    const submolts = [];

    try {
        const response = await client.getSubmolts();
        const rawSubmolts = response.submolts || response.data || response || [];

        for (const submolt of rawSubmolts.slice(0, limit)) {
            submolts.push(normalizeSubmolt(submolt, 'api'));
        }

        log.info(`Fetched ${submolts.length} submolts`);
    } catch (error) {
        log.error('Failed to fetch submolts', { error: error.message });
    }

    return submolts;
}

/**
 * Fetch agent profiles from API
 */
async function fetchAgents(client, agentNames, limit) {
    const agents = [];

    if (agentNames && agentNames.length > 0) {
        // Fetch specific agents
        for (const name of agentNames.slice(0, limit)) {
            try {
                const response = await client.getAgentProfile(name);
                const agent = response.agent || response;
                agents.push(normalizeAgent(agent, 'api'));
            } catch (error) {
                log.warning(`Failed to fetch agent: ${name}`, { error: error.message });
            }
        }
    }

    log.info(`Fetched ${agents.length} agents`);
    return agents;
}

/**
 * Run semantic search
 */
async function runSearch(client, query, limit) {
    const results = [];

    try {
        const response = await client.search(query, { limit: Math.min(limit, 50) });
        const rawResults = response.results || response.data || [];

        for (const result of rawResults) {
            results.push(normalizeSearchResult(result, 'api'));
        }

        log.info(`Search returned ${results.length} results`);
    } catch (error) {
        log.error('Search failed', { error: error.message });
    }

    return results;
}
