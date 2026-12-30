---
name: surgepix-upscale-image
description: Enhance or upscale an existing photo, product image, screenshot or illustration. Use for denoising, sharpening, reducing compression artifacts or increasing resolution while preserving composition. Do not use to extend the frame, enlarge only the subject, or generate new art.
---

# AI Image Upscaler

Use Node.js 18+ with SURGEPIX_API_KEY and the configured SURGEPIX_BASE_URL. Run from this skill directory.

```sh
node scripts/upscale_image.mjs --reference ./photo.png
node scripts/upscale_image.mjs --reference ./photo.png --prompt "Denoise at original size"
node scripts/upscale_image.mjs --reference ./photo.png --size 1800x1200 --count 2 --nowait
node scripts/upscale_image.mjs --task-id task_012345abcdef --task-id task_123456abcdef
```

- Resolve one static PNG, JPEG or WebP per source. Ask for a missing or ambiguous source. Use a local path or HTTP(S) URL. Pass the actual result image and new request for revisions. Optional --session-id is for filing only.
- Use --prompt for quality, preservation or scale requirements. Clarity alone keeps dimensions. An image alone or a general upscale defaults to doubling both dimensions. If a default or requested scale would exceed 3840px on the long edge, the service caps the output at that edge, preserving the aspect ratio. A 4K source (3840px long edge) keeps its dimensions. Larger sources are proportionally reduced to 4K before enhancement. If a successful result contains `notice`, tell the user in their language that the maximum supported resolution is currently 4K. For a batch, check each task and mention the limit once. Only use --size for explicit final pixels matching the original ratio. Confirm conflicting dimensions, factors or instructions before submitting. Never guess illegible text or promise recovery of lost details.
- Use --count for the requested positive number of versions per source. Each output gets a separate task. For multiple sources submit each with --nowait, then query all original IDs in source and version order with repeated --task-id. Never resubmit a processing task.
- Return the real download URL for one image or the returned ZIP for multiple images. Report failed counts and preserve successful results even on a nonzero exit. If all fail, give the error without an empty archive.
