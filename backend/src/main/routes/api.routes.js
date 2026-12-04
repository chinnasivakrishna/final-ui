const express = require('express');
const router = express.Router();
const uiLayoutRoutes = require('./uiLayout.routes');
const uiLayoutController = require('../controllers/uiLayout.controller');
const catalogRoutes = require('./catalog.routes');
const customerRoutes = require('./customer.routes');
const contactController = require('../controllers/contact.controller');
const seoController = require('../controllers/seo.controller');

// Public SEO metadata lookup
router.get('/seo', (req, res) => seoController.getSeoByRoute(req, res));
router.get('/public/seo', (req, res) => seoController.getSeoByRoute(req, res));

// Public Contact & Careers Application endpoints
router.post('/contact', (req, res) => contactController.submitContact(req, res));
router.post('/public/contact', (req, res) => contactController.submitContact(req, res));
router.post('/careers/apply', (req, res) => contactController.submitJobApplication(req, res));
router.post('/public/careers/apply', (req, res) => contactController.submitJobApplication(req, res));
router.post('/careers/upload-resume', (req, res) => contactController.uploadResume(req, res));
router.post('/public/careers/upload-resume', (req, res) => contactController.uploadResume(req, res));

// Customer auth, profile, cart, wishlist, and recently viewed
router.use('/', customerRoutes);

// Direct public UI layout routes (supporting both formats: /ui-layouts and /public/ui-layouts)
router.use('/ui-layouts', uiLayoutRoutes);
router.get('/public/ui-layouts/page/:pageSlug', (req, res) => uiLayoutController.getPublishedPageConfig(req, res));
router.get('/public/ui-layouts/page', (req, res) => uiLayoutController.getPublishedPageConfig(req, res));

// Dynamic catalog, products, categories, catalogs, and explore spaces routes
router.use('/', catalogRoutes);

module.exports = router;

