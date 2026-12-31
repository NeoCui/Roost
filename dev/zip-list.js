// The GeoNames list of US postal codes (CC BY 4.0), downloaded once.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = () => {
  const file = path.join(__dirname, 'zip', 'US.txt');
  if (!fs.existsSync(file)) execFileSync('python', ['-c', "import io, sys, urllib.request, zipfile; zipfile.ZipFile(io.BytesIO(urllib.request.urlopen('https://download.geonames.org/export/zip/US.zip').read())).extract('US.txt', sys.argv[1])", path.dirname(file)]);
  return fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => l.split('\t'));
};
