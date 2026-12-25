import type { NextConfig } from "next";

// Bots, die Titel und Meta-Beschreibung im <head> bekommen statt nachgestreamt.
// Standardliste von Next.js plus Googlebot: Bei langsamen Seiten landeten Titel und
// Beschreibung sonst am Ende des HTML, und Google sah sie erst nach dem Rendern.
const HTML_LIMITED_BOTS =
  /Googlebot|[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight/i;

const nextConfig: NextConfig = {
  htmlLimitedBots: HTML_LIMITED_BOTS,
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  outputFileTracingIncludes: {
    "/api/crm/**/*": ["./node_modules/@sparticuz/chromium/bin/**/*"],
  },
  async redirects() {
    return [
      // Alte Kopie ohne Umlaut – die kanonische Seite ist /entrümpelung.
      {
        source: "/entruempelung",
        destination: "/entr%C3%BCmpelung",
        permanent: true,
      },
    ];
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        hostname: 'firebasestorage.googleapis.com',
      },
    ],
  },
};

export default nextConfig;
