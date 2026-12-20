const path = require('path');
const ROOT = path.resolve(__dirname, '..');
require(
    path.join(ROOT, 'admin-service', 'node_modules', 'dotenv')
).config({
    path: path.join(ROOT, '.env'),
});
const AdminPrismaClient = require(
    path.join(ROOT, 'admin-service', 'node_modules', '@prisma', 'client')
).PrismaClient;
const InventoryPrismaClient = require(
    path.join(ROOT, 'inventory-service', 'node_modules', '@prisma', 'client')
).PrismaClient;
const AdminPrismaPg = require(
    path.join(ROOT, 'admin-service', 'node_modules', '@prisma', 'adapter-pg')
).PrismaPg;
const InventoryPrismaPg = require(
    path.join(ROOT, 'inventory-service', 'node_modules', '@prisma', 'adapter-pg')
).PrismaPg;
const execute = process.argv.includes('--execute');
async function main() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
        throw new Error('DATABASE_URL is missing. Check root .env');
    }
    const parsedUrl = new URL(connectionString);
    console.log('\n========== DATABASE TARGET ==========');
    console.log('Host:', parsedUrl.hostname);
    console.log('Database:', parsedUrl.pathname.replace('/', ''));
    console.log('Admin schema: admin_service');
    console.log('Inventory schema: inventory_service');
    console.log('Mode:', execute ? 'EXECUTION' : 'DRY RUN');
    const adminAdapter = new AdminPrismaPg(
        { connectionString },
        { schema: 'admin_service' }
    );
    const inventoryAdapter = new InventoryPrismaPg(
        { connectionString },
        { schema: 'inventory_service' }
    );
    const admin = new AdminPrismaClient({
        adapter: adminAdapter,
        log: ['error'],
    });
    const inventory = new InventoryPrismaClient({
        adapter: inventoryAdapter,
        log: ['error'],
    });
    try {
        console.log('\n========== READING ADMIN SCHEDULES ==========');
        const adminSchedules = await admin.schedule.findMany({
            where: {
                status: 'ACTIVE',
            },
            include: {
                train: {
                    include: {
                        seats: {
                            orderBy: {
                                seatNumber: 'asc',
                            },
                        },
                        route: {
                            include: {
                                routeStations: {
                                    include: {
                                        station: true,
                                    },
                                    orderBy: {
                                        sequenceNumber: 'asc',
                                    },
                                },
                            },
                        },
                    },
                },
            },
        });
        console.log('ACTIVE admin schedules:', adminSchedules.length);
        console.log('\n========== READING INVENTORY ==========');
        const existingSchedules =
            await inventory.scheduleInventory.findMany({
                select: {
                    scheduleId: true,
                },
            });
        const existingIdempotency =
            await inventory.idempotencyRecord.findMany({
                where: {
                    eventKey: {
                        startsWith: 'SCHEDULE_CREATED:',
                    },
                },
                select: {
                    eventKey: true,
                },
            });
        const inventoryIds = new Set(
            existingSchedules.map(item => item.scheduleId)
        );
        const idempotencyKeys = new Set(
            existingIdempotency.map(item => item.eventKey)
        );
        console.log(
            'Existing inventory schedules:',
            existingSchedules.length
        );
        console.log(
            'Existing schedule idempotency records:',
            existingIdempotency.length
        );
        const candidates = [];
        const inconsistent = [];
        let invalid = 0;
        for (const schedule of adminSchedules) {
            const scheduleId = schedule.id;
            const eventKey = `SCHEDULE_CREATED:${scheduleId}`;
            const alreadyExists = inventoryIds.has(scheduleId);
            const alreadyProcessed = idempotencyKeys.has(eventKey);
            if (alreadyExists || alreadyProcessed) {
                if (alreadyExists && alreadyProcessed) {
                    continue;
                }
                inconsistent.push({
                    scheduleId,
                    inventoryExists: alreadyExists,
                    idempotencyExists: alreadyProcessed,
                });
                continue;
            }
            const train = schedule.train;
            const seats = train.seats || [];
            const routeStations =
                train.route?.routeStations || [];
            if (
                !seats.length ||
                !routeStations.length ||
                !train.route
            ) {
                invalid++;
                console.log('INVALID schedule:', scheduleId);
                continue;
            }
            candidates.push({
                scheduleId,
                trainId: train.id,
                trainNumber: train.trainNumber,
                trainName: train.trainName,
                departureDate: schedule.departureDate,
                status: schedule.status,
                seats: seats.map(seat => ({
                    seatId: seat.id,
                    seatNumber: seat.seatNumber,
                    seatType: seat.seatType,
                    price: seat.price,
                })),
                route: routeStations.map(item => ({
                    stationId: item.station.id,
                    stationName: item.station.name,
                    stationCode: item.station.code,
                    sequenceNumber: item.sequenceNumber,
                })),
            });
        }
        const totalSeats = candidates.reduce(
            (sum, item) => sum + item.seats.length,
            0
        );
        const totalRouteStops = candidates.reduce(
            (sum, item) => sum + item.route.length,
            0
        );
        console.log('\n========== BACKFILL SUMMARY ==========');
        console.log('Admin ACTIVE schedules:', adminSchedules.length);
        console.log('Inventory existing:', existingSchedules.length);
        console.log('Missing candidates:', candidates.length);
        console.log('Seats to initialize:', totalSeats);
        console.log('Route stops to initialize:', totalRouteStops);
        console.log('Invalid schedules:', invalid);
        console.log('Inconsistent records:', inconsistent.length);
        if (inconsistent.length) {
            console.log('\n========== INCONSISTENT RECORDS ==========');
            console.table(inconsistent.slice(0, 20));
            throw new Error(
                'Inconsistent inventory/idempotency records found. Aborting.'
            );
        }
        if (invalid > 0) {
            throw new Error(
                'Invalid schedules found. Aborting before backfill.'
            );
        }
        if (!execute) {
            console.log('\nDRY RUN COMPLETE.');
            console.log('No production records were modified.');
            return;
        }
        if (!candidates.length) {
            console.log('\nNothing to backfill.');
            return;
        }
        const readline = require('readline/promises');
        const rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout,
        });
        try {
            const confirmation = await rl.question(
                `\nType BACKFILL ${candidates.length} to confirm production inserts: `
            );
            if (confirmation !== `BACKFILL ${candidates.length}`) {
                console.log('Confirmation mismatch. Aborting.');
                return;
            }
        } finally {
            rl.close();
        }
        console.log('\n========== EXECUTING BACKFILL ==========');
        let inserted = 0;
        let skipped = 0;
        let failed = 0;
        for (const item of candidates) {
            try {
                const eventKey =
                    `SCHEDULE_CREATED:${item.scheduleId}`;
                const result = await inventory.$transaction(
                    async tx => {
                        const existing =
                            await tx.scheduleInventory.findUnique({
                                where: {
                                    scheduleId: item.scheduleId,
                                },
                            });
                        const processed =
                            await tx.idempotencyRecord.findUnique({
                                where: {
                                    eventKey,
                                },
                            });
                        if (existing || processed) {
                            return 'SKIPPED';
                        }
                        const totalSeats = item.seats.length;
                        const schedule =
                            await tx.scheduleInventory.create({
                                data: {
                                    scheduleId: item.scheduleId,
                                    trainId: item.trainId,
                                    trainNumber: item.trainNumber,
                                    trainName: item.trainName,
                                    departureDate: new Date(
                                        item.departureDate
                                    ),
                                    totalSeats,
                                    available: totalSeats,
                                    locked: 0,
                                    booked: 0,
                                    status: 'ACTIVE',
                                },
                            });
                        await tx.seatInventory.createMany({
                            data: item.seats.map(seat => ({
                                scheduleInventoryId: schedule.id,
                                scheduleId: item.scheduleId,
                                seatId: seat.seatId,
                                seatNumber: seat.seatNumber,
                                seatType: seat.seatType,
                                price: seat.price,
                                status: 'AVAILABLE',
                            })),
                        });
                        await tx.routeStop.createMany({
                            data: item.route.map(stop => ({
                                scheduleId: item.scheduleId,
                                stationId: stop.stationId,
                                stationName: stop.stationName,
                                stationCode: stop.stationCode,
                                sequenceNumber: stop.sequenceNumber,
                            })),
                        });
                        await tx.idempotencyRecord.create({
                            data: {
                                eventKey,
                            },
                        });
                        return 'INSERTED';
                    },
                    {
                        maxWait: 15000,
                        timeout: 30000,
                    }
                );
                if (result === 'INSERTED') {
                    inserted++;
                } else {
                    skipped++;
                }
                console.log(
                    `[${inserted + skipped}/${candidates.length}]`,
                    result,
                    item.scheduleId
                );
            } catch (error) {
                failed++;
                console.error(
                    'FAILED:',
                    item.scheduleId,
                    error.message
                );
            }
        }
        console.log('\n========== FINAL RESULT ==========');
        console.log('Inserted:', inserted);
        console.log('Skipped:', skipped);
        console.log('Failed:', failed);
    } finally {
        await admin.$disconnect();
        await inventory.$disconnect();
    }
}
main().catch(error => {
    console.error('\nBACKFILL ERROR:', error.message);
    process.exitCode = 1;
});
