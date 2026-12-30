---
name: surgepix-generate-product-white-background
description: >-
  Create white-background product photos for ecommerce listings and catalogues, 商品白底图 or 白底主图. For transparent cutouts use surgepix-remove-background.
---

# SurgePix White Background Generator

Use Node.js 18+ with SURGEPIX_API_KEY and SURGEPIX_BASE_URL from SurgePix setup. Keep the user's language and original label text.

## Prepare one product

- Specify no shadow or a light contact shadow if requested. For background-only changes explicitly retain the original position, framing and light. Clarify a listing image without a confirmed background goal.
- Repeat --reference for multiple views of the same SKU or a confirmed set. Keep packaging together when requested. Separate colors and variants unless the user requests a set. Confirm ambiguous grouping, unseen details or product changes.
- Use explicit product descriptions for concepts. Request photos when a specific SKU must match. For edits include the target image and original product photos, describe each role, changes and all retained requirements. --session-id only groups results.
- Pass a local file or HTTP(S) URL for each reference. Local files upload once. Confirm conflicting quantity or size instructions before submitting.

## Run

```bash
node scripts/generate_product_white_background.mjs --reference ./product.jpg --prompt "Keep the label and packaging on pure white, no shadow"
node scripts/generate_product_white_background.mjs --prompt "A matte blue ceramic mug" --size 1024x1024 --count 3 --nowait
```

Supply --prompt or a product reference. --size defaults to 1024x1024. --count defaults to 1 and must be a positive integer within SURGEPIX_PRODUCT_MAX_COUNT (default 9). Each output uses one task. Write --prompt for one continuous photograph only. Never put the batch count, a panel layout or a list of separate shots into one prompt. Keep the quantities of products in a set intact. For different products or briefs submit separate --nowait calls and combine the resulting IDs in delivery order.

## Deliver

The default waits for results. --nowait returns task IDs immediately. Resume processing or interrupted tasks with `node scripts/generate_product_white_background.mjs --task-id ID1 --task-id ID2` using the original IDs. Never resubmit pending tasks.

Check each available image for split panels or collages. Report invalid results without silently cropping or resubmitting them. For a single successful task return the actual image download. For multiple successful images return only the ZIP link from the task query with success and failure counts. The ZIP preserves the original task numbers. Partial results contain successful images in request order. Report errors even on nonzero exit. If all fail, report failure without a ZIP. If packaging fails, retry with the same IDs. Never invent a link.
