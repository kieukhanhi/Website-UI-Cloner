# Website UI Cloner — project rules

- Write only to `kieukhanhi/Website-UI-Cloner`, branch `main`. Check the destination before every write. No additional branches, pull requests, repositories, or force pushes.
- Never modify any other repository, production site, database or backend. No need to read escvn-astro.
- Output only standalone HTML, CSS, JavaScript and authorized assets; no Astro, React, Vue or Figma. Preserve the reference site's frontend as closely as possible.
- Capture only authorized pages and resources. Do not bypass authentication, submit forms automatically, or perform state-changing actions. Keep sessions, secrets, private captures and unapproved assets out of Git, especially because this repository is public.
- Implement only the approved step; report actual test/CI results and obtain acceptance before the next step.
- Step 1: local dashboard, Windows install/start, CI. Step 2: scan/capture. Step 3: clone. Step 4: preview/compare. Step 5: pack and end-to-end acceptance.

## V1.3 — GitHub Export and two-repository workflow
- Authorized original clones may be committed under `customers/<slug>/` in this repository via Export. Do not overwrite existing customer folders. Only reviewed HTML/CSS/JS and local assets, no workspace/reports or secrets. Public export requires explicit confirmation.
- During AI redesign, this repository is READ ONLY. The designated demo destination is `kieukhanhi/AI-Website-Design-Studio/main/customers/<slug>/demo-vN/`, with separately authorized writes. No other repository is in scope. See `docs/ai-design-studio/AGENTS.md` for the destination rules template.
