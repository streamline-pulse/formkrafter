# Handoff — formkrafter

Mis à jour le 2026-11-29. Aucun secret dans ce fichier (publication npm / PyPI par les secrets GitHub du dépôt).

## État en une ligne

La copie locale de `main` a **divergé** : 2 commits non poussés (`eaa0c58`, `70621f8`) et **63 commits de retard** sur `origin/main` (core en 0.38.x, port Python 0.3.0, port Rust 0.1.1 au 2026-11-28). Ce commit embarque les 28 fichiers en cours (acorn chargé à la demande + tailles re-mesurées dans la doc), écrits sur l'ancienne base 0.32.1.

## Rôle du dépôt

FormKrafter, constructeur et moteur de formulaires open source (MIT, dépôt public) : `packages/core` (spec, validation, règles JsonLogic, bac à sable JS), `packages/wc` (web components Stencil : rendu, builder, éditeur de règles), `packages/react`, `packages/vue`, `packages/react-native`, `python/` (validation côté serveur, parité par fixtures), `docs/` (Astro/Starlight en/fr, landing), `examples/`, `e2e/` (Playwright, baselines visuelles).

Utilisé par `streamline-pulse-api`, `-flow`, `-desk`, `-portal` (0.33.0 en local, 0.38.1 sur l'API distante) et par Pulse Insight (0.20). Les dossiers `formkrafter-*` à côté sont des worktrees de ce même dépôt sur des branches de fonctionnalité (voir la dernière section).

## Branches et déploiement

| Branche | Rôle |
| --- | --- |
| `main` | intégration ; PR depuis des branches de fonctionnalité |
| `changeset-release/main` | PR de version ouverte par changesets |

- `ci.yml` (push `main` + PR) : tests, lint, build, budgets de taille (`scripts/size-check.mjs`), smoke ESM.
- `release.yml` : au merge de la PR de version, publie les paquets `@streamline-pulse/formkrafter-*` sur npm.
- `python-release.yml` : sur tag `py-v*`. `docs.yml` / `deploy-examples.yml` : quand `docs/**` / `examples/**` changent. `ai-profile.yml` sur les branches qui l'ont.
- PR externe ouverte : #69 « ci(release): skip a version the registry has already accepted » (fork `horacioskrp`, 2026-11-29).

## Travail récent

- Sur `origin/main` (pas dans la copie locale) : durcissement du bac à sable des règles JS (`f062be5`, 2026-11-25) puis schémas non compilables refusés et motifs en temps linéaire (`d587420`, 2026-11-28) ; budget de taille du core porté à 110 Ko (`7258853`) ; port Rust (`7e5507c`) et mise en commun de la structure des trois implémentations ; Python 0.3.0.
- 2026-11-10 (PR #54 à #64, mergées) : lignes denses, select cherchable / effaçable et sur une ligne, profil IA strict pour les sorties structurées OpenAI, happy-dom 21.0.4 (GHSA-834v-8h66-3h79), polish design, CI par chemins.
- 2026-11-04 : paquet Python 0.1 / 0.2 (validation, règles JsonLogic, identifiants).
- Session « Charger acorn à la demande » : core initial de 104,3 à 70,6 Ko gzip, wc de 108,6 à 75,1 Ko ; acorn (~34 Ko) téléchargé seulement si un formulaire contient du JavaScript. Tests, lint, build, smoke ESM et budgets passaient sur l'ancienne base.
- Session « Re-mesurer les tailles » : ~130 Ko pour builder et rendu confirmé dans Chromium headless ; CSS 2,9 Ko ; éditeur de code ~170 Ko ; page avec règle JS ~165 Ko.

## Commits locaux non poussés (embarqués dans cette branche)

- `eaa0c58` feat: content bricks, rating/yes-no/consent/country inputs and phone country codes — **absent de `origin/main`** (par exemple `packages/core/lib/utils/countries.ts` n'y existe pas). Travail à récupérer.
- `70621f8` feat(python): formkrafter for Python backends… — variante locale de `da6891c`, déjà mergé sur `origin/main` sous une autre forme ; probablement à abandonner au rebase (à confirmer).

## Changements en cours inclus dans ce commit

Acorn à la demande (core, wc, react-native) :
- `.changeset/acorn-on-demand.md` (nouveau, minor core / wc / react-native)
- `packages/core/lib/js-runtime.ts`, `packages/core/lib/services/js_runtime.ts`, `packages/react-native/lib/js-runtime.ts` (nouveaux)
- `packages/core/__tests__/js-runtime.test.ts`, `packages/wc/__tests__/js-on-demand.test.ts` (nouveaux)
- `packages/core/lib/brick/utils.ts`, `packages/core/lib/index.ts`, `packages/core/lib/services/js_runner_service.ts`, `packages/core/lib/services/sandbox_interpreter.ts`, `packages/core/lib/services/unsafe_js_runner_service.ts`, `packages/core/package.json`, `packages/core/README.md`
- `packages/wc/src/components/fk-form-render/fk-form-render.tsx`, `packages/wc/src/components/fk-rules-editor/fk-rules-editor.tsx`
- `packages/react-native/lib/bricks/select.tsx`, `packages/react-native/lib/engine/form-engine.ts`, `packages/react-native/package.json`
- `scripts/size-check.mjs` (coût initial + total avec chargements à la demande, deux budgets), `scripts/smoke-esm.mjs` (contrôle sous Node pur)
- `bun.lock`

Doc :
- `docs/src/content/docs/guides/rules.mdx`, `docs/src/content/docs/fr/guides/rules.mdx`, `docs/src/content/docs/reference/packages.mdx`, `docs/src/content/docs/fr/reference/packages.mdx`
- `docs/src/content/docs/guides/formio-migration.mdx`, `docs/src/content/docs/fr/guides/formio-migration.mdx`, `docs/src/components/landing/LandingPage.astro` (tailles re-mesurées)

## À faire / points ouverts

1. **Rebaser sur `origin/main`** avant toute PR : 14 des fichiers en cours ont aussi été modifiés en amont, dont `sandbox_interpreter.ts`, `js_runner_service.ts`, `unsafe_js_runner_service.ts`, `index.ts` et `size-check.mjs` (conflits attendus avec le durcissement du bac à sable). Refaire ensuite les mesures et les budgets.
2. Récupérer `eaa0c58` (briques de contenu, notation, oui/non, consentement, pays, indicatifs) dans une branche propre depuis `origin/main` et ouvrir une PR.
3. API d'acorn à la demande : rupture pour les appels navigateur directs à `runSandboxed`, `evalBrickCode`, `validateJs` avant `await loadJsRuntime()` (documenté dans le changeset). Vérifier les consommateurs.
4. Doc : `reference/packages.mdx` (en et fr, ligne 61) annonce encore 1,6 Ko pour `styles.css` ; la valeur mesurée est 2,9 Ko. La ligne de méthodologie cite v0.33.0 par hypothèse : à remplacer par la version réellement publiée.
5. Port Python, lot 2 non porté (Form.io, `ops/`, récapitulatifs, unités, créneaux, formulaires imbriqués) ; le JavaScript personnalisé reste exclu côté serveur par décision.
6. Nettoyer les 7 worktrees ci-dessous : leurs branches sont toutes mergées, ils peuvent être retirés (`git worktree remove ../formkrafter-<nom>`) une fois vérifié qu'il ne reste rien dedans.

## Worktrees `formkrafter-*`

Les dossiers `formkrafter-*` du projet ne sont pas des clones mais des **worktrees git de ce dépôt** (même `.git`). Une branche n'existant qu'une fois par dépôt, la branche `handoff/2026-11-29` ne peut pas être recréée dans chacun : ils n'ont pas de handoff propre, leur état est consigné ici (au 2026-11-29, tous propres, rien de non poussé).

| Worktree | Branche | Tête | PR |
| --- | --- | --- | --- |
| `formkrafter-layout` | `fix/layout-hidden-fields` | `772e938` | #51, mergée le 2026-11-08 |
| `formkrafter-ci` | `chore/ci-triggers-and-python-release` | `08718ec` | #54, mergée le 2026-11-10 |
| `formkrafter-dense` | `feat/dense-rows` | `7595c23` | #55, mergée le 2026-11-10 |
| `formkrafter-ai` | `feat/ai-strict-profile` | `2b20e37` | #56, mergée le 2026-11-10 |
| `formkrafter-happydom` | `chore/happy-dom-21` | `6bcf881` | #58, mergée le 2026-11-10 |
| `formkrafter-cdnpin` | `fix/e2e-unpublished-cdn-pin` | `e164d29` | #61, mergée le 2026-11-10 |
| `formkrafter-design` | `fix/select-one-line-and-showcase` | `c8da6f5` | #64, mergée le 2026-11-10 |

## Sessions sources

- Charger acorn à la demande dans formkrafter-core — claude://claude.ai/epitaxy/local_ad32d957-8c12-436f-a430-7f9bd4c6cfd1
- Re-mesurer les tailles doc FormKrafter — claude://claude.ai/epitaxy/local_d278dda5-8552-480e-af5f-8b0031c05a18
- Package Python FormKrafter backend — claude://claude.ai/epitaxy/local_068c53ff-8900-4207-b3c0-c14c38dc2cc0
- FormSG exploration — claude://claude.ai/epitaxy/local_6238a2e6-7b24-40b7-b637-7a91d8cbb891
- Fonctionnalités, bugs et design — claude://claude.ai/epitaxy/local_7fe918e1-573e-42ff-a1ac-3b1f56350a25
