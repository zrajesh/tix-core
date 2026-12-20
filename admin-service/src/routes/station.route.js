const express = require("express");

const {
  createStation,
  getAllStations,
  getStationById,
  getStationByIdInternal,
  reindexAllStations
} = require("../controllers/station.controller");

const {
  getUserContext
} = require("../middlewares/getUserContext.middleware");

const {
  internalAuth
} = require("../middlewares/internalAuth.middleware");

const router = express.Router();

router.get(
  "/station/internal/:stationId",
  internalAuth,
  getStationByIdInternal
);

router.post(
  "/station/reindex",
  internalAuth, getUserContext,
  reindexAllStations
);

router.get(
  "/station",
  internalAuth, getUserContext,
  getAllStations
);

router.get(
  "/station/:stationId",
  internalAuth, getUserContext,
  getStationById
);

router.post(
  "/station",
  internalAuth, getUserContext,
  createStation
);

module.exports = router;