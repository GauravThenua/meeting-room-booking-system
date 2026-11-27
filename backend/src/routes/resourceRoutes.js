const express = require('express');
const {
  listResources,
  getResourceById,
  createResource,
  updateResource,
  toggleResourceStatus,
} = require('../controllers/resourceController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/', listResources);
router.get('/:id', getResourceById);

router.post('/', authorizeRoles('admin'), createResource);
router.put('/:id', authorizeRoles('admin'), updateResource);
router.patch('/:id/status', authorizeRoles('admin'), toggleResourceStatus);

module.exports = router;
