// Copies every collection (documents + indexes) from one MongoDB database to another.
//
//   node scripts/migrateToAtlas.js "<source-uri>" "<target-uri>" [--drop]
//
// e.g. node scripts/migrateToAtlas.js "mongodb://127.0.0.1:27017/Reddit" \
//        "mongodb+srv://user:pass@cluster0.xxxx.mongodb.net/Reddit"
//
// Both URIs must include the database name. --drop empties target collections first, so the
// script can be re-run safely; without it, it refuses to write into a non-empty collection.
import mongoose from 'mongoose';

const { MongoClient } = mongoose.mongo;
const BATCH = 1000;

const [sourceUri, targetUri, flag] = process.argv.slice(2);
if (!sourceUri || !targetUri) {
    console.error('Usage: node scripts/migrateToAtlas.js "<source-uri>" "<target-uri>" [--drop]');
    process.exit(1);
}
const drop = flag === '--drop';
const mask = (uri) => uri.replace(/\/\/[^@/]*@/, '//***@');

const source = new MongoClient(sourceUri);
const target = new MongoClient(targetUri);

try {
    await Promise.all([source.connect(), target.connect()]);
    const srcDb = source.db();
    const dstDb = target.db();
    console.log(`Source: ${mask(sourceUri)}  (db "${srcDb.databaseName}")`);
    console.log(`Target: ${mask(targetUri)}  (db "${dstDb.databaseName}")`);

    const collections = (await srcDb.listCollections({}, { nameOnly: true }).toArray())
        .map((c) => c.name)
        .filter((name) => !name.startsWith('system.'));

    for (const name of collections) {
        const dst = dstDb.collection(name);
        const existing = await dst.estimatedDocumentCount();
        if (existing > 0) {
            if (!drop) {
                console.error(`✗ ${name}: target already has ${existing} docs (re-run with --drop to replace)`);
                process.exitCode = 1;
                continue;
            }
            await dst.deleteMany({});
        }

        let copied = 0;
        let batch = [];
        for await (const doc of srcDb.collection(name).find()) {
            batch.push(doc);
            if (batch.length === BATCH) {
                await dst.insertMany(batch, { ordered: false });
                copied += batch.length;
                batch = [];
            }
        }
        if (batch.length) {
            await dst.insertMany(batch, { ordered: false });
            copied += batch.length;
        }

        const indexes = (await srcDb.collection(name).indexes())
            .filter((ix) => ix.name !== '_id_')
            .map(({ v, ns, ...spec }) => spec); // eslint-disable-line no-unused-vars
        if (indexes.length) await dst.createIndexes(indexes);

        console.log(`✓ ${name}: ${copied} docs, ${indexes.length} indexes`);
    }
    console.log('Done.');
} catch (error) {
    console.error('Migration failed:', error.message);
    process.exitCode = 1;
} finally {
    await Promise.all([source.close(), target.close()]);
}
