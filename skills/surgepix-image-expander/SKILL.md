---
name: surgepix-image-expander
description: Extend a static image beyond its borders using AI outpainting. Use for uncropping, expanding backgrounds, extra copy space beyond the frame, 图片扩图 or 向外补画.
---

# SurgePix Image Expander

Use Node.js 18+ and the SurgePix setup credentials SURGEPIX_API_KEY and SURGEPIX_BASE_URL.

## Decide what to expand

- Confirm a single static source per invocation. Ask for the file or clarify the target if several images are ambiguous. Process separately when explicitly requested. Never take a GIF or video's first frame or silently flatten transparency.
- Expand only beyond the original borders. Preserve the subject, logos and text. If expansion would exceed the 4K canvas limit, the service first reduces the source proportionally to fit the requested scale and ratio. Keep the expansion range and anchor unchanged. Generated surroundings are interpretations. For cropping, in-frame edits or resolution enhancement, choose a different tool. For ambiguous “make bigger” or “16:9”, clarify whether to add new content.
- Use the user's language in --prompt. Include all requested dimensions, ratio, scale, direction, anchor, new content and quantity there. Do not pass separate settings. With no instructions the canvas grows 1.5x at the original ratio, centered. Ratio alone uses the smallest enclosing canvas. Extend right places the original on the left. Ask about conflicts before spending credits.
- For multiple variants of one source, use an explicit phrase such as “generate 2 images” or “生成两张” in the prompt. The script submits one task per output (up to nine per batch). For separate sources or distinct requirements submit independently with --nowait and query their IDs together.

## Run

~~~bash
node scripts/image_expander.mjs --reference ./photo.jpg
node scripts/image_expander.mjs --reference ./photo.jpg --prompt "扩成16:9，只向右延伸海面，生成两张" --nowait
node scripts/image_expander.mjs --task-id task_000000000001 --task-id task_000000000002
~~~

Pass local PNG, JPEG or WebP files or HTTP(S) image URLs. For revisions pass the chosen image again with the complete new prompt. --session-id only groups results. Keep task IDs and poll in order after a timeout. Never regenerate to retry a download. Report processing separately from success. Share the returned PNG for one success or the server ZIP for several successes. On partial failure share the available download and report failed items even with a nonzero exit. All failed means no download.
