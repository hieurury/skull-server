# Handy — Skull Member

Adult office assistant: short white bob haircut, white collared button-up shirt, amber eyes, charcoal office skirt. Pixel-art style, navy/ivory/amber palette.

- `handy-avatar.png`: generated square avatar, crop-safe for Telegram's circular display.
- `stickers/*.png`: individual 512×512 transparent static stickers prepared for Telegram.
- `sources/*.png`: original transparent generated artwork, retained without destructive edits.
- `manifest.json`: emotion/emoji mapping, provenance and Telegram sticker-set link when published.

Generation used the built-in image_gen tool with the avatar as the identity reference for every sticker. Prompts are recorded in `prompts.md`. Packaging only scales the original PNGs into a transparent 512×512 canvas; it does not change facial identity, pose or artwork. `scripts/package-handy-art.cjs` validates alpha and size. `scripts/publish-handy-stickers.cjs` explicitly publishes the set owned by the configured Telegram owner, without sending chat messages or replacing existing sticker sets.

The server's tiny code-native Handy sprite is separately updated to white hair and a white shirt. Header branding is SKULL MEMBER; SYSTEM WINDOW has been removed. Creating these assets does not automatically change the bot's profile photo or make it send stickers on its own.

Cool-v2 revision: more reserved eyes, neutral mouth and minimal blush. Current canonical avatar/stickers use this revision; originals are retained under warm-v1. handy-avatar-cool.png is the versioned avatar file.

## Companion v3 (2026-11-06)

The existing Telegram set now contains 14 stickers. Eight matching expressions were added: amused, shy, annoyed, sad, tired, caring, thinking and excited. See `companion-preview.png` and `prompts-companion-v3.md`. The old avatar and six previous expressions remain in use. Publishing is append-only through `scripts/append-handy-stickers.cjs`; this script sends no chat messages.
