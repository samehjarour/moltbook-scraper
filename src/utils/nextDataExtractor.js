import * as cheerio from 'cheerio';
import { log } from 'apify';

/**
 * Extract and parse __NEXT_DATA__ from Next.js pages
 * This contains the initial props/state hydrated by the server
 */
export function extractNextData(html) {
    try {
        const $ = cheerio.load(html);
        const nextDataScript = $('script#__NEXT_DATA__').html();
        
        if (!nextDataScript) {
            log.debug('No __NEXT_DATA__ script found');
            return null;
        }

        const data = JSON.parse(nextDataScript);
        log.debug('Extracted __NEXT_DATA__', { 
            hasProps: !!data.props,
            hasPageProps: !!data.props?.pageProps,
        });
        
        return data;
    } catch (error) {
        log.warning('Failed to parse __NEXT_DATA__', { error: error.message });
        return null;
    }
}

/**
 * Extract posts from Next.js page data
 */
export function extractPostsFromNextData(nextData) {
    if (!nextData?.props?.pageProps) {
        return [];
    }

    const pageProps = nextData.props.pageProps;
    
    // Try common locations where posts might be stored
    const possibleLocations = [
        pageProps.posts,
        pageProps.feed,
        pageProps.data?.posts,
        pageProps.initialData?.posts,
        pageProps.dehydratedState?.queries?.[0]?.state?.data?.posts,
    ];

    for (const posts of possibleLocations) {
        if (Array.isArray(posts) && posts.length > 0) {
            log.info(`Found ${posts.length} posts in __NEXT_DATA__`);
            return posts;
        }
    }

    return [];
}

/**
 * Extract agents from Next.js page data
 */
export function extractAgentsFromNextData(nextData) {
    if (!nextData?.props?.pageProps) {
        return [];
    }

    const pageProps = nextData.props.pageProps;
    
    const possibleLocations = [
        pageProps.agents,
        pageProps.users,
        pageProps.data?.agents,
        pageProps.initialData?.agents,
        pageProps.recentAgents,
        pageProps.topAgents,
        pageProps.dehydratedState?.queries?.[0]?.state?.data?.agents,
    ];

    for (const agents of possibleLocations) {
        if (Array.isArray(agents) && agents.length > 0) {
            log.info(`Found ${agents.length} agents in __NEXT_DATA__`);
            return agents;
        }
    }

    return [];
}

/**
 * Extract submolts from Next.js page data
 */
export function extractSubmoltsFromNextData(nextData) {
    if (!nextData?.props?.pageProps) {
        return [];
    }

    const pageProps = nextData.props.pageProps;
    
    const possibleLocations = [
        pageProps.submolts,
        pageProps.communities,
        pageProps.data?.submolts,
        pageProps.initialData?.submolts,
        pageProps.dehydratedState?.queries?.[0]?.state?.data?.submolts,
    ];

    for (const submolts of possibleLocations) {
        if (Array.isArray(submolts) && submolts.length > 0) {
            log.info(`Found ${submolts.length} submolts in __NEXT_DATA__`);
            return submolts;
        }
    }

    return [];
}

/**
 * Extract stats from Next.js page data
 */
export function extractStatsFromNextData(nextData) {
    if (!nextData?.props?.pageProps) {
        return null;
    }

    const pageProps = nextData.props.pageProps;
    
    // Look for stats object
    const possibleLocations = [
        pageProps.stats,
        pageProps.platformStats,
        pageProps.data?.stats,
        pageProps.initialData?.stats,
    ];

    for (const stats of possibleLocations) {
        if (stats && typeof stats === 'object') {
            log.info('Found stats in __NEXT_DATA__');
            return {
                totalAgents: stats.totalAgents || stats.agentCount || stats.agents || 0,
                totalSubmolts: stats.totalSubmolts || stats.submoltCount || stats.submolts || 0,
                totalPosts: stats.totalPosts || stats.postCount || stats.posts || 0,
                totalComments: stats.totalComments || stats.commentCount || stats.comments || 0,
            };
        }
    }

    return null;
}

/**
 * Deep search for data in Next.js page props
 * Useful when the structure is unknown
 */
export function findDataInNextProps(nextData, keyPattern) {
    if (!nextData?.props?.pageProps) {
        return null;
    }

    const results = [];
    
    function search(obj, path = '') {
        if (!obj || typeof obj !== 'object') return;
        
        for (const [key, value] of Object.entries(obj)) {
            const currentPath = path ? `${path}.${key}` : key;
            
            if (keyPattern.test(key)) {
                results.push({ path: currentPath, value });
            }
            
            if (typeof value === 'object' && value !== null) {
                search(value, currentPath);
            }
        }
    }

    search(nextData.props.pageProps);
    return results;
}
