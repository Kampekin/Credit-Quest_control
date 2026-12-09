import { copyFile, mkdir } from 'node:fs/promises';
const vendor = new URL('../assets/vendor/', import.meta.url);
const fonts = new URL('../assets/fonts/', import.meta.url);
const packages = new URL('../node_modules/', import.meta.url);
await mkdir(vendor, { recursive: true });
await mkdir(fonts, { recursive: true });
for (const file of ['sql-wasm.js', 'sql-wasm.wasm', 'LICENSE']) {
  const source = file === 'LICENSE' ? 'sql.js/LICENSE' : 'sql.js/dist/' + file;
  await copyFile(new URL(source, packages), new URL(file, vendor));
}
const font = '@fontsource-variable/google-sans/';
await copyFile(
  new URL(font + 'files/google-sans-latin-wght-normal.woff2', packages),
  new URL('google-sans.woff2', fonts)
);
await copyFile(new URL(font + 'LICENSE', packages), new URL('LICENSE', fonts));
