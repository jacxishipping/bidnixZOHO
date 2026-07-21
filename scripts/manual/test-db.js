const { PrismaClient } = require('./node_modules/@prisma/client');
const prisma = new PrismaClient();

prisma
  .$connect()
  .then(() => {
    console.log('DB SUCCESS');
    process.exit(0);
  })
  .catch((e) => {
    console.error('DB FAIL:', e.message);
    process.exit(1);
  });
