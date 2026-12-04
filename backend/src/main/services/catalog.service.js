const catalogQueries = require('../queries/catalog.queries');
const config = require('../../config');
const logger = require('../../utils/logger');

function safeJsonParse(val, fallback = null) {
  if (!val) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function normalizeFeaturesList(raw) {
  const parsed = safeJsonParse(raw, []);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.data)) {
    return parsed.data.map((item) =>
      typeof item === 'string' ? item : `${item.key || item.label || ''}: ${item.value || ''}`.trim()
    ).filter(Boolean);
  }
  return [];
}

function normalizeSpecsList(raw) {
  const parsed = safeJsonParse(raw, []);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.data)) {
    return parsed.data.map((item) =>
      typeof item === 'string' ? { label: 'Specification', value: item } : { label: item.key || item.label || 'Specification', value: item.value || '' }
    );
  }
  return [];
}

function normalizeKitsList(raw) {
  const parsed = safeJsonParse(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((k, idx) => {
      if (typeof k === 'string') {
        return { kitId: `kit-${idx + 1}`, kitName: k.trim(), kitDisplay: '' };
      }
      if (k && typeof k === 'object') {
        return {
          kitId: k.kitId || k.id || `kit-${idx + 1}`,
          kitName: k.kitName || k.name || k.title || '',
          kitDisplay: k.kitDisplay || k.image_url || k.image || '',
          description: k.description || '',
        };
      }
      return null;
    })
    .filter((k) => k && k.kitName);
}

function formatProductVariants(dbVariants = [], infoVariants = []) {
  if (Array.isArray(dbVariants) && dbVariants.length > 0) {
    return dbVariants.map((v) => ({
      id: v.id,
      code: v.code || '',
      name: v.name || '',
      colour: v.colour || '',
      color: v.colour || v.name || '',
      price: v.price ? `₹${v.price}` : '',
      sku: v.sku || '',
      image: v.image || '',
    }));
  }
  if (Array.isArray(infoVariants) && infoVariants.length > 0) {
    return infoVariants.map((v, i) => ({
      id: i + 1,
      code: v.sku || '',
      name: v.name || v.colour || v.color || '',
      color: v.colour || v.color || v.name || '',
      price: '',
      sku: v.sku || '',
      image: '',
    }));
  }
  return [];
}

class CatalogService {
  async getCategories(orgCode = config.orgCode) {
    try {
      const allRows = await catalogQueries.getCategories(orgCode);

      if (!allRows || allRows.length === 0) {
        return { success: true, count: 0, categories: [] };
      }

      let mainCats = allRows.filter((c) => c.type === 'cat' || Number(c.parent_id) === 0);
      if (mainCats.length === 0) {
        mainCats = allRows.filter((c) => Number(c.parent_id) === 0);
      }

      const formatted = mainCats.map((cat) => {
        const subcategories = allRows
          .filter((sc) => sc.type === 'sc' && Number(sc.parent_id) === Number(cat.id))
          .map((sc) => {
            const items = allRows
              .filter((s2) => s2.type === 's2c' && Number(s2.parent_id) === Number(sc.id))
              .map((s2) => ({
                id: s2.id,
                name: s2.name || s2.title || s2.category || '',
                title: s2.title || s2.name || s2.category || '',
                description: s2.description || '',
                image: s2.image || s2.img || '',
                catalogId: s2.catalog_id || null,
                url: `/product-list?catId=${s2.id}`,
              }));

            return {
              id: sc.id,
              name: sc.name || sc.title || sc.category || '',
              title: sc.title || sc.name || sc.category || '',
              description: sc.description || '',
              image: sc.image || sc.img || '',
              catalogId: sc.catalog_id || null,
              url: `/product-list?catId=${sc.id}`,
              items,
            };
          });

        return {
          id: cat.id,
          name: cat.name || cat.title || cat.category || '',
          title: cat.title || cat.name || cat.category || '',
          description: cat.description || '',
          image: cat.image || cat.img || '',
          catalogId: cat.catalog_id || null,
          url: `/product-list?catId=${cat.id}`,
          subcategories,
        };
      });

      return {
        success: true,
        count: formatted.length,
        categories: formatted,
      };
    } catch (e) {
      logger.error('CatalogService.getCategories error:', e.message);
      return { success: false, message: e.message, count: 0, categories: [] };
    }
  }

  async getSubcategories(catId = null, orgCode = config.orgCode) {
    try {
      const rows = await catalogQueries.getSubcategories(catId, orgCode);
      const subcategories = rows.map((r) => ({
        id: r.id,
        catId: r.cat_id,
        name: r.name || r.title || r.category || '',
        title: r.title || r.name || r.category || '',
        type: r.type,
        image: r.image || r.img || '',
      }));
      return {
        success: true,
        count: subcategories.length,
        subcategories,
      };
    } catch (e) {
      logger.error('CatalogService.getSubcategories error:', e.message);
      return { success: false, message: e.message, subcategories: [] };
    }
  }

  async getProducts(params = {}) {
    try {
      const rows = await catalogQueries.getProducts(params);
      const variantRows = await catalogQueries.getVariantsByProductIds(rows.map((p) => p.id));
      const variantsByPdtId = new Map();
      for (const v of variantRows) {
        const pid = Number(v.pdt_id);
        if (!variantsByPdtId.has(pid)) variantsByPdtId.set(pid, []);
        variantsByPdtId.get(pid).push(v);
      }

      const products = rows.map((p) => {
        const features = normalizeFeaturesList(p.features);
        const specs = normalizeSpecsList(p.specs);
        const infoVariants = safeJsonParse(p.info_variants, []);
        const kits = normalizeKitsList(p.kits);
        const colours = safeJsonParse(p.colours || p.product_colours, []);
        const dbVariants = variantsByPdtId.get(Number(p.id)) || [];
        return {
          id: p.id,
          code: p.code || String(p.id),
          name: p.name || '',
          fullname: p.name || '',
          brand: p.brand || p.product_brand || '',
          defaultColour: p.default_colour || p.product_default_colour || '',
          colours: Array.isArray(colours) ? colours : [],
          kits,
          categoryId: p.category_id,
          category: p.category_name || '',
          subcategory: p.subcategory_name || '',
          subSubcategory: p.sub_subcategory_name || '',
          image: p.image || '',
          price: p.price ? (String(p.price).startsWith('₹') ? p.price : `₹${p.price}`) : '',
          description: p.description || '',
          features,
          specifications: specs,
          variants: formatProductVariants(dbVariants, infoVariants),
          url: `/product-detail?code=${encodeURIComponent(p.code || p.id)}`,
        };
      });

      return {
        success: true,
        total: products.length,
        products,
      };
    } catch (e) {
      logger.error('CatalogService.getProducts error:', e.message);
      return { success: false, message: e.message, total: 0, products: [] };
    }
  }

  async getProductDetail(codeOrId, orgCode = config.orgCode) {
    try {
      const p = await catalogQueries.getProductByCodeOrId(codeOrId, orgCode);
      if (!p) {
        return { success: false, message: `Product not found for: ${codeOrId}`, product: null };
      }

      const dbVariants = await catalogQueries.getProductVariants(p.id);
      const features = normalizeFeaturesList(p.features);
      const specs = normalizeSpecsList(p.specs);
      const additionalImages = safeJsonParse(p.pdt_imgs, []);
      const infoVariants = safeJsonParse(p.info_variants, []);
      const kits = normalizeKitsList(p.kits);
      const colours = safeJsonParse(p.colours || p.product_colours, []);
      const addlFeatures = safeJsonParse(p.addl_features, null);
      const uspList = normalizeFeaturesList(addlFeatures || p.addl_features);

      const images = [];
      if (p.image) images.push(p.image);
      if (Array.isArray(additionalImages)) {
        for (const img of additionalImages) {
          if (img && !images.includes(img)) images.push(img);
        }
      }

      const finalVariants = formatProductVariants(dbVariants, infoVariants);

      return {
        success: true,
        product: {
          id: p.id,
          code: p.code || '',
          name: p.name || '',
          fullname: p.name || '',
          brand: p.brand || p.product_brand || '',
          defaultColour: p.default_colour || p.product_default_colour || '',
          colours: Array.isArray(colours) ? colours : [],
          kits,
          categoryId: p.category_id,
          rootCategoryId: p.root_category_id || p.category_id,
          subcategoryId: p.subcategory_id || null,
          subSubcategoryId: p.sub_subcategory_id || null,
          subId: p.sub_id || p.subcategory_id || null,
          category: p.category_name || '',
          subcategory: p.subcategory_name || '',
          subSubcategory: p.sub_subcategory_name || '',
          description: p.description || '',
          price: p.price ? (String(p.price).startsWith('₹') ? p.price : `₹${p.price}`) : '',
          images,
          image: images[0] || p.image || '',
          features,
          specifications: specs,
          addlFeatures,
          acces: p.acces || '',
          relatedPdts: p.related_pdts || '',
          usp: uspList,
          applications: Array.isArray(p.applications)
            ? p.applications
            : (safeJsonParse(p.applications, p.applications ? [p.applications] : (p.description ? [p.description] : []))),
          variants: finalVariants,
        },
      };
    } catch (e) {
      logger.error('CatalogService.getProductDetail error:', e.message);
      return { success: false, message: e.message, product: null };
    }
  }

  async getCatalogs(category = null, orgCode = config.orgCode) {
    try {
      const rows = await catalogQueries.getCatalogs(category, orgCode);
      const parsePageGroups = (raw) => {
        if (Array.isArray(raw)) return raw;
        if (typeof raw === 'string' && raw.trim()) {
          try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
          } catch (_) {
            return [];
          }
        }
        return [];
      };

      return {
        success: true,
        count: rows.length,
        catalogs: rows.map((r) => {
          const pageGroups = parsePageGroups(r.page_groups);
          const totalSpreadPages = pageGroups.length > 0 ? pageGroups.length * 2 : (r.image_1 || r.image_2 ? 2 : 0);
          return {
            id: r.id,
            title: r.title || '',
            name: r.title || '',
            category: r.category || '',
            image: r.image || '',
            thumbnail_img: r.image || '',
            downloadUrl: r.downloadUrl || r.file_url || '',
            file_url: r.file_url || r.downloadUrl || '',
            downloadUrlPriced: r.downloadUrlPriced || r.file_url_priced || '',
            file_url_priced: r.file_url_priced || r.downloadUrlPriced || '',
            publish_year: r.publish_year || '',
            edition: r.publish_year ? String(r.publish_year) : '',
            product_page_thumbnail: r.product_page_thumbnail || '',
            page_name: r.page_name || '',
            image_1: r.image_1 || '',
            image_2: r.image_2 || '',
            page_groups: pageGroups,
            pages: totalSpreadPages > 0 ? `${totalSpreadPages} Pages` : '',
            pageCount: totalSpreadPages,
            synced_at: r.synced_at || null,
          };
        }),
      };
    } catch (e) {
      logger.error('CatalogService.getCatalogs error:', e.message);
      return { success: false, message: e.message, count: 0, catalogs: [] };
    }
  }

  async getSpaces(orgCode = config.orgCode) {
    try {
      const rows = await catalogQueries.getSpaces(orgCode);
      const spaces = [];

      for (const sp of rows) {
        const hotspots = await catalogQueries.getSpaceHotspots(sp.id);
        const pts = hotspots.map((h) => {
          const specs = safeJsonParse(h.product_specs, []);
          const features = safeJsonParse(h.product_features, []);
          const variants = safeJsonParse(h.product_variants, []);
          const hasProductInfo = Boolean(h.product_name || h.c || h.label);
          return {
            id: h.id,
            c: h.c,
            x: Number(h.x) || 0,
            y: Number(h.y) || 0,
            label: h.label || h.product_name || h.c || '',
            product: hasProductInfo ? {
              c: h.c,
              name: h.product_name || h.label || h.c || '',
              label: h.label || h.product_name || h.c || '',
              img: h.product_img || '',
              d: h.product_desc || '',
              description: h.product_desc || '',
              price: h.product_price ? `₹${h.product_price}` : '',
              features: Array.isArray(features) ? features : [],
              s: Array.isArray(specs) ? specs : [],
              specifications: Array.isArray(specs) ? specs : [],
              variants: Array.isArray(variants) ? variants : [],
            } : null,
          };
        });

        spaces.push({
          id: sp.id,
          name: sp.name || sp.title || '',
          title: sp.title || sp.name || '',
          description: sp.description || '',
          img: sp.img || sp.image || '',
          image: sp.img || sp.image || '',
          sort_order: sp.sort_order,
          pts,
          hotspots: pts,
        });
      }

      return {
        success: true,
        count: spaces.length,
        spaces,
      };
    } catch (e) {
      logger.error('CatalogService.getSpaces error:', e.message);
      return { success: false, message: e.message, count: 0, spaces: [] };
    }
  }

  async saveSpace(spaceData, orgCode = config.orgCode) {
    try {
      const spaceId = await catalogQueries.saveSpace(spaceData, orgCode);
      return { success: true, spaceId, message: 'Space saved successfully' };
    } catch (e) {
      logger.error('CatalogService.saveSpace error:', e.message);
      return { success: false, message: e.message };
    }
  }

  async deleteSpace(spaceId) {
    try {
      await catalogQueries.deleteSpace(spaceId);
      return { success: true, message: 'Space deleted successfully' };
    } catch (e) {
      logger.error('CatalogService.deleteSpace error:', e.message);
      return { success: false, message: e.message };
    }
  }

  async getVideos(orgCode = config.orgCode) {
    try {
      const rows = await catalogQueries.getVideos(orgCode);
      const videos = (rows || []).map((v) => ({
        id: v.id,
        title: v.title || '',
        subtitle: v.subtitle || '',
        category: v.category || 'products',
        subCategory: v.sub_category || '',
        sub_category: v.sub_category || '',
        year: v.year || '',
        duration: v.duration || '',
        description: v.description || '',
        thumbnail: v.thumbnail_img || '',
        thumbnail_img: v.thumbnail_img || '',
        videoUrl: v.video_url || '',
        video_url: v.video_url || '',
        featuredType: v.featured_type || 'none',
        featured_type: v.featured_type || 'none',
        tag: v.featured_tag || String(v.category || 'VIDEOS').toUpperCase(),
      }));
      return { success: true, count: videos.length, videos };
    } catch (e) {
      logger.error('CatalogService.getVideos error:', e.message);
      return { success: true, count: 0, videos: [] };
    }
  }

  async getCareers(orgCode = config.orgCode) {
    const toList = (val) => {
      if (Array.isArray(val)) return val.map((x) => String(x).trim()).filter(Boolean);
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (!trimmed) return [];
        if (trimmed.startsWith('[')) {
          try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) return parsed.map((x) => String(x).trim()).filter(Boolean);
          } catch (_) { /* fallback to line split */ }
        }
        return trimmed
          .split(/\r?\n/)
          .map((s) => s.replace(/^[-•▶*]\s*/, '').trim())
          .filter(Boolean);
      }
      return [];
    };

    try {
      const rows = await catalogQueries.getCareers(orgCode);
      const careers = (rows || []).map((c) => ({
        id: c.id,
        title: c.title || '',
        department: c.department || '',
        location: c.location || '',
        employmentType: c.employment_type || '',
        employment_type: c.employment_type || '',
        description: c.description || '',
        requirements: c.requirements || '',
        jobDescriptions: toList(c.description),
        requiredSkills: toList(c.requirements),
        applyLink: c.apply_link || '',
        syncedAt: c.synced_at || null,
      }));
      return { success: true, count: careers.length, careers };
    } catch (e) {
      logger.error('CatalogService.getCareers error:', e.message);
      return { success: false, message: e.message, count: 0, careers: [] };
    }
  }

  async getSiteSettings() {
    try {
      const raw = await catalogQueries.getSiteSettings();
      const valid = ['logged_in', 'hidden', 'all'];
      const priceVisibility = valid.includes(raw.price_visibility) ? raw.price_visibility : 'logged_in';
      return {
        success: true,
        settings: {
          priceVisibility,
        },
      };
    } catch (e) {
      logger.error('CatalogService.getSiteSettings error:', e.message);
      return { success: true, settings: { priceVisibility: 'logged_in' } };
    }
  }

  _formatBlogRow(b) {
    let parsed = {};
    if (b.post_content && typeof b.post_content === 'string' && b.post_content.trim().startsWith('{')) {
      try {
        parsed = JSON.parse(b.post_content);
      } catch (_) {}
    }

    const toArr = (v) => {
      if (Array.isArray(v)) return v.filter(Boolean);
      if (typeof v === 'string' && v.trim()) {
        if (v.trim().startsWith('[')) {
          try {
            const p = JSON.parse(v);
            if (Array.isArray(p)) return p.filter(Boolean);
          } catch (_) {}
        }
        return v.split(',').map((s) => s.trim()).filter(Boolean);
      }
      return [];
    };

    const rawDate = parsed.date_month_year || parsed.publish_date || b.created_at;
    let formattedDate = '';
    if (parsed.date_month_year) {
      formattedDate = String(parsed.date_month_year);
    } else if (rawDate) {
      const d = new Date(rawDate);
      if (!Number.isNaN(d.getTime())) {
        formattedDate = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      }
    }

    let formattedUpdatedDate = '';
    const rawUpdated = parsed.last_updated_date || parsed.updated_at || b.synced_at || b.updated_at || b.created_at;
    if (parsed.last_updated_date) {
      const d = new Date(parsed.last_updated_date);
      formattedUpdatedDate = Number.isNaN(d.getTime())
        ? String(parsed.last_updated_date)
        : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } else if (rawUpdated) {
      const d = new Date(rawUpdated);
      if (!Number.isNaN(d.getTime())) {
        formattedUpdatedDate = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      }
    }

    const fallbackSlug = String(b.title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');

    const category = parsed.blog_category || b.highlighter || 'Architectural Insights';
    const subCategory = parsed.sub_category || parsed.subCategory || '';
    const mainImage = b.primary_image || parsed.featured_image || parsed.main_image || parsed.primary_image || '';
    const blogInfo = parsed.blog_content || parsed.blog_info || (!b.post_content?.trim().startsWith('{') ? b.post_content : '') || '';

    return {
      id: b.id,
      blogId: parsed.blog_id || `blog-${b.id}`,
      category,
      subCategory,
      sub_category: subCategory,
      title: b.title || '',
      urlSlug: parsed.url_slug || fallbackSlug,
      url_slug: parsed.url_slug || fallbackSlug,
      description: b.description || parsed.blog_description || parsed.description || '',
      blog_description: parsed.blog_description || b.description || '',
      authorName: parsed.author_name || b.written_by || 'TAITON Team',
      authorRole: parsed.author_role || '',
      authorBio: parsed.author_bio || '',
      authorImage: parsed.author_image || '',
      dateMonthYear: formattedDate,
      date: formattedDate,
      readingTime: parsed.reading_time || '5 min read',
      status: b.status || 'live',
      relatedTeam: toArr(parsed.related_team || parsed.relatedTeam),
      mainImage,
      image: mainImage,
      gallery: toArr(parsed.gallery),
      awardCertificateImage: parsed.award_certificate_image || '',
      eventThumbnail: parsed.event_thumbnail || '',
      introduction: parsed.introduction || '',
      productsUsed: toArr(parsed.products_used || parsed.productsUsed || parsed.related_products),
      finishesUsed: toArr(parsed.finishes_used || parsed.finishesUsed),
      applications: Array.isArray(parsed.applications) ? parsed.applications : toArr(parsed.applications),
      blogInfo,
      blog_content: blogInfo,
      quoteText: parsed.quote_text || '',
      faqs: Array.isArray(parsed.faq_section) ? parsed.faq_section : [],
      lastUpdatedDate: formattedUpdatedDate,
      imageAltText: parsed.image_alt_text || b.title || '',
    };
  }

  async getBlogs(orgCode = config.orgCode, filters = {}) {
    try {
      const rows = await catalogQueries.getBlogs(orgCode, filters);
      const blogs = (rows || []).map((b) => this._formatBlogRow(b));
      return { success: true, count: blogs.length, blogs };
    } catch (e) {
      logger.error('CatalogService.getBlogs error:', e.message);
      return { success: false, message: e.message, count: 0, blogs: [] };
    }
  }

  async getBlogDetail(idOrSlug, orgCode = config.orgCode) {
    try {
      const row = await catalogQueries.getBlogByIdOrSlug(idOrSlug, orgCode);
      if (!row) {
        return { success: false, message: 'Blog not found', blog: null };
      }
      return { success: true, blog: this._formatBlogRow(row) };
    } catch (e) {
      logger.error('CatalogService.getBlogDetail error:', e.message);
      return { success: false, message: e.message, blog: null };
    }
  }
}

module.exports = new CatalogService();
