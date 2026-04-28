const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');
const p = new PrismaClient();

async function run() {
  try {
    const password = await bcrypt.hash('password123', 10);
    
    await p.user.upsert({
      where: { email: 'admin@example.com' },
      update: { password },
      create: { email: 'admin@example.com', password, role: 'admin', name: 'Test Admin' }
    });

    const dealerUser = await p.user.upsert({
      where: { email: 'dealer@example.com' },
      update: { password },
      create: { email: 'dealer@example.com', password, role: 'dealer', name: 'Test Dealer' }
    });
    
    let dealer = await p.dealer.upsert({
      where: { ownerId: dealerUser.id },
      update: {},
      create: { ownerId: dealerUser.id, name: 'Test Dealership' }
    });
    
    const brokerUser = await p.user.upsert({
      where: { email: 'broker@example.com' },
      update: { password },
      create: { email: 'broker@example.com', password, role: 'broker', name: 'Test Broker' }
    });
    
    await p.broker.upsert({
      where: { userId: brokerUser.id },
      update: { dealerId: dealer.id },
      create: { userId: brokerUser.id, dealerId: dealer.id, displayName: 'Test Broker' }
    });

    console.log('Created successfully!');
  } catch (e) {
    console.error(e);
  } finally {
    await p.$disconnect();
  }
}
run();
