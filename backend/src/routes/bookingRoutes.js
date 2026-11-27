const express = require('express');
const {
  createBooking,
  getMyBookings,
  getAllBookings,
  approveBooking,
  rejectBooking,
  cancelBooking,
} = require('../controllers/bookingController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticate);

router.post('/', createBooking);
router.get('/my', getMyBookings);
router.patch('/:id/cancel', cancelBooking);

router.get('/', authorizeRoles('admin'), getAllBookings);
router.patch('/:id/approve', authorizeRoles('admin'), approveBooking);
router.patch('/:id/reject', authorizeRoles('admin'), rejectBooking);

module.exports = router;
