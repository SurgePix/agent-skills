---
name: surgepix-generate-gif
description: >-
  Generate animated GIFs from a text description or one still image with SurgePix. Use for GIF creation, animated stickers, loops, 生成动图 or 让图片动起来. Exclude still photos of action, questions about GIFs, negations, video conversion, editing an existing GIF, or assembling storyboard frames.
---

# SurgePix GIF Generator

Run with Node.js and the existing SurgePix setup (SURGEPIX_API_KEY and SURGEPIX_BASE_URL). Keep the user's language in the prompt and reply.

## Prepare the animation

- Describe subject, scene, movement, pace, what must stay still and loop transition. For an unspecified movement choose one gentle natural motion. Preserve labels, proportions, colors, anatomy and framing. Never invent the hidden side of a product.
- Supply zero or one original still. If several are provided, confirm the target or separate outputs. For separate sources run once per source. Do not stitch them.
- Resolve follow-ups against the requested result and pass the full revised brief, original still and unchanged settings again. A session ID only groups results. Never pass a previous GIF as a still.
- Confirm conflicting duration, orientation, unsupported inputs or exact timing before submitting. Never substitute a static image.

## Run

```bash
node scripts/generate_gif.mjs --prompt "A small kite sways gently in a seamless loop"
node scripts/generate_gif.mjs --reference ./mascot.png --prompt "Make the mascot wave in place, seamless loop" --frame-count 10 --frame-duration-ms 300 --duration 3
node scripts/generate_gif.mjs --prompt "一只猫眨眼，固定镜头" --count 3 --size 512x512 --nowait
```

| Flag | Meaning |
| --- | --- |
| --prompt | Required subject and motion |
| --reference | Optional JPEG, PNG, WEBP or SVG path or URL. Local files upload once |
| --frame-count | Integer 2–16, default 9 |
| --frame-duration-ms | 20–2000 ms, rounded to nearest 10 ms, default 200 |
| --duration | Target seconds per loop. Omit unspecified fields. Duration alone prefers an exact solution near 9 frames. With frames, compute and round the delay. With delay, require integral frames. Check actual seconds after rounding. Default 1.8 s |
| --size | auto or WxH in multiples of 16, e.g. 768x1024 portrait. Respect the pixel budget |
| --count | Positive integer. One independent task per GIF |
| --session-id | Optional archive ID |
| --nowait | true returns immediately, false polls by default |

## Deliver results

For processing or interrupted polling, query the **original** IDs, never resubmit. Run `node scripts/generate_gif.mjs --task-id <id1> --task-id <id2>` with the whole batch to resume and package. Use surgepix-query-task for an individual status check. Preserve all task IDs and session IDs.

For a single success show the real GIF download URL and actual duration. For multiple successful GIFs show only the ZIP link from the task query and the success and failure counts. If only one succeeds, return that GIF and report any failures. Report partial or complete failures including the returned errors, even on nonzero exit. No successful GIF means no ZIP. If packaging fails, retry packaging with the original task IDs. Never invent a URL or claim a pending job succeeded.
