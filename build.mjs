import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { dirname } from 'node:path';

// Only ship the files used by the portfolio, excluding design drafts and editable résumés.
const files = [
  'index.html', 'assets/mark.svg', 'assets/osaka-west.png', 'assets/portfolio.css',
  'assets/language.js', 'assets/contact.js', 'assets/navigation.js', 'cv/Shambhu_Shah_Resume.pdf',
  'cv/Shambhu_Shah_Resume_jp.pdf', 'assets/bootstrap-icons-LICENSE.txt'
];
for (const font of await readdir('assets/fonts')) {
  if (font.endsWith('.woff2') || font.endsWith('-OFL.txt')) files.push('assets/fonts/' + font);
}
for (const file of files) {
  await mkdir(dirname('dist/' + file), { recursive: true });
  await copyFile(file, 'dist/' + file);
}
console.log('Built ' + files.length + ' portfolio files in dist/');
