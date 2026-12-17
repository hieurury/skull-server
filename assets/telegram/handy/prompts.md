# Built-in image generation prompts

Mode: built-in image_gen; no CLI/API key fallback.

## Avatar

Use case: stylized-concept. Asset type: square Telegram bot avatar for Handy, a pixel-art office assistant in the Skull Member system. Create a beautifully polished 16-bit pixel art portrait of an adult ordinary office woman, short straight WHITE bob haircut with a neat side fringe, white button-up collared office shirt, dark charcoal high-waisted office skirt barely visible, calm smart friendly expression, warm amber eyes. Normal human, no fantasy ears, no horns, no armor. Bust portrait centered inside a square navy background with a subtle amber stepped pixel frame; generous crop-safe margin for circular Telegram avatar. Crisp deliberately chunky pixel clusters, restricted palette navy, ivory, silver white, muted amber, small rose accents. Elegant office-game character rather than baby chibi. No text, no letters, no logo, no watermark. Clean recognizable silhouette at small sizes. Output one square avatar image.

## Sticker prompt template (one call per pose)

Reference: generated Handy avatar. `transparent_background: true`.

Use case: stylized-concept. Asset type: one individual Telegram static sticker, isolated on genuinely transparent background. The attached image is an IDENTITY REFERENCE only. Generate ONE NEW sticker of exactly the same adult Handy office woman: short straight WHITE bob hair, warm amber eyes, white collared button-up shirt, dark charcoal office skirt. Pose and emotion: {pose} Preserve recognizable face, hair, clothing colors across the set. High quality crisp 16-bit pixel-art, deliberately chunky pixel clusters, simplified sticker-friendly office-game chibi proportions but clearly adult. Waist-up or three-quarter body composition, centered entire pose, 12 percent transparent padding on all edges; a clean ivory pixel-outline around the silhouette, tiny dark navy shadow directly on outline only. No square background, no scene, no avatar frame, no lettering, no words, no watermark. Props minimal and only as specified. Avoid anatomy errors, extra hands, long hair, gray/dark hair, fantasy accessories. Output exactly one sticker, no contact sheet.

Poses substituted verbatim:

- hello: Warm greeting, raises one hand in a small friendly wave, slight smile.
- done: Confident satisfied smile, holds a clipboard with a large green pixel checkmark, other hand thumbs up.
- working: Focused on typing on a small dark navy laptop held on desk-height, determined concentrating expression, tiny amber pixel spark.
- reminder: Holds a small calendar tile with a simple clock icon, raises index finger as a gentle reminder, attentive expression.
- confused: Cute but adult puzzled expression, head slightly tilted, one hand by chin, small amber pixel question mark floating nearby.
- thanks: Smiles with eyes gently closed, both hands around a small amber heart in front of chest, grateful expression.

## Cool-expression revision (cool-v2)

Built-in image_gen edit, preserving the original subject and artwork. Original files retained under `warm-v1`.

Avatar edit prompt:

Use case: identity-preserve. Edit this avatar with ONE subtle change: make Handy's facial expression a little cooler, reserved and professionally aloof. Slightly half-lidded calm amber eyes, a small neutral closed mouth instead of smiling, remove the rosy blush. She should look composed, competent and quietly confident, not angry, hostile, sad or mean. Preserve exactly the adult woman's identity, short WHITE bob haircut, white collared button-up office shirt, pose, skin tone, amber eyes, navy background, amber stepped pixel frame, square composition and crisp pixel-art treatment. No new accessories, no words, no watermark. Make the facial adjustment restrained, not exaggerated.

Sticker edit template: Image 1 = original individual sticker, Image 2 = cool-v2 avatar as expression reference. transparent_background=true.

Use case: identity-preserve. Image 1 is the sticker EDIT TARGET. Image 2 is a FACIAL EXPRESSION REFERENCE (the same woman with the desired cool reserved expression). Make only a subtle facial-expression adjustment to sticker 1 so Handy looks cooler, calm, professional and slightly aloof. {note} Reduce visible rosy blush to almost none. Match the relaxed half-lidded amber eyes and composed adult face in reference 2, never angry, rude, hostile or melancholy. Preserve the exact identity, short WHITE bob hair, white collared office shirt, charcoal skirt, existing pose, hands, all props and symbols, ivory pixel-outline, framing and crisp pixel-art rendering of image 1. Do not borrow the navy background or frame from image 2. Output ONE isolated sticker with genuinely transparent background; do not add text, watermarks, a scene or additional objects. Keep generous transparent padding. A light touch: colder by one notch, not a different character.

Notes substituted verbatim:

- hello: A calm, understated greeting, neutral small mouth.
- done: Quiet confidence on completing work; no broad grin.
- working: Focused and composed, not angry or furrowed.
- reminder: Matter-of-fact gentle reminder; closed neutral mouth.
- confused: Skeptical and thoughtful, one eyebrow slightly lifted, not anxious or sad.
- thanks: Restrained gratitude, eyes softly half open, the faintest small smile rather than a beaming closed-eye grin.
