import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageJson = JSON.parse(await readFile(path.join(clientDir, 'package.json'), 'utf8'));
const releasePath = path.join(clientDir, 'public', 'release.json');
const releaseText = (await readFile(releasePath, 'utf8')).replace(/^\uFEFF/, '');
const release = JSON.parse(releaseText);

release.version = process.env.RELEASE_VERSION || packageJson.version;
release.releaseDate = process.env.RELEASE_DATE || new Date().toISOString().slice(0, 10);
release.apkUrl = process.env.RELEASE_APK_URL || release.apkUrl || '';
release.apkSize = process.env.RELEASE_APK_SIZE || release.apkSize || '';

await writeFile(releasePath, `${JSON.stringify(release, null, 2)}\n`);
