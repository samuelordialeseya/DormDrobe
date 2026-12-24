// Writes src/utils/cutoutPage.ts: the page phones run src/utils/cutout.ts in, since only
// browsers can read a photo's pixels. Run `npm run cutout` after changing cutout.ts.
import {readFileSync, writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import ts from 'typescript'

export const target = 'src/utils/cutoutPage.ts'

export function page() {
  const code = ts.transpileModule(readFileSync('src/utils/cutout.ts', 'utf8'), {
    compilerOptions: {target: 'ES2020', module: 'ESNext', removeComments: true},
  }).outputText.replace(/^export /gm, '').replace(/\r\n/g, '\n')
  // The photo arrives in pieces: phones limit how much text one message may hold.
  const html = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'unsafe-inline'">
<script>
${code}
let pieces = [];
const tell = (message) => window.ReactNativeWebView.postMessage(JSON.stringify(message));
window.addPiece = (piece) => { pieces.push(piece); };
window.cut = (id, strength) => {
  const photo = pieces.join('');
  pieces = [];
  cutOutPhoto(photo, strength).then((png) => tell({ id, png }), (error) => tell({ id, error: String(error && error.message) }));
};
</script>`
  if (html.split('</script>').length !== 2) throw Error('cutout.ts must not contain </script>')
  return `// Made from cutout.ts by \`npm run cutout\`. Don't edit.\nexport default ${JSON.stringify(html)};\n`
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(target, page())
