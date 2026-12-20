const express = require('express');
const { createSchedule, cancelSchedule, getAllSchedules } = require('../controllers/schedule.controller');
const { getUserContext } = require('../middlewares/getUserContext.middleware');
const { internalAuth } = require('../middlewares/internalAuth.middleware');

const router = express.Router();

router.post("/schedule", internalAuth, getUserContext, createSchedule);
router.put('/schedule/:scheduleId', internalAuth, getUserContext, cancelSchedule);
router.get('/schedule', internalAuth, getUserContext, getAllSchedules);
module.exports = router;