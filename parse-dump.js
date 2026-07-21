const fs = require('fs');
const data = JSON.parse(fs.readFileSync('dump.json', 'utf8'));
const todays = data.snapshots.find((s) => s.key === 'todays-auctions');
if (todays) {
  const table = todays.tables[0];
  console.log(table.headers);
  console.log(table.rows.slice(0, 3).map((r) => r.values));
}
