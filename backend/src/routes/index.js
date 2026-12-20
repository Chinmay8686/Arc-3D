const express = require('express');
const multer = require('multer');
const env = require('../config/env');
const authenticate = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');
const authController = require('../controllers/authController');
const projectController = require('../controllers/projectController');
const adminController = require('../controllers/adminController');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxFileSizeMb * 1024 * 1024 },
});

// Auth
router.post('/auth/register', authController.register);
router.post('/auth/login', authController.login);
router.get('/auth/me', authenticate, authController.me);

// Developers & Packages
router.get('/developers', authenticate, projectController.listDevelopers);
router.get('/packages', authenticate, projectController.listPackages);
router.post('/packages', authenticate, authorizeRoles('admin'), projectController.createPackage);

// Projects & Files (Cloudflare R2)
router.get('/projects', authenticate, projectController.listProjects);
router.post('/projects', authenticate, upload.single('file'), projectController.createProject);
router.post(
  '/projects/:id/deliverables',
  authenticate,
  authorizeRoles('developer', 'admin'),
  upload.single('file'),
  projectController.uploadDeliverable
);

// Revisions
router.get('/projects/:id/revisions', authenticate, projectController.listRevisions);
router.post('/projects/:id/revisions', authenticate, projectController.createRevision);

// Payments
router.get('/payments', authenticate, projectController.listPayments);
router.post('/payments', authenticate, projectController.createPayment);

// Admin
router.get('/admin/users', authenticate, authorizeRoles('admin'), adminController.listUsers);
router.get('/admin/reports', authenticate, authorizeRoles('admin'), adminController.reports);

module.exports = router;