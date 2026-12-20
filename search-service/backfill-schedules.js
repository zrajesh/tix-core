const path = require("path");
require("dotenv").config({
    path: path.join(__dirname, "../admin-service/.env")
});
const prisma = require("../admin-service/src/config/prisma");
require("dotenv").config({
    path: path.join(__dirname, ".env")
});
const { Client } = require("@opensearch-project/opensearch");
const esClient = new Client({
    node: process.env.ELASTICSEARCH_URL,
    auth: {
        username: process.env.ELASTICSEARCH_USERNAME,
        password: process.env.ELASTICSEARCH_PASSWORD
    }
});
async function main() {
    console.log("=== RAILGOO SAFE TRAIN BACKFILL ===");
    if (
        !process.env.ELASTICSEARCH_URL ||
        !process.env.ELASTICSEARCH_USERNAME ||
        !process.env.ELASTICSEARCH_PASSWORD
    ) {
        throw new Error("OpenSearch configuration missing.");
    }
    const indexResponse = await esClient.indices.exists({
        index: "trains"
    });
    const indexExists = indexResponse.body ?? indexResponse;
    if (!indexExists) {
        throw new Error("Trains index does not exist. Aborting.");
    }
    const trains = await prisma.train.findMany({
        include: {
            seats: true,
            route: {
                include: {
                    routeStations: {
                        include: {
                            station: true
                        },
                        orderBy: {
                            sequenceNumber: "asc"
                        }
                    }
                }
            },
            schedules: true
        }
    });
    const totalSchedules = trains.reduce(
        (sum, train) => sum + train.schedules.length,
        0
    );
    console.log("Trains fetched:", trains.length);
    console.log("Schedules fetched:", totalSchedules);
    if (!trains.length || !totalSchedules) {
        throw new Error("No trains or schedules found. Aborting.");
    }
    let indexed = 0;
    for (const train of trains) {
        const seatSummary = {
            total: train.seats.length,
            LOWER: 0,
            MIDDLE: 0,
            UPPER: 0,
            SIDE_LOWER: 0,
            SIDE_UPPER: 0
        };
        for (const seat of train.seats) {
            if (seatSummary[seat.seatType] !== undefined) {
                seatSummary[seat.seatType]++;
            }
        }
        const route = train.route
            ? train.route.routeStations.map((rs) => ({
                stationId: rs.station.id,
                stationName: rs.station.name,
                stationCode: rs.station.code,
                sequenceNumber: rs.sequenceNumber,
                arrivalTime: rs.arrivalTime,
                departureTime: rs.departureTime,
                distanceFromOrigin: rs.distanceFromOrigin
            }))
            : [];
        const schedules = train.schedules.map((schedule) => ({
            scheduleId: schedule.id,
            departureDate: schedule.departureDate,
            status: schedule.status
        }));
        const document = {
            trainId: train.id,
            trainNumber: train.trainNumber,
            trainName: train.trainName,
            route,
            schedules,
            seatSummary
        };
        await esClient.index({
            index: "trains",
            id: train.id,
            body: document,
            refresh: false
        });
        indexed++;
        console.log(
            `Indexed train ${train.trainNumber}: ${route.length} route stations, ${schedules.length} schedules`
        );
    }
    await esClient.indices.refresh({
        index: "trains"
    });
    console.log("\n=== BACKFILL COMPLETED ===");
    console.log("Train documents indexed:", indexed);
    console.log("Schedules indexed:", totalSchedules);
}
main()
    .catch((error) => {
        console.error("BACKFILL FAILED:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
        await esClient.close();
    });
