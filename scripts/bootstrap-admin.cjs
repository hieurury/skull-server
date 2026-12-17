// Bootstrap an empty Skull database only. Never replaces existing accounts.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { AccountSchema } = require('../dist/users/schemas/account.schema');
const { UserSchema } = require('../dist/users/schemas/user.schema');
const { UsageSchema } = require('../dist/users/schemas/usage.schema');
const { PermissionSchema } = require('../dist/users/schemas/permission.schema');

(async () => {
  const credentialsPath = path.resolve(__dirname, '../.local/admin-access.txt');
  let credentialsCreated = false;
  let committed = false;
  try {
    if (!process.env.MONGO_URI) throw new Error('missing URI');
    await mongoose.connect(process.env.MONGO_URI, { dbName: 'skull-db', serverSelectionTimeoutMS: 15000 });
    const Account = mongoose.model('Account', AccountSchema);
    const User = mongoose.model('User', UserSchema);
    const Usage = mongoose.model('Usage', UsageSchema);
    const Permission = mongoose.model('Permission', PermissionSchema);
    await Promise.all([Account.init(), User.init(), Usage.init(), Permission.init()]);
    if (await Account.exists({}) || await User.exists({})) {
      console.error('Bootstrap refused: this database already has accounts or profiles. No records changed.');
      process.exitCode = 1;
      return;
    }
    const username = 'hieurury';
    const password = crypto.randomBytes(24).toString('base64url');
    const hash = await bcrypt.hash(password, 12);
    fs.mkdirSync(path.dirname(credentialsPath), { recursive: true, mode: 0o700 });
    fs.writeFileSync(credentialsPath,
      `Skull admin (new Atlas database)\nUsername: ${username}\nPassword: ${password}\nLogin: https://skullapi.hieurury.id.vn/integrations/google/connect\n`,
      { flag: 'wx', mode: 0o600 });
    credentialsCreated = true;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        if (await Account.exists({}).session(session) || await User.exists({}).session(session)) throw new Error('accounts appeared during bootstrap');
        for (const p of [
          { level: 0, tokens: 100000, request: 10, reset: 'never' },
          { level: 1, tokens: 200000, request: 20, reset: 'day' },
          { level: 2, tokens: 500000, request: 50, reset: 'day' },
          { level: 3, tokens: 999999999, request: 999999999, reset: 'day' },
        ]) await Permission.updateOne({ level: p.level }, { $set: p }, { upsert: true, session });
        const [account] = await Account.create([{ username, password: hash, is_active: true }], { session });
        const [user] = await User.create([{ accountId: account._id, name: username, permission_level: 3 }], { session });
        await Usage.create([{ userId: user._id, tokens_per_day: 999999999, request_per_day: 999999999, current_tokens: 999999999, current_request: 999999999, last_reset: new Date() }], { session });
      });
      committed = true;
    } finally { await session.endSession(); }
    console.log('New Atlas admin created: hieurury (level 3).');
    console.log('Credentials saved locally:', credentialsPath);
    console.log('No previous database data was imported.');
  } catch {
    // Never print raw database errors: they can contain connection details.
    console.error('Bootstrap did not complete. Check connection, database emptiness, and whether the local credentials file already exists.');
    if (credentialsCreated && !committed) console.error('A local credentials file was reserved; verify database state before retrying.');
    process.exitCode = 1;
  } finally { await mongoose.disconnect(); }
})();
