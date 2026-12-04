const seoService = require('../services/seo.service');
const logger = require('../../utils/logger');

class SeoController {
  async getSeoByRoute(req, res) {
    try {
      const route = req.query.route || req.query.path || '/';
      const orgCode = req.headers['x-org-code'] || req.query.org_code || 'taiton';
      const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
      const host = req.get('host') || '';
      const origin = host ? `${protocol}://${host}` : '';

      const seo = await seoService.getSeoForRequest({
        route: String(route),
        query: req.query,
        orgCode: String(orgCode),
        origin,
      });

      return res.status(200).json({
        success: true,
        seo,
      });
    } catch (error) {
      logger.error('SeoController.getSeoByRoute error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'Failed to load SEO configuration',
      });
    }
  }
}

module.exports = new SeoController();
