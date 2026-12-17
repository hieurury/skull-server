// Read-only connection check. Never print the URI or raw driver errors.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
(async () => {
  const uri = process.env.MONGO_URI;
  if (!uri || /<[^>]+>/.test(uri)) {
    console.error('MONGO_URI is missing or still contains placeholders.');
    process.exitCode = 1;
    return;
  }
  try {
    await mongoose.connect(uri, { dbName: 'skull-db', serverSelectionTimeoutMS: 15000, connectTimeoutMS: 10000 });
    await mongoose.connection.db.command({ ping: 1 });
    const names = await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray();
    console.log('Database reachable: yes');
    console.log('Database: skull-db');
    console.log('Collections:', names.length);
    console.log('No data changed.');
  } catch (error) {
    const code = Number(error?.code);
    console.error(code === 18 || code === 8000 ? 'Database authentication failed. Check the Atlas database user and URI password.' : 'Database connection failed. Check Atlas Network Access, DNS, network connectivity and database permissions.');
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
