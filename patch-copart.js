const fs = require('fs');
const file = 'src/modules/auction-accounts/copart-session.service.ts';
let content = fs.readFileSync(file, 'utf8');

// 1. Fix the evaluate filter for cardRows
content = content.replace(
  /\}\)\.filter\(\(row\) => Boolean\(row\.values\['Lot #'\]\) \|\| \(Boolean\(row\.values\['Lane'\]\) && Boolean\(row\.values\['Current Bid'\]\)\)\);/,
  `}).filter((row) => Boolean(row.values['Lot #']) || Boolean(row.values['Lane']));`,
);

// 2. Fix the evaluate filter for bestTable.rows filtering (wait, there was a filter earlier for bestTable rows?)
content = content.replace(
  /const tableData = bestTable\s*\?\s*bestTable\.rows\s*\.map\(\(row: \{ cells: string\[\] \}\) => this\.normalizeCopartRow\(bestTable\.headers, row\.cells, null, null, pageTarget\.key\)\)\s*\.filter\(\(row: any\) => \{\s*const lot = row\.values\['Lot #'\];\s*\/\/ If it's a today's auction, we might have lane data instead of specific lots\s*return Boolean\(lot\) \|\| \(Boolean\(row\.values\['Lane'\]\) && Boolean\(row\.values\['Current Bid'\]\)\);\s*\}\)/s,
  `const tableData = bestTable
        ? bestTable.rows
            .map((row: { cells: string[] }) => this.normalizeCopartRow(bestTable.headers, row.cells, null, null, pageTarget.key))
            .filter((row: any) => {
              const lot = row.values['Lot #'];
              return Boolean(lot) || Boolean(row.values['Lane']);
            })`,
);

// 3. Fix noAuctionsAvailable
content = content.replace(
  /const noAuctionsAvailable = bodyText\.includes\('There are no auctions available at this time\.'\);/,
  `const noAuctionsAvailable = bodyText.includes('There are no auctions available at this time.') && finalRows.length === 0;`,
);

// 4. Update parseLotNumber mapping for todays-auctions lanes
content = content.replace(
  /lotNumber: this\.parseLotNumber\(values\['Lot #'\] \?\? values\['Lot'\] \?\? values\['Item Numbers'\] \?\? combinedText\),/,
  `lotNumber: this.parseLotNumber(values['Lot #'] ?? values['Lot'] ?? values['Item Numbers'] ?? combinedText) \n          || (lane && location ? \`lane-\${location.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}-\${lane}\` : null) \n          || (lane ? \`lane-\${lane.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}\` : null),`,
);

fs.writeFileSync(file, content);
console.log('Patched successfully');
