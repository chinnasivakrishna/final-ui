const uiLayoutQueries = require('../queries/uiLayout.queries');
const catalogService = require('./catalog.service');
const { pool } = require('../../resources/connection');
const config = require('../../config');
const logger = require('../../utils/logger');

class UiLayoutService {
  /**
   * Retrieve published component configurations for a page
   */
  async getPublishedPageConfig(orgCode = config.orgCode, pageSlug = 'home') {
    const cleanOrg = orgCode;
    const pageRouteId = await uiLayoutQueries.getPageRouteId(pageSlug);

    const rows = await uiLayoutQueries.getPublishedPageConfig(cleanOrg, pageRouteId);

    const components = {};
    for (const r of rows) {
      if (components[r.component_key]) continue;
      let parsed = null;
      try {
        parsed = typeof r.content_json === 'string' ? JSON.parse(r.content_json) : r.content_json;
      } catch (e) {
        logger.warn(`Failed to parse JSON content for component ${r.component_key}:`, e.message);
      }

      if (r.component_key === 'featured-videos' && parsed && typeof parsed === 'object') {
        try {
          const ids = [
            ...(parsed.mainVideoId ? [Number(parsed.mainVideoId)] : []),
            ...(Array.isArray(parsed.subVideoIds) ? parsed.subVideoIds.map(Number) : []),
          ].filter(Boolean);

          if (ids.length > 0) {
            const placeholders = ids.map(() => '?').join(',');
            const [vidRows] = await pool.query(
              `SELECT id, title, subtitle, category, sub_category, year, duration, description, thumbnail_img, video_url, view, status
               FROM tb_web_videos
               WHERE id IN (${placeholders}) AND status != 'deleted'`,
              ids
            );
            const map = new Map(vidRows.map((v) => [Number(v.id), {
              id: v.id,
              title: v.title,
              subtitle: v.subtitle || v.description || '',
              description: v.description || '',
              category: v.category || 'products',
              sub_category: v.sub_category || '',
              tag: String(v.category || 'FEATURED').toUpperCase(),
              year: v.year || String(new Date().getFullYear()),
              duration: v.duration || '',
              thumbnail: v.thumbnail_img || '',
              thumbnail_img: v.thumbnail_img || '',
              videoUrl: v.video_url || '',
              video_url: v.video_url || '',
            }]));

            if (parsed.mainVideoId && map.has(Number(parsed.mainVideoId))) {
              const mv = map.get(Number(parsed.mainVideoId));
              parsed.mainVideo = {
                ...mv,
                tag: parsed.mainVideo?.tag || mv.tag,
                subtitle: parsed.mainVideo?.subtitle || mv.subtitle,
              };
            }
            if (Array.isArray(parsed.subVideoIds) && parsed.subVideoIds.length > 0) {
              parsed.subVideos = parsed.subVideoIds
                .map((sid) => map.get(Number(sid)) || (Array.isArray(parsed.subVideos) ? parsed.subVideos.find((x) => Number(x.id) === Number(sid)) : null))
                .filter(Boolean);
            }
          }
        } catch (e) {
          logger.warn('Could not hydrate featured-videos:', e.message);
        }
      }

      if (r.component_key === 'blogs-page-hero' && parsed && typeof parsed === 'object') {
        try {
          if (parsed.featuredBlogId) {
            const detailRes = await catalogService.getBlogDetail(parsed.featuredBlogId, cleanOrg);
            if (detailRes?.blog) {
              parsed.featuredBlog = detailRes.blog;
            }
          }
        } catch (e) {
          logger.warn('Could not hydrate blogs-page-hero:', e.message);
        }
      }

      if (
        (r.component_key === 'awards-and-achievements' || r.component_key === 'exhibitions-and-events') &&
        parsed &&
        typeof parsed === 'object'
      ) {
        const formatHydratedBlog = (b) => ({
          id: b.id,
          title: b.title,
          author: b.authorName,
          written_by: b.authorName,
          category: b.category,
          subCategory: b.subCategory,
          image: b.eventThumbnail || b.awardCertificateImage || b.mainImage,
          mainImage: b.mainImage,
          primary_image: b.mainImage,
          awardCertificateImage: b.awardCertificateImage || '',
          eventThumbnail: b.eventThumbnail || '',
          gallery: Array.isArray(b.gallery) ? b.gallery : [],
          introduction: b.introduction || '',
          description: b.description || b.introduction || '',
          desc: b.description || b.introduction || '',
          dateMonthYear: b.dateMonthYear || '',
          readingTime: b.readingTime || '',
          link: `/blog-detail?id=${b.id}${b.urlSlug ? `&slug=${encodeURIComponent(b.urlSlug)}` : ''}`,
        });

        try {
          if (parsed.featuredBlogId) {
            const featRes = await catalogService.getBlogDetail(Number(parsed.featuredBlogId), cleanOrg);
            if (featRes?.blog) {
              parsed.featuredBlog = formatHydratedBlog(featRes.blog);
            }
          }

          const selectedIds = Array.isArray(parsed.selectedBlogIds)
            ? parsed.selectedBlogIds.map(Number).filter(Boolean)
            : (Array.isArray(parsed.blogIds) ? parsed.blogIds.map(Number).filter(Boolean) : []);
          if (selectedIds.length > 0) {
            const hydrated = [];
            for (const bid of selectedIds) {
              const detailRes = await catalogService.getBlogDetail(bid, cleanOrg);
              if (detailRes?.blog) {
                hydrated.push(formatHydratedBlog(detailRes.blog));
              }
            }
            if (hydrated.length > 0) {
              parsed.items = hydrated;
            }
          }
        } catch (e) {
          logger.warn(`Could not hydrate ${r.component_key}:`, e.message);
        }
      }

      components[r.component_key] = {
        componentId: r.component_key,
        componentKey: r.component_key,
        componentName: r.component_label,
        layoutId: r.layout_id,
        layoutName: r.layout_label,
        configuration: parsed,
        contentVersion: r.content_version,
        updatedAt: r.updated_at,
      };
    }

    return {
      success: true,
      page: {
        id: pageRouteId,
        slug: pageSlug,
      },
      components,
    };
  }
}

module.exports = new UiLayoutService();
