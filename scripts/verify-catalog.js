const fs = require('fs');
const path = require('path');
const text = fs.readFileSync(path.join(__dirname, '..', 'lib', 'data.ts'), 'utf8');
const re = /"\/rims\/([^"]+)"/g;
let m, found = 0, missing = [];
while ((m = re.exec(text))) {
  const p = path.join(__dirname, '..', 'public', 'rims', m[1]);
  if (fs.existsSync(p)) found++;
  else missing.push(m[1]);
}
console.log('found=' + found + ' missing=' + missing.length);
missing.slice(0, 20).forEach(f => console.log('MISSING ' + f));
