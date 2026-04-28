const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs'); // or bcrypt
const p = new PrismaClient();

async function run() {
  try {
    const password = await require('bcrypt').hash('password123', 10);
    
    // Create admin
    const admin = await p.user.upsert({
      where: { email: 'admin@example.com' },
      update: { password },
      create: {
        email: 'admin@example.com',
        password,
        role: 'admin',
        firstName: 'Test',
        lastName: 'Admin'
      }
    });

    // Create dealer
    const dealerUser = await p.user.upsert({
      where: { email: 'dealer@example.com' },
      update: { password },
      create: {
        email: 'dealer@example.com',
        password,
        role: 'dealer',
        firstName: 'Test',
        lastName: 'Dealer'
      }
    });
    
    let dealer = await p.dealer.upsert({
      where: { ownerId: dealerUser.id },
      update: {},
      create: {
        ownerId: dealerUser.id,
        name: 'Test Dealership',
      }
    });
    
    // Create broker
    const brokerUser = await p.user.upsert({
      where: { email: 'broker@example.com' },
      update: { password },
      create: {
        email: 'broker@example.com',
        password,
        role: 'broker',
        firstName: 'Test',
        lastName: 'Broker'
      }
    });
    
    let broker = await p.broker.upsert({
      where: { userId: brokerUser.id },
      update: {},
      create: {
        userId: brokerUser.id,
        dealerId: dealer.id,
        displayName: 'Test Broker'
      }
    });

    console.log("Created successfully!");
  } catch (e) {
    console.error(e);
  } finally {
    await p.$disconnect();
  }
}
run();
