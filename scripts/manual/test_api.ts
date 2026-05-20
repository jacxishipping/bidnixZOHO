import { join } from 'path';
import { readFileSync } from 'fs';

const file = readFileSync(join(__dirname, 'mobile/lib/api.ts'), 'utf-8');
const reqPart = file.slice(file.indexOf('const request ='), file.indexOf('export const get ='));
console.log(reqPart);
