# Morning notes — LocalMind

Everything below was done overnight without blocking on you. These are the few things that are yours to decide or do.

## Your actions
- [ ] **Post on LinkedIn**: the text is in `LINKEDIN_POST.md`. Attach `docs/demo.gif` (or a screen recording). Nothing was posted for you.
- [ ] **Try the live site** in Chrome or Edge on your laptop: https://localmind-tawny.vercel.app. The first model load downloads about 665 MB; after that it's cached.
- [ ] Optional: pin the repo on your GitHub profile, and add a custom domain in Vercel if you want a nicer URL. The current URL is `localmind-tawny.vercel.app`, because `localmind.vercel.app` belongs to someone else.

## Decisions I made (easy to change)
- **Default model: Llama 3.2 1B** (~64 tok/s). Qwen 2.5 1.5B gives more accurate answers but runs at ~26 tok/s, so it's the second option in the model picker.
- **UI stack**: shadcn/ui (Radix, "nova" preset) + Motion (Framer Motion) + sonner toasts + canvas-confetti. The design is dark only, by choice.
- **Confetti** fires only on two milestones: sample docs indexed, and the model ready for the first time in a session. It is skipped entirely for `prefers-reduced-motion`.
- `.npmrc` has `legacy-peer-deps=true`. The create-next-app 16 scaffold pins eslint 10, but eslint-plugin-react's peer range stops at 9, so Vercel's `npm install` failed without it.
- In this repo only, git uses `gh` as its credential helper (`git config --local credential.helper`). Global config is unchanged.

## Known limitations
- The 1B model occasionally repeats a citation or leaves out the `[n]` markers on long summaries. A post-processor handles the common cases, and the Qwen 1.5B option is noticeably better.
- WebGPU on Firefox and Linux is still patchy, so those users get the retrieval-only fallback (still useful, with cited quotes).
