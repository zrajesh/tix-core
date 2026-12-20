const express = require('express');
const { createTrain, createRoute, getAllTrains, getTrainById } = require('../controllers/train.controller');
const { getUserContext } = require('../middlewares/getUserContext.middleware');
const { internalAuth } = require('../middlewares/internalAuth.middleware');

const router = express.Router();

router.post("/train", internalAuth, getUserContext, createTrain);
router.get("/train", internalAuth, getUserContext, getAllTrains);
router.get("/train/:trainId", internalAuth, getUserContext, getTrainById);
router.post("/route", internalAuth, getUserContext, createRoute);

module.exports = router;