# Logos

`src/assets/logos/*.webp` are the official icons of the shops, banks and payment apps the app names, so people
recognise them at a glance. They belong to their owners and are used only to name that shop, bank or app.

- `brands.json` + `fetch.ts`: where each icon comes from (the brand's own website, or its Google Play listing).
  Changing them on a `claude/**` branch runs the **Logos** workflow; `node scripts/lab-fetch.ts <run> <dir>` brings the icons here.
- `tiles.py`: which icon was picked for each brand, and how it becomes a 144 px tile.
- HDFC Bank and Axis Bank use the vector marks from [Simple Icons](https://simpleicons.org) (CC0), because their web icons are only 16 px.
- No good icon found: Simpl (the app shows its first letter).
