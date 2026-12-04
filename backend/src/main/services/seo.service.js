const { pool } = require('../../resources/connection');
const catalogService = require('./catalog.service');
const logger = require('../../utils/logger');

const ROUTE_ALIASES = {
  '/index': '/',
  '/home': '/',
  '/about': '/about-us',
  '/operations': '/operations-logistics',
  '/catalogue': '/catalogues',
  '/catalogue-viewer': '/catalogue-view',
  '/category': '/product-category',
  '/awards-achievements': '/awards',
  '/exhibitions-events': '/events',
  '/articles': '/blogs',
  '/blogs-preview': '/blogs',
  '/blog-preview': '/blog-detail',
  '/team': '/our-team',
  '/contact': '/contact-us',
};

const DEFAULT_FALLBACK_SEO = {
  title: 'TAITON - Architectural Hardware Solutions',
  description:
    'TAITON Architectural Hardware offers premium glass solutions, automatic doors, digital locks, sliding folding systems, shower cubicles, and innovative space hardware.',
  focusKeywords: 'architectural hardware, glass fittings, sliding systems, digital locks',
  keywords: 'TAITON, floor springs, patch fittings, shower enclosures, automatic doors',
  ogImage: '/Taiton/banners/1.webp',
  ogImageAlt: 'TAITON Architectural Hardware',
  robots: 'index, follow',
  schemaType: 'WebSite',
};

function normalizeRouteCandidates(rawPath = '/') {
  let clean = String(rawPath || '/').split('?')[0].split('#')[0].trim().toLowerCase();
  clean = clean.replace(/\.html$/i, '');
  if (!clean || clean === '/') {
    return ['/', 'home', 'index', '/home', '/index'];
  }
  if (!clean.startsWith('/')) clean = `/${clean}`;
  const trimmed = clean.replace(/\/+$/, '') || '/';
  const alias = ROUTE_ALIASES[trimmed];
  const reverseAliases = Object.entries(ROUTE_ALIASES)
    .filter(([, target]) => target === trimmed)
    .map(([src]) => src);
  const paths = Array.from(new Set([trimmed, alias, ...reverseAliases].filter(Boolean)));
  const candidates = [];
  for (const p of paths) {
    candidates.push(p);
    if (p !== '/') {
      candidates.push(p.replace(/^\/+/, ''));
    }
  }
  return Array.from(new Set(candidates));
}

function toAbsoluteUrl(maybePath, origin) {
  if (!maybePath) return '';
  const val = String(maybePath).trim();
  if (!val) return '';
  if (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('data:')) return val;
  if (!origin) return val.startsWith('/') ? val : `/${val}`;
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}${val.startsWith('/') ? val : `/${val}`}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

class SeoService {
  _orgFilterSql(col = 'org_code') {
    return `(LOWER(${col}) = LOWER(?) OR (LOWER(?) IN ('tait', 'taiton', 'org_taiton') AND LOWER(${col}) IN ('tait', 'taiton', 'org_taiton')))`;
  }

  async _findSeoRow(candidates, orgCode = 'taiton') {
    if (!candidates || candidates.length === 0) return null;
    const placeholders = candidates.map(() => '?').join(', ');
    const [rows] = await pool.query(
      `SELECT id, org_code, route_id, route_ext, title, description, focus_keywords, keywords,
              img, img_alt, related_products, robot, canonical_url, og_title, og_description,
              schema_type, status, view, is_page_seo
       FROM tb_web_seo
       WHERE LOWER(TRIM(route_ext)) IN (${placeholders})
         AND ${this._orgFilterSql('org_code')}
         AND (status IS NULL OR LOWER(status) IN ('live', 'active'))
         AND (view IS NULL OR LOWER(view) != 'hide')
       ORDER BY is_page_seo DESC, id DESC
       LIMIT 1`,
      [...candidates.map((c) => String(c).toLowerCase()), orgCode, orgCode]
    );
    return rows.length > 0 ? rows[0] : null;
  }

  async getSeoForRequest({ route = '/', query = {}, orgCode = 'taiton', origin = '' } = {}) {
    const cleanOrg = orgCode || 'taiton';
    const rawRoute = String(route || '/');
    const [pathOnly, rawQueryStr] = rawRoute.split('?');
    const parsedQuery = { ...query };
    if (rawQueryStr) {
      const usp = new URLSearchParams(rawQueryStr);
      for (const [k, v] of usp.entries()) {
        if (parsedQuery[k] === undefined) parsedQuery[k] = v;
      }
    }

    const candidates = normalizeRouteCandidates(pathOnly);
    const canonicalPath = candidates[0] || '/';

    let row = null;
    let entityFallback = null;

    try {
      // 1. Check entity-specific SEO for deep-link detail pages
      if (canonicalPath === '/blog-detail' && (parsedQuery.id || parsedQuery.slug)) {
        const key = parsedQuery.id || parsedQuery.slug;
        const detail = await catalogService.getBlogDetail(key, cleanOrg);
        if (detail?.blog) {
          const b = detail.blog;
          row = await this._findSeoRow([`blog-${b.id}`, `post-${b.id}`, String(b.id)], cleanOrg);
          entityFallback = {
            title: `${b.title} | TAITON Blogs`,
            description: b.description || b.introduction || DEFAULT_FALLBACK_SEO.description,
            keywords: [b.category, b.subCategory, b.title].filter(Boolean).join(', '),
            img: b.mainImage || b.eventThumbnail || b.awardCertificateImage || DEFAULT_FALLBACK_SEO.ogImage,
            imgAlt: b.imageAltText || b.title,
            ogType: 'article',
            schemaType: 'BlogPosting',
          };
        }
      } else if (canonicalPath === '/product-detail' && parsedQuery.id) {
        row = await this._findSeoRow([`prd-${parsedQuery.id}`, String(parsedQuery.id)], cleanOrg);
        const [pRows] = await pool.query(
          `SELECT p.id, p.product, p.pdt_code, p.primary_img, info.\`desc\`
           FROM tb_pdt_products p
           LEFT JOIN tb_pdt_product_info info ON info.pdt_id = p.id
           WHERE p.id = ? LIMIT 1`,
          [Number(parsedQuery.id)]
        );
        if (pRows.length > 0) {
          const p = pRows[0];
          entityFallback = {
            title: `${p.product}${p.pdt_code ? ` (${p.pdt_code})` : ''} | TAITON`,
            description: p.desc || `${p.product} — TAITON Architectural Hardware`,
            keywords: `${p.product}, ${p.pdt_code || ''}, TAITON architectural hardware`,
            img: p.primary_img || DEFAULT_FALLBACK_SEO.ogImage,
            imgAlt: p.product,
            ogType: 'product',
            schemaType: 'Product',
          };
        }
      } else if (canonicalPath === '/product-category' && parsedQuery.id) {
        row = await this._findSeoRow([`cat-${parsedQuery.id}`, `subcat-${parsedQuery.id}`], cleanOrg);
        const [cRows] = await pool.query(
          `SELECT id, category, description, img, banner_img FROM tb_pdt_categories WHERE id = ? LIMIT 1`,
          [Number(parsedQuery.id)]
        );
        if (cRows.length > 0) {
          const c = cRows[0];
          entityFallback = {
            title: `${c.category} | TAITON Architectural Hardware`,
            description: c.description || `Explore TAITON ${c.category} architectural hardware solutions.`,
            keywords: `${c.category}, architectural hardware, TAITON`,
            img: c.banner_img || c.img || DEFAULT_FALLBACK_SEO.ogImage,
            imgAlt: c.category,
            ogType: 'website',
            schemaType: 'CollectionPage',
          };
        }
      }

      // 2. Fallback to page-level SEO row in tb_web_seo
      if (!row) {
        row = await this._findSeoRow(candidates, cleanOrg);
      }
    } catch (e) {
      logger.warn('SeoService.getSeoForRequest fallback:', e.message);
    }

    const baseOrigin = origin ? origin.replace(/\/+$/, '') : '';
    const fullCurrentUrl = baseOrigin
      ? `${baseOrigin}${pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`}${parsedQuery.id ? `?id=${encodeURIComponent(parsedQuery.id)}` : ''}`
      : canonicalPath;

    const title = row?.title || entityFallback?.title || DEFAULT_FALLBACK_SEO.title;
    const description = row?.description || entityFallback?.description || DEFAULT_FALLBACK_SEO.description;
    const focusKeywords = row?.focus_keywords || DEFAULT_FALLBACK_SEO.focusKeywords;
    const secondaryKeywords = row?.keywords || entityFallback?.keywords || DEFAULT_FALLBACK_SEO.keywords;
    const combinedKeywords = [focusKeywords, secondaryKeywords].filter(Boolean).join(', ');
    const ogTitle = row?.og_title || title;
    const ogDescription = row?.og_description || description;
    const rawImg = row?.img || entityFallback?.img || DEFAULT_FALLBACK_SEO.ogImage;
    const ogImage = toAbsoluteUrl(rawImg, baseOrigin);
    const ogImageAlt = row?.img_alt || entityFallback?.imgAlt || ogTitle;
    const canonicalUrl = row?.canonical_url
      ? (row.canonical_url.startsWith('http') ? row.canonical_url : toAbsoluteUrl(row.canonical_url, baseOrigin))
      : fullCurrentUrl;
    const robots = row?.robot || DEFAULT_FALLBACK_SEO.robots;
    const schemaType = row?.schema_type || entityFallback?.schemaType || 'WebPage';
    const ogType = entityFallback?.ogType || (canonicalPath === '/blogs' ? 'blog' : 'website');

    return {
      matched: Boolean(row || entityFallback),
      route: canonicalPath,
      title,
      description,
      focusKeywords,
      secondaryKeywords,
      keywords: combinedKeywords,
      ogTitle,
      ogDescription,
      ogImage,
      ogImageAlt,
      ogType,
      url: fullCurrentUrl,
      canonicalUrl,
      robots,
      schemaType,
    };
  }

  injectMetaIntoHtml(html, seo) {
    if (!html || !seo) return html;
    const safeTitle = escapeHtml(seo.title);
    const safeDesc = escapeHtml(seo.description);
    const safeKeywords = escapeHtml(seo.keywords);
    const safeOgTitle = escapeHtml(seo.ogTitle);
    const safeOgDesc = escapeHtml(seo.ogDescription);
    const safeOgImg = escapeHtml(seo.ogImage);
    const safeOgImgAlt = escapeHtml(seo.ogImageAlt);
    const safeUrl = escapeHtml(seo.url);
    const safeCanonical = escapeHtml(seo.canonicalUrl || seo.url);
    const safeRobots = escapeHtml(seo.robots);
    const safeOgType = escapeHtml(seo.ogType || 'website');

    const jsonLd = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': seo.schemaType || 'WebPage',
      name: seo.title,
      description: seo.description,
      url: seo.canonicalUrl || seo.url,
      ...(seo.ogImage ? { image: seo.ogImage } : {}),
      publisher: {
        '@type': 'Organization',
        name: 'TAITON Architectural Hardware',
      },
    }).replace(/</g, '\\u003c');

    const seoTags = [
      `<meta name="keywords" content="${safeKeywords}" />`,
      `<meta name="robots" content="${safeRobots}" />`,
      safeCanonical ? `<link rel="canonical" href="${safeCanonical}" />` : '',
      `<meta property="og:site_name" content="TAITON Architectural Hardware" />`,
      `<meta property="og:type" content="${safeOgType}" />`,
      `<meta property="og:title" content="${safeOgTitle}" />`,
      `<meta property="og:description" content="${safeOgDesc}" />`,
      safeUrl ? `<meta property="og:url" content="${safeUrl}" />` : '',
      safeOgImg ? `<meta property="og:image" content="${safeOgImg}" />` : '',
      safeOgImgAlt ? `<meta property="og:image:alt" content="${safeOgImgAlt}" />` : '',
      `<meta name="twitter:card" content="${safeOgImg ? 'summary_large_image' : 'summary'}" />`,
      `<meta name="twitter:title" content="${safeOgTitle}" />`,
      `<meta name="twitter:description" content="${safeOgDesc}" />`,
      safeOgImg ? `<meta name="twitter:image" content="${safeOgImg}" />` : '',
      `<script type="application/ld+json">${jsonLd}</script>`,
    ]
      .filter(Boolean)
      .join('\n  ');

    let updated = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
    if (/<meta\s+name=["']description["'][\s\S]*?>/i.test(updated)) {
      updated = updated.replace(
        /<meta\s+name=["']description["'][\s\S]*?>/i,
        `<meta name="description" content="${safeDesc}" />`
      );
    } else {
      updated = updated.replace(/<\/head>/i, `  <meta name="description" content="${safeDesc}" />\n</head>`);
    }

    updated = updated.replace(/<\/head>/i, `  ${seoTags}\n</head>`);
    return updated;
  }

  async generateSitemapXml(origin = 'https://taiton.in', orgCode = 'taiton') {
    const cleanOrigin = origin.replace(/\/+$/, '');
    const urls = [];
    const seen = new Set();

    const addUrl = (locPath, lastmod = null, priority = '0.7', changefreq = 'weekly') => {
      const normalized = locPath.startsWith('/') ? locPath : `/${locPath}`;
      if (seen.has(normalized)) return;
      seen.add(normalized);
      urls.push({
        loc: `${cleanOrigin}${normalized === '/' ? '/' : normalized}`,
        lastmod: lastmod ? new Date(lastmod).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
        priority,
        changefreq,
      });
    };

    try {
      const [pageRows] = await pool.query(
        `SELECT route_ext, synced_at, robot
         FROM tb_web_seo
         WHERE is_page_seo = 1
           AND ${this._orgFilterSql('org_code')}
           AND (status IS NULL OR LOWER(status) IN ('live', 'active'))
           AND (view IS NULL OR LOWER(view) != 'hide')`,
        [orgCode, orgCode]
      );
      for (const r of pageRows) {
        if (String(r.robot || '').toLowerCase().includes('noindex')) continue;
        const p = r.route_ext || '/';
        addUrl(p, r.synced_at, p === '/' ? '1.0' : '0.8', p === '/' ? 'daily' : 'weekly');
      }

      const [cats] = await pool.query(
        `SELECT id, synced_at FROM tb_pdt_categories
         WHERE ${this._orgFilterSql('org_code')} AND LOWER(status) IN ('live', 'active')`,
        [orgCode, orgCode]
      );
      for (const c of cats) {
        addUrl(`/product-category?id=${c.id}`, c.synced_at, '0.75', 'weekly');
      }

      const [pdts] = await pool.query(
        `SELECT id, synced_at FROM tb_pdt_products
         WHERE ${this._orgFilterSql('org_code')} AND LOWER(status) IN ('live', 'active')`,
        [orgCode, orgCode]
      );
      for (const p of pdts) {
        addUrl(`/product-detail?id=${p.id}`, p.synced_at, '0.8', 'weekly');
      }

      const [blogs] = await pool.query(
        `SELECT id, synced_at FROM tb_web_blogs
         WHERE ${this._orgFilterSql('org_code')} AND LOWER(status) IN ('live', 'active')`,
        [orgCode, orgCode]
      );
      for (const b of blogs) {
        addUrl(`/blog-detail?id=${b.id}`, b.synced_at, '0.7', 'weekly');
      }
    } catch (e) {
      logger.warn('SeoService.generateSitemapXml error:', e.message);
    }

    if (urls.length === 0) {
      addUrl('/', null, '1.0', 'daily');
    }

    const xmlItems = urls
      .map(
        (u) =>
          `  <url>\n    <loc>${escapeHtml(u.loc)}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
      )
      .join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlItems}\n</urlset>`;
  }
}

module.exports = new SeoService();
