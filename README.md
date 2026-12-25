# KARROT Games, by MILDA AB

The studio's site: https://milko-ux.github.io/

- `index.html`, `style.css`: the words and the layout.
- `main.js`: the 3D, bundled from `source/main.js` (three.js) with
  `npx esbuild source/main.js --bundle --minify --format=esm --outfile=main.js`.
- `a/`: fonts, screenshots, The Last Game's own models, and `blocks.bin`: where the 9,000 blocks
  sit in the carrot, in the song and in the creature (made by `source/bake.py`).

Fonts: Familjen Grotesk, SIL Open Font License. KARROT, The Last Game and all art: MILDA AB, all rights reserved.
