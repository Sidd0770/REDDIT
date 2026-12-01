---
title: MediaRecomm Classifier
emoji: 🏷️
colorFrom: red
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# MediaRecomm post classifier

FastAPI service used by the MediaRecomm backend to tag posts.

- `POST /analyze` — `{title, desc}` → category + topics (one call)
- `POST /classify`, `POST /topics` — the two halves separately
- `GET /health`

Zero-shot classification with `facebook/bart-large-mnli`, keyword topics with KeyBERT.
The header above is the Hugging Face Spaces config; this folder is pushed as-is to the Space.
