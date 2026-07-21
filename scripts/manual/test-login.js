const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');
const prisma = new PrismaClient();
async function main() {
  const user = await prisma.user.findFirst({ where: { email: 'admin@jxbidding.local' } });
  if (!user) return console.log('user not found');
  console.log(
    'Testing password "password123":',
    await bcrypt.compare('password123', user.password),
  );
  console.log('Testing password "admin123":', await bcrypt.compare('admin123', user.password));
  console.log('Testing password "password":', await bcrypt.compare('password', user.password));
  console.log('Testing password "secret":', await bcrypt.compare('secret', user.password));
}
main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
