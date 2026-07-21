async function main() {
  console.log('Seed disabled. No mock data will be inserted.');
}

main().catch((error) => {
  console.error('Seed script failed');
  console.error(error);
  process.exitCode = 1;
});
