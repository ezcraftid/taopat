# TaoPat SEO, Social Preview & Icon Assets

## Contents
- `taopat-icon.svg`: vector master mark (stamp seal + gamepad motif).
- `favicon.ico`, `favicon-16.png`, `favicon-32.png`, `favicon-48.png`: browser favicon variants.
- `apple-touch-icon.png`: iOS home-screen icon (180×180).
- `icon-192.png`, `icon-512.png`, `site.webmanifest`: PWA icon/manifest assets.
- `og-image.png` (1200×630) and `og-image.svg`: social share preview image.

## Design and source
The gamepad pictogram uses a simple motif informed by the Lucide gamepad icon family. Lucide is an open-source icon project; its icons are published under the ISC License. This TaoPat mark is a custom composition, not an official Lucide logo.
- Lucide icon library: https://lucide.dev/icons
- Lucide project/license: https://github.com/lucide-icons/lucide
- License details: https://lucide.dev/license

The custom seal, gradients, layout, and TaoPat wordmark treatment were created for this asset pack. Verify that the palette fits the current production UI before shipping.

## Important implementation notes
1. Treat these as starter branding assets. Ask the repository agent to inspect the existing visual system and adjust colors/shapes if they conflict.
2. Do not set production canonical URLs or `og:url` to placeholders. The agent must discover the real public origin from deployment configuration or ask the owner if it cannot be determined.
3. Replace generic description copy with an accurate description based on the actual product. Do not invent features.
4. Social crawlers generally need absolute HTTPS URLs for `og:image`; ensure the PNG is publicly reachable without authentication and returns `image/png`.
5. After deployment, refresh link previews using each social platform's debugger/cache refresh mechanism.
