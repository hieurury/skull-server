import { connect, disconnect } from 'mongoose';
import * as bcrypt from 'bcryptjs';
import * as dotenv from 'dotenv';
import { Permission, PermissionSchema } from '../users/schemas/permission.schema';
import { Account, AccountSchema } from '../users/schemas/account.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { Usage, UsageSchema } from '../users/schemas/usage.schema';
import { model } from 'mongoose';

dotenv.config();

async function run() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('MONGO_URI is missing in .env');
    process.exit(1);
  }

  console.log('Connecting to MongoDB...');
  await connect(uri, { dbName: 'skull-db' });

  const PermissionModel = model(Permission.name, PermissionSchema);
  const AccountModel = model(Account.name, AccountSchema);
  const UserModel = model(User.name, UserSchema);
  const UsageModel = model(Usage.name, UsageSchema);

  console.log('Seeding Permissions...');
  const permissions = [
    { level: 0, tokens: 100000, request: 10, reset: 'never' },
    { level: 1, tokens: 200000, request: 20, reset: 'day' },
    { level: 2, tokens: 500000, request: 50, reset: 'day' },
    { level: 3, tokens: 999999999, request: 999999999, reset: 'day' }, // unlimited
  ];

  for (const p of permissions) {
    await PermissionModel.findOneAndUpdate({ level: p.level }, p, { upsert: true });
  }

  console.log('Seeding Admin user (level 3)...');
  const adminUsername = 'hieurury';
  const adminPassword = 'hieurury007'; // Change this later

  let adminAcc = await AccountModel.findOne({ username: adminUsername });
  if (!adminAcc) {
    const hashed = await bcrypt.hash(adminPassword, 10);
    adminAcc = await AccountModel.create({
      username: adminUsername,
      password: hashed,
      is_active: true,
    });

    const user = await UserModel.create({
      accountId: adminAcc._id,
      name: 'hieurury',
      gender: 'male',
      description: 'Sếp tổng của cái công ty này, gọi tôi là quý ngài.',
      permission_level: 3,
    });

    await UsageModel.create({
      userId: user._id,
      tokens_per_day: 999999999,
      request_per_day: 999999999,
      current_tokens: 999999999,
      current_request: 999999999,
      last_reset: new Date(),
    });

    console.log(`Admin user created! Username: ${adminUsername}, Password: ${adminPassword}`);
  } else {
    console.log('Admin user already exists.');
  }

  console.log('Seed completed successfully.');
  await disconnect();
}

run().catch(console.error);
