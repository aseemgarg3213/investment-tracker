import Parser from 'rss-parser';

// Credible Indian business/markets sources only. Add/remove here.
export const FEEDS = [
  { name: 'ET Markets', url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms' },
  { name: 'ET Stocks', url: 'https://economictimes.indiatimes.com/markets/stocks/rssfeeds/2146842.cms' },
  { name: 'ET Top Stories', url: 'https://economictimes.indiatimes.com/rssfeedstopstories.cms' },
  { name: 'Moneycontrol', url: 'https://www.moneycontrol.com/rss/MCtopnews.xml' },
  { name: 'Moneycontrol Business', url: 'https://www.moneycontrol.com/rss/business.xml' },
  { name: 'Livemint Markets', url: 'https://www.livemint.com/rss/markets' },
  { name: 'Livemint Money', url: 'https://www.livemint.com/rss/money' },
  { name: 'Hindu BusinessLine', url: 'https://www.thehindubusinessline.com/markets/feeder/default.rss' },
  { name: 'CNBC TV18 Markets', url: 'https://www.cnbctv18.com/commonfeeds/v1/cne/rss/market.xml' },
];

const parser = new Parser({
  timeout: 15000,
  headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LocalInvestDashboard/1.0)' },
});

// Fetch all feeds in parallel. Never throws; failed feeds are reported in `errors`.
export async function fetchAllFeeds() {
  const items = [];
  const errors = [];
  const okSources = [];
  await Promise.all(
    FEEDS.map(async (feed) => {
      try {
        const parsed = await parser.parseURL(feed.url);
        okSources.push(feed.name);
        for (const it of parsed.items || []) {
          items.push({
            source: feed.name,
            title: (it.title || '').trim(),
            link: it.link || it.guid || '',
            snippet: (it.contentSnippet || it.content || '').trim().slice(0, 300),
            pubDate: it.isoDate || it.pubDate || null,
          });
        }
      } catch (e) {
        errors.push({ source: feed.name, error: e.message });
      }
    })
  );
  return { items, errors, sources: okSources };
}
