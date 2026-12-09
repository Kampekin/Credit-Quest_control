import { cp, mkdir, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const output = new URL('dist/', root);
await mkdir(new URL('data/', output), { recursive: true });
for (const file of ['index.html', 'css', 'js', 'assets', 'data/quiz.sqlite']) {
  await cp(new URL(file, root), new URL(file, output), { recursive: true });
}
await writeFile(new URL('.nojekyll', output), '');
