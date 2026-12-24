const fs = require('node:fs');
const path = require('node:path');

/**
 * Le versioni fino alla 2.3, dopo aver messo la nuova app al posto della loro, si riavviano attraverso
 * «Liar's Bar Helper»: senza una copia con quel nome l'aggiornamento riesce ma il gioco non si riapre.
 * electron-builder la chiama prima della firma, così anche la copia viene firmata.
 */
const OLD = 'Liar\'s Bar Helper';

module.exports = async function keepOldHelper({ appOutDir, packager, electronPlatformName }) {
  if (electronPlatformName !== 'darwin') return;
  const name = `${packager.appInfo.sanitizedProductName} Helper`;
  const frameworks = path.join(appOutDir, `${packager.appInfo.productFilename}.app`, 'Contents', 'Frameworks');
  const old = path.join(frameworks, `${OLD}.app`);
  if (fs.existsSync(old)) return; // nell'app universale c'è già, unita dalle due metà
  fs.cpSync(path.join(frameworks, `${name}.app`), old, { recursive: true, verbatimSymlinks: true });
  fs.renameSync(path.join(old, 'Contents', 'MacOS', name), path.join(old, 'Contents', 'MacOS', OLD));
  const plist = path.join(old, 'Contents', 'Info.plist');
  const text = fs.readFileSync(plist, 'utf8');
  const next = text.replace(/(<key>CFBundleExecutable<\/key>\s*<string>)[^<]*/, (_all, key) => key + OLD);
  if (next === text) throw new Error('Nome del programma di supporto non trovato.');
  fs.writeFileSync(plist, next);
};
