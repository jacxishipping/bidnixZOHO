const fs = require('fs');
const d = JSON.parse(fs.readFileSync('clean-dump.json', 'utf8'));

if (d.pageSnapshots) {
  const todays = d.pageSnapshots.find((x) => x.key === 'todays-auctions');
  if (todays) {
    console.log('Count:', todays.rows.length);
    console.log(
      JSON.stringify(
        todays.rows.map((r) => ({
          Condition: r.values['Conditions'] || r.values['Condition'],
          Lane: r.values['Lane'],
          State: r.normalized.auctionState,
        })),
        null,
        2,
      ),
    );
  }
}
