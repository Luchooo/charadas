// Deja en publicar/ solo lo que se sube al hosting.
import { cpSync, rmSync } from 'node:fs';

rmSync('publicar', { recursive: true, force: true });
['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'icons'].forEach((item) => cpSync(item, `publicar/${item}`, { recursive: true }));
