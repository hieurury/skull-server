# Telegram character group rollout

## Current implementation

- Skull uses the existing TELEGRAM_BOT_TOKEN and private account linking.
- Optional Spirit, Handy and Keeper bots each have their own token and username.
- Group messages are accepted only for TELEGRAM_GROUP_IDS (comma-separated numeric IDs).
- Mention a bot or reply to its message. The first explicit @mention takes precedence over a reply; other bots stay quiet. Bots never respond to messages from bots.
- All characters reuse account identity linked through the primary Skull bot. Each sender must have an active linked Skull account and sufficient quota.
- Each group/character/sender has separate MongoDB history (six turns). Private chat history is never copied into a group. Character responses use personality, role, relationships and emoji, with no account-data tools in groups.
- Character bots currently serve groups only. Use the primary Skull bot for private chat and account linking.
- /new @bot clears that sender's conversation with that character in that group.
- /groupid @bot returns the numeric group ID even before the group is allowed.
- Avatar is a Telegram profile setting; it does not change per message. Emotion is currently expressed in text/emoji. Sticker packs and autonomous multi-agent discussions are later stages.
- One polling worker per bot; do not run another deployment with the same tokens. History is shared across topics within the same group for the same sender/character; distinct forum-topic histories are not implemented.

## Stage 1 — Skull + Spirit

1. Create a new Spirit bot with BotFather. Use a distinct token; do not reuse Skull's token.
2. In the local .env fill TELEGRAM_SPIRIT_BOT_TOKEN and TELEGRAM_SPIRIT_BOT_USERNAME (username without @). Never paste tokens in chat or commit them.
3. Add Skull and Spirit to a test group.
4. Restart backend. Send `/groupid@hieurury_skull_bot` in the group.
5. Put the returned negative numeric ID in TELEGRAM_GROUP_IDS and restart backend.
6. Link your personal account privately through Skull if not already linked.
7. Send `@hieurury_skull_bot Chào Skull` and `@YOUR_SPIRIT_USERNAME Chào Spirit`. Verify each reply comes from the correct bot with a distinct personality.
8. Reply directly to each bot and verify context. Send an unrelated message and verify no bot responds. Test `/new@YOUR_SPIRIT_USERNAME`.
9. In BotFather use /setuserpic for each bot and upload its avatar. Set /setdescription and /setabouttext to its role. No group admin permissions are needed by this adapter; bots must be allowed to send messages.

## Stage 2 — More characters and expression

Configure optional TELEGRAM_HANDY_BOT_TOKEN / TELEGRAM_HANDY_BOT_USERNAME and TELEGRAM_KEEPER_BOT_TOKEN / TELEGRAM_KEEPER_BOT_USERNAME the same way. Add them to the allowed group, restart, then test directed mentions and replies.

Prepare per-character sticker packs after avatar style is approved. Explicit mood selection and sticker delivery need an additional implementation; current emoji replies do not imply Telegram reactions or changing avatars.

## Stage 3 — Coordination and hosting

Automatic Skull-to-specialist delegation with replies under specialist bot identities is not implemented. Current explicit routing makes the speaker predictable. Before enabling shared tools in a group, add explicit workspace and data visibility authorization; do not forward privileged private account tools into group chat.

For continuous availability, run MongoDB and backend under a process supervisor or deploy to an always-on host. Local sleep/shutdown stops all bots.

## Validation

Build: `node node_modules/@nestjs/cli/bin/nest.js build`
Tests: `node node_modules/jest/bin/jest.js --runInBand`
Group tests cover directed mention/reply routing, bot-loop prevention, group allowlisting, account linking, quota, deduplication, isolated history and absence of private tools.

Live validation completed on 2026-11-06: the operator sent an addressed group ID command and directed chat messages to Skull and Spirit. Both bots received their updates, generated separate character responses, saved isolated histories, and completed Telegram delivery (poll cursors advanced). Use the privacy-compatible /chat@bot command or reply to a bot.

## Avatar assets

Ready-to-upload square profile images: `assets/telegram/skull-avatar.png` and `assets/telegram/spirit-avatar.png`. Upload these through BotFather /setuserpic; no token needs to be shared in chat.

## Telegram privacy mode

With privacy mode enabled, Telegram does not deliver arbitrary @mention text to bots. Use `/chat@hieurury_skull_bot Hello` or `/chat@YOUR_SPIRIT_USERNAME Hello`, then reply to the bot's answer. Commands `/groupid@hieurury_skull_bot` and `/new@YOUR_SPIRIT_USERNAME` also work without disabling privacy. Bare @mention routing requires Telegram to deliver that message (privacy disabled or bot admin); keep privacy enabled for the default setup.

## Plain-name calls

Approved groups accept a character's plain name anywhere in text, for example `Skull đâu rồi?` or `Có ai thấy Skull không?`, as well as existing @handles, addressed commands and replies. An explicit @handle wins; otherwise the first named Skull/Spirit/Handy/Keeper wins, then a reply target is used. Only that character responds. Messages without a name/handle/reply remain ignored, without router-model costs. Existing link, active-account, quota and per-bot receipt checks remain in force. This is direct name addressing, not autonomous ambient participation.

Telegram must deliver ordinary group messages: bots with Privacy Mode disabled receive them; verify via getMe.can_read_all_group_messages. The named bot must also be a member of the group. Changing the backend cannot recover ordinary messages Telegram never delivered, nor replay updates already ignored by an older running version.
