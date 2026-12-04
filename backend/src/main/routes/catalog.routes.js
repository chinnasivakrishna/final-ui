const express = require('express');
const router = express.Router();
const catalogController = require('../controllers/catalog.controller');

// Categories & Subcategories
router.get('/categories', (req, res) => catalogController.getCategories(req, res));
router.get('/categories/:id', (req, res) => catalogController.getCategories(req, res));
router.get('/subcategories', (req, res) => catalogController.getSubcategories(req, res));
router.get('/sub-subcategories', (req, res) => catalogController.getSubcategories(req, res));

// Products & Details
router.get('/products', (req, res) => catalogController.getProducts(req, res));
router.get('/products/:idOrCode', (req, res) => catalogController.getProductByIdOrCode(req, res));

// Catalogs / Catalogues
router.get('/catalogs', (req, res) => catalogController.getCatalogs(req, res));
router.get('/catalogues', (req, res) => catalogController.getCatalogs(req, res));

// Videos
router.get('/videos', (req, res) => catalogController.getVideos(req, res));

// Careers
router.get('/careers', (req, res) => catalogController.getCareers(req, res));

// Blogs & Articles
router.get('/blogs', (req, res) => catalogController.getBlogs(req, res));
router.get('/blogs/:id', (req, res) => catalogController.getBlogDetail(req, res));

// Storefront settings (price visibility etc.)
router.get('/settings', (req, res) => catalogController.getSiteSettings(req, res));
router.get('/site-settings', (req, res) => catalogController.getSiteSettings(req, res));

// Explore Spaces
router.get('/spaces', (req, res) => catalogController.getSpaces(req, res));
router.get('/spaces/:id', (req, res) => catalogController.getSpaceById(req, res));
router.post('/spaces', (req, res) => catalogController.saveSpace(req, res));
router.put('/spaces/:id', (req, res) => catalogController.saveSpace(req, res));
router.delete('/spaces/:id', (req, res) => catalogController.deleteSpace(req, res));

module.exports = router;
