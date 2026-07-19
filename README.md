# CineFlow AI Studio

A mobile-first cinematic video project studio that plans stories into 5–10 second scenes, generates clips with a free Hugging Face ZeroGPU provider, stores completed media locally in the browser, and joins available scenes into a WebM movie draft.

## Temporary free AI provider

The app is connected to the public Hugging Face Space:

- Provider: Hugging Face ZeroGPU
- Model Space: `Lightricks/LTX-2-3`
- Scene length: 5–10 seconds
- Project length cap: 15 minutes

Free GPU quota is limited. The queue saves every completed scene locally, so generation can be stopped and resumed later.

## Use from a phone

1. Create a free Hugging Face account.
2. Open Hugging Face Settings → Access Tokens.
3. Create a token with **Read** permission.
4. Deploy this project to Netlify.
5. Open the deployed site, create a movie, and go to **Settings**.
6. Paste the token beginning with `hf_` and save it.
7. Paste the script, choose 5–10 second clip length, and plan the scenes.
8. Generate one scene or use **Generate pending**.

The token is saved only in that browser's local storage and is sent directly to Hugging Face when generating.

## Local storage warning

Projects, reference images, and generated clips use IndexedDB. Clearing browser/site data may delete them. Export the project JSON regularly. Large 15-minute projects may exceed mobile storage or memory.

## Development

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
```

## Netlify deployment

The included `netlify.toml` uses:

- Build command: `npm run build`
- Publish directory: `dist`

Upload the repository to GitHub and connect it to Netlify. No paid database is required for this local-first version.

## Known limitations

- Hugging Face free ZeroGPU time is limited and shared.
- Public Spaces may be busy, sleeping, updated, or temporarily unavailable.
- A 15-minute movie requires roughly 90 clips at 10 seconds or 180 clips at 5 seconds.
- The generation queue only continues while the page remains open.
- Local WebM rendering can fail on low-memory phones for long timelines.
- Character consistency improves when the same reference image and detailed character description are used, but it is not guaranteed.
