# Capabilities Inventory — Plugins, Skills, Connectors

Snapshot of what is loaded in this Claude Code cloud session (2026-12-16).

---

## 1. Connectors (claude.ai MCP servers) — connected

| Connector | What it does |
|---|---|
| Canva | Create/edit/export designs, brand templates, AI images, videos |
| Claude Docs | Create and edit living docs (tabs, comments, charts) |
| claude-artifacts | Publish/read artifact pages, files, assets, comments, artifact databases |
| claude-code-remote | Sessions, environments, scheduled tasks, repos, PR subscriptions, credentials |
| Cloudflare Developer Platform | D1, KV, R2, Hyperdrive, Workers (deprecated server) |
| Context7 | Up-to-date library/framework documentation |
| Exa | Web search, web fetch, research agent runs |
| Figma | Read/write designs, FigJam, Code Connect, shaders, Weave, diagrams |
| Firecrawl | Web/developer/gov/research search, scrape, Alexandria data providers, agent jobs |
| GitBook | Sites, spaces, pages, change requests, OpenAPI specs, analytics |
| Glitchless | Game observability (errors, performance, funnels, revenue, dashboards) |
| Google Calendar | List/create/update/delete events, suggest times |
| Hostinger | Hosting, domains, WordPress, VPS, databases, deploys |
| Perplexity Computer | Import Claude dashboards, thread assets |
| Remote Desktop Commander | Files, processes, search on an authorized device |
| Render | Services, Postgres, Key Value, cron jobs, workflows, blueprints, logs |
| Replit | Create/update/publish apps from prompts |
| Supabase | Projects, SQL, migrations, branches, edge functions, logs |
| Vercel | 200+ tools: deployments, projects, env, domains, flags, sandbox, CI, AI Gateway, firewall |
| v0 | Chats, generated apps, deploys, webhooks |
| anime-story-video | Generate anime story videos (ManyMotions) |
| Sketchfab | Proxy-authenticated API host (api.sketchfab.com) |

## 2. Plugin MCP servers

**Connected:** agentone-token-compression, animatedwebs, bio-research (bioRxiv, ClinicalTrials, Consensus, PubMed), brainstorm-context-map, context-handoff, legal-builder-hub (Google Drive), paperswithcode

**Now connected:** github, bio-research (chembl, ot), browser-use, clean-architecture, desktop-commander, firebase, forge, god-prompt-mcp, graph-indexer, opencode-subagent-mcp, parallax-threejs (chrome-devtools, playwright, threejs-devtools), playwright, token-usage

**Need authentication (sign in via claude.ai connector settings):** atlassian, awesome-repositories, bio-research (biorender, synapse, wiley), cloudflare, context7 (plugin copy; the claude.ai Context7 connector works), design (intercom), engineering (datadog, pagerduty), enterprise-search (guru), huggingface-skills, legal-builder-hub (Lawve AI), major, neon, playdrop, productivity (atlassian, clickup, linear, monday, notion, slack), rls-schema-explorer (supabase), screenbrowser, search1api, spaitial-ai, superwall, ui-design-review (uxkin), vertiso-memory, video-upscaler, voice-cleaner, wix, xmemo

**Failed to connect:** bio-research:owkin and productivity:asana (auth server incompatible), dart-flutter, gortex, story/claudestory (executable missing), parallax-threejs:spector and sysml-copilot (connection closed), appfoyer (API key rejected), engineering:github (registration refused, but the main `github` server works), Unblocked (protocol error)

---

## 3. Plugins and their skills

- **10x-Team**: 10x-team, cto, dba, devops-engineer, engineering-manager, principal-architect, product-manager, qa-engineer, sde, security-engineer, senior-engineer, sre, staff-engineer
- **21st**: 21st-ui
- **active-memory**: amcheckpoint, amcodeword, amhandoff, amhelp, amsetup
- **agent-architecture-designer**: a11y-audit, a11y, ab-test-lab, api-modern, bento-redesign, bug-hunt, cascade, code-onboarding, content-social, content, data-analysis-pipe, data-pipe, decision-research, deep-five-minds, deep-research-swarm-pro, deep-research-v2, deep, design-sys, devops-cicd, docs-portal, feature-sprint, five-minds-strategic, five-minds, full, fullstack-premium, growth-campaign, incident-war-room, k8s-deploy, kariera, kb-constructor, kuchmistrz, landing-page, legacy, microservices, migration-crew, mlops, mobile-app, obs-slo, perf-boost, perf-squad, pitch-deck, plan-exec, prd-to-launch, product-discovery, quick-fix, rag-app, recon, reflect, research, review, saas, security-multi-vector, security, soc2-sweep, solo, standard, startup, tech-writing-pipe, test-suite, trio, ui-overhaul, voice
- **agent-army**: agent-army
- **agent-protocols**: build, code-simplify, plan, review, ship, spec, test, api-and-interface-design, browser-testing-with-devtools, ci-cd-and-automation, code-review-and-quality, code-simplification, context-engineering, debugging-and-error-recovery, deprecation-and-migration, documentation-and-adrs, frontend-ui-engineering, git-workflow-and-versioning, idea-refine, incident-response-and-postmortems, incremental-implementation, internationalization-and-localization, karpathy-guidelines, performance-optimization, planning-and-task-breakdown, research-spike-and-poc, security-and-hardening, shipping-and-launch, source-driven-development, spec-driven-development, test-driven-development, using-agent-skills
- **agentic-council**: council, brainstorm, deepen, handover, ship, finance-council, people-council, revenue-council, a11y-audit, i18n-review, interaction-design, journey-mapping, ml-workflow, pipeline-design, schema-evaluation, api-design, codebase-context, distributed-patterns, schema-design, design-system-architecture, motion-design, visual-audit, adr-template, changelog-design, documentation-plan, crypto-review, pqc-readiness, protocol-analysis, e2e-testing, pattern-analysis, testing-strategy, finance-close-checklist, finance-controls-audit, finance-journal-entries, finance-reconciliation, finance-tax-research, finance-variance-analysis, audit-trail-design, compliance-review, data-classification, growth-engineering, messaging-strategy, monetization-design, cost-analysis, deployment-plan, finops-analysis, observability-design, ai-evaluation, prompt-engineering, rag-architecture, device-integration, navigation-design, platform-audit, formal-spec, invariant-analysis, competitive-analysis, enterprise-search-strategy, library-evaluation, technology-radar, embedded-architecture, fleet-management, protocol-design, edge-case-enumeration, failure-mode-analysis, threat-model, analytics-design, impact-estimation, mvp-scoping, caching-strategy, load-modeling, performance-audit, hw-sw-boundary, isolation-review, kernel-hardening
- **agentic-harness**: feedback, harness-feedback, harness-review, harness-setup, spec-advisor, tracker-advisor
- **agentone-token-compression**: compress, optimize_dashboard, optimize, tokens-config, tokens-off, tokens-on, tokens-reset, tokens, agentone-token-compression
- **agentvfx**: agentvfx
- **ai-governance-legal**: ai-inventory, aia-generation, cold-start-interview, customize, matter-workspace, policy-monitor, policy-starter, reg-gap-analysis, use-case-triage, vendor-ai-review
- **ai-mentor**: mentor
- **animatedwebs**: background, browse, component, design, gradient, hero, request, save, site, style, animatedwebs-backgrounds, animatedwebs-components, animatedwebs-design, animatedwebs-gradients, animatedwebs-hero, animatedwebs-site, animatedwebs-style
- **anthropic-skills**: android-widget-builder, artifact-emulator, built-in-browser, chrome-browser, computer-use, deep-research, docs, docx, google-workspace, import-memory, iphone-widget-builder, morning, pdf, pptx, skill-creator, xlsx
- **appfoyer**: store-ready
- **atlassian**: assess-release, atlassian-design, atlassian-mcp-code-search, before-you-start, capture-tasks-from-meeting-notes, catch-up, decision-trace, dependency-map, generate-status-report, how-it-works, jira-sprint-dashboard, search-company-knowledge, spec-to-backlog, teamwork-graph-context, triage-issue
- **audit-suite**: audit-as-a11y-eng, audit-as-backend-eng, audit-as-design-eng, audit-as-dx-eng, audit-as-frontend-eng, audit-as-perf-eng, audit-as-prod-readiness, audit-as-repo-maintainer, audit-as-structural-eng, audit-as-ux-eng, emil-design-engineering, full-audit, make-interfaces-feel-better, vercel-react-best-practices, web-animation-design, web-design-guidelines
- **awesome-repositories**: awesome-repositories
- **backbone-to-react**: plan, cobuildx-ai-backbone-to-react-migration
- **backend-design**: audit, design, explain-this-query, hunt-n-plus-one, review-migration, auth-and-authorization, boring-by-default, data-modeling-discipline, debugging-discipline, error-handling-as-design, idempotency-and-side-effects, migration-safety, observability-by-default, performance-and-scaling, query-discipline, security-discipline, testing-with-discernment, think-before-coding
- **beads-superpowers**: brainstorming, dispatching-parallel-agents, document-release, executing-plans, finishing-a-development-branch, getting-up-to-speed, memory-curator, project-init, receiving-code-review, requesting-code-review, research-driven-development, stress-test, subagent-driven-development, systematic-debugging, test-driven-development, using-git-worktrees, using-superpowers, verification-before-completion, write-documentation, writing-plans
- **bio-research**: instrument-data-to-allotrope, nextflow-development, scientific-problem-selection, scvi-tools, single-cell-rna-qc, start
- **brainstorm-context-map**: context-map, map-this
- **canva**: canva-agent-guide, canva-autofill, canva-brand-check, canva-bulk-create, canva-cli, canva-create-flyer, canva-design-feedback, canva-edit-design, canva-implement-feedback, canva-instagram-post, canva-product-ad, canva-resize-for-social-media, canva-social-media-campaign, canva-template-autofill-setup, canva-thumbnail-maker
- **claude-code-setup**: claude-automation-recommender
- **claude-context-optimizer**: cco, cco-anatomy, cco-budget, cco-claudemd, cco-clean, cco-coach, cco-config, cco-digest, cco-doctor, cco-export, cco-git, cco-overhead, cco-pack, cco-patterns, cco-replay, cco-report, cco-roi, cco-shield, cco-task, cco-templates, cco-tools, smart-loader
- **claude-jev**: jev
- **claude-security**: attack-surface-analysis, claude-security, hosted
- **cloudflare**: agents-sdk, artifacts, basin, cf-cli, cloudflare, cloudflare-app-bootstrap, cloudflare-email-service, cloudflare-one, cloudflare-one-migrations, durable-objects, flagship, frameworks-on-cloudflare, gateway-workers, k2, nextjs-on-cloudflare, programmable-flow-protection, sandbox-migrate-to-next, sandbox-next, sandbox-stable, turnstile-spin, web-perf, workers-best-practices, workers-development, workers-profiling, wrangler
- **code-review**: code-review
- **codex-dispatch**: codex-dispatch
- **codex-hud**: configure, costs-month, costs-today, costs-week, setup-key, setup, summary, uninstall, usage-month, usage-today, usage-week
- **context-compactor**: compact-plan, context-compactor
- **context-handoff**: handoff-resume, handoff-save, handoff-search
- **dart-flutter**: dart-add-unit-test, dart-build-cli-app, dart-collect-coverage, dart-fix-runtime-errors, dart-generate-test-mocks, dart-migrate-to-checks-package, dart-resolve-package-conflicts, dart-run-static-analysis, dart-setup-ffi-assets, dart-use-doc-examples, dart-use-ffigen, dart-use-path-package, dart-use-pattern-matching, dart-use-primary-constructors, dart-write-documentation, flutter-add-integration-test, flutter-add-widget-preview, flutter-add-widget-test, flutter-apply-architecture-best-practices, flutter-build-responsive-layout, flutter-fix-layout-issues, flutter-implement-json-serialization, flutter-setup-declarative-routing, flutter-setup-localization, flutter-use-http-package
- **databricks**: doctor, setup, databricks-agent-bricks, databricks-ai-functions, databricks-ai-runtime, databricks-aibi-dashboards, databricks-app-design, databricks-apps, databricks-apps-python, databricks-core, databricks-dabs, databricks-data-discovery, databricks-dbsql, databricks-docs, databricks-execution-compute, databricks-genie-agents, databricks-iceberg, databricks-jobs, databricks-lakebase, databricks-lakeflow-connect, databricks-metric-views, databricks-ml-training, databricks-mlflow-evaluation, databricks-model-serving, databricks-pipelines, databricks-python-sdk, databricks-serverless, databricks-serverless-migration, databricks-setup-local, databricks-spark-structured-streaming, databricks-synthetic-data-gen, databricks-unity-catalog, databricks-unity-gateway, databricks-unstructured-pdf-generation, databricks-vector-search, databricks-zerobus-ingest
- **design**: accessibility-review, design-critique, design-handoff, design-system, research-synthesis, user-research, ux-copy
- **design-skills**: accessibility-audit, design-critique, design-elevation, design-ops, design-systems, interaction-design, journey-mapping, ux-research, ux-strategy, ux-writing
- **design-superpowers**: creative, design, design-review, ds-consumer, ds-make, ds-manage, ds-producer, figma-setup, map-design
- **desktop-commander**: ai-tools-setup, computer-health-check, desktop-commander-overview, knowledge-base, obsidian-vault, terminal
- **engineering**: architecture, code-review, debug, deploy-checklist, documentation, incident-response, standup, system-design, tech-debt, testing-strategy
- **enterprise-search**: digest, knowledge-synthesis, search, search-strategy, source-management
- **equity-research**: catalysts, earnings-preview, earnings, initiate, model-update, morning-note, screen, sector, thesis, catalyst-calendar, earnings-analysis, idea-generation, initiating-coverage, sector-overview, thesis-tracker
- **feature-dev**: feature-dev
- **figma**: figma-3d-transforms, figma-code-connect, figma-code-workflows, figma-create-new-file, figma-design-to-code, figma-generate-design, figma-generate-diagram, figma-generate-library, figma-generative-plugins, figma-implement-motion, figma-shaders, figma-spec, figma-swiftui, figma-use, figma-use-figjam, figma-use-motion, figma-use-slides
- **figma-to-code**: implement, figma-to-code
- **firecrawl**: skill-gen, firecrawl, firecrawl-agent, firecrawl-crawl, firecrawl-developer-index, firecrawl-download, firecrawl-interact, firecrawl-map, firecrawl-monitor, firecrawl-parse, firecrawl-research-index, firecrawl-scrape, firecrawl-search
- **forge**: forge, forge-status, forge-validate
- **frontend-design**: frontend-design
- **geoai**: arcgis-pro-automation, cartography-geoviz, change-detection, geo-data-engineering, geo-deep-learning, geoai-orchestrator, geostatistics-interpolation, google-earth-engine, mcda-suitability-analysis, ml-experiment-standards, movement-trajectory, network-accessibility-analysis, point-cloud-lidar, postgis-spatial-sql, remote-sensing-analysis, spatial-statistics, swe-devops-standards, terrain-hydrology
- **gitbook**: build-integration, configure-site, cr-create, cr-review, document-code-change, write-docs, write-openapi
- **god-prompt-mcp**: god-prompt
- **gortex**: gortex-debug, gortex-explore, gortex-guide, gortex-impact, gortex-refactor
- **harness-designing**: hd:learn, hd:maintain, hd:review, hd:setup
- **hostinger**: audit-hosting, connect-domain, deploy-to-hosting, hostinger-headless, maintain-wordpress, migrate-to-hosting, troubleshoot-website
- **huggingface-skills**: hf-cli, hf-cloud-aws-context-discovery, hf-cloud-python-env-setup, hf-cloud-sagemaker-deployment-planner, hf-cloud-sagemaker-iam-preflight, hf-cloud-sagemaker-production-defaults, hf-cloud-serving-image-selection, hf-mem, huggingface-datasets, huggingface-gradio, huggingface-papers, huggingface-spaces, huggingface-trackio, huggingface-vision-trainer, huggingface-zerogpu, train-sentence-transformers, transformers-js, trl-training
- **humanizer**: humanizer
- **image-generation**: image-generation
- **legal-builder-hub**: auto-updater, cold-start-interview, customize, disable, registry-browser, related-skills-surfacer, skill-installer, skill-manager, skills-qa, uninstall
- **major**: agent-builder, app-builder, debug-issue, new-project, skill-builder, using-apps, using-authn, using-connectors, using-frontend-data-table, using-webhooks, workflow-builder
- **mattpocock-skills**: diagnosing-bugs, tdd, prototype, research, domain-modeling, codebase-design, code-review, resolving-merge-conflicts, wizard, grilling, writing-for-agents
- **mcp-server-dev**: build-mcp-app, build-mcp-server, build-mcpb
- **megapowers**: autonomous-run, design-and-plan, evidence-research, grill-me, humanizing-prose, independent-review, mcp-setup, megapowers-doctor, orchestrating, safe-effects, systematic-debugging, test-first-implementation, upgrading-megapowers, verify-and-finish, writing-agent-instructions
- **meshy-3d-agent**: meshy-3d-generation, meshy-3d-printing, meshy-openclaw
- **minecraft-modding**: minecraft-modding
- **motion-reel**: motion-reel
- **neon**: neon, neon-ai-gateway, neon-auth, neon-functions, neon-object-storage, neon-postgres, neon-realtime
- **nvidia-skills**: nvidia-skill-finder
- **obsidian**: defuddle, json-canvas, knap, obsidian-bases, obsidian-cli, obsidian-headless, obsidian-markdown
- **omniout**: add-fallback, omniout
- **opencode-subagent-mcp**: delegate-to-opencode
- **paperswithcode**: pwc-mcp
- **parallax-threejs**: checkpoint, diff, export-report, init, memcheck, replay, ship-check, sweep, sync-view, qa-visual-test-harness
- **playdrop**: publish, playdrop-ai
- **plugin-dev**: create-plugin, agent-development, command-development, hook-development, mcp-integration, plugin-settings, plugin-structure, skill-development
- **productivity**: memory-management, start, task-management, update
- **project-artifact**: project-artifact
- **prompt-design**: prompt-design
- **prompt-master**: prompt-master
- **prompt-optimizer**: optimize
- **prompt-sharpener**: prompt-sharpener
- **remotion**: remotion-best-practices, remotion-captions, remotion-create, remotion-docs, remotion-interactivity, remotion-maps, remotion-markup, remotion-multimedia, remotion-render, remotion-saas, remotion-studio, remotion-upgrade
- **render**: check-render-status, deploy-to-render, render-background-workers, render-blueprints, render-cli, render-cron-jobs, render-debug, render-deploy, render-disks, render-docker, render-domains, render-env-vars, render-keyvalue, render-mcp, render-migrate-from-heroku, render-monitor, render-networking, render-postgres, render-private-services, render-sandboxes, render-scaling, render-static-sites, render-web-services, render-workflows
- **retrovise-export-guide**: retrovise-export
- **reverse-engineering**: reverse-engineering
- **rls-schema-explorer**: schema, rls-schema-explorer
- **roblox-dev**: luau-strict-typing, new-system, roblox-architecture, roblox-datastores, roblox-performance, roblox-security, roblox-testing, roblox-ui, setup
- **screenbrowser**: screenbrowser
- **search1api**: search1api
- **session-report**: session-report
- **skill-creator**: skill-creator
- **skill-doctor**: skill-doctor
- **spaitial-ai**: create-world, edit-world, export-mesh, manage-worlds
- **story**: story (go)
- **supermatt**: code-review, codebase-design, dependency-vetting, diagnosing-bugs, domain-modeling, grilling, pr, prototype, qa, research, resolving-merge-conflicts, tdd, writing-for-agents
- **superpowers**: brainstorming, diagnosing-superpowers, dispatching-parallel-agents, executing-plans, finishing-a-development-branch, receiving-code-review, requesting-code-review, subagent-driven-development, systematic-debugging, test-driven-development, using-git-worktrees, using-superpowers, verification-before-completion, writing-plans, writing-skills
- **superwall**: superwall, superwall-editor
- **swiftui-app-design**: flow, review, screen, swiftui-flows, swiftui-review, swiftui-screens
- **sysml-copilot**: sysml-copilot
- **text-to-cad**: cad, engineering-drawing, fea, pcb, print3d, render, robot-simulation, sendcutsend
- **token-saver**: token-saver, token-saver-archive, token-saver-clean, token-saver-config, token-saver-export, token-saver-snapshot
- **token-shield**: advisor, monthly, optimize, start, stats, token-audit, token-shield
- **token-usage**: report
- **ui-consistency**: accessibility, adjusting, conventions, decisions, design, finding-patterns, implementing, planning, values, verifying
- **ui-design-review**: compare, polish, review, ui-compare, ui-polish, ui-review
- **unity**: using-unity
- **unreal-engine-skills-for-claude-code**: create-toolset, unreal-mcp, unreal-skill
- **vanillajs-to-react**: plan, cobuildx-ai-vanillajs-to-react-migration
- **vectorlab-ux-skills**: ux-audit, spacing, typography, colour-palette, anti-slop, viewports, page-patterns, surfaces, forms, keyboard, icon-buttons, defaults, verbs, errors, labels, loaders, empty-states, motion, transitions, reduced-motion
- **vercel**: bootstrap, deploy, env, status, access-protected-vercel-deployment, ai-gateway, ai-sdk, auth, botid, build-agents, cdn-caching, chat-sdk, client-side-security, create-a-backend, custom-metrics, daemons, deployments-cicd, domains, env-vars, eve, flags-sdk, is-agentic, knowledge-update, marketplace, microfrontends, offload-to-sandbox, queues, react-best-practices, routing-middleware, runtime-cache, vercel-agent, vercel-ci, vercel-cli, vercel-connect, vercel-firewall, vercel-flags, vercel-functions, vercel-sandbox, vercel-schedules, vercel-services, vercel-storage, vercel-tracing, verification, workflow
- **vertiso-memory**: checkpoint, handoff, handoff-resume, wrap-up
- **video-shotcraft**: video-shotcraft
- **video-upscaler**: video-upscaler
- **voice-cleaner**: voice-cleaner
- **website-design**: design-system, landing-page, review-page, web-design-system, web-review
- **wix**: wix-app, wix-base44-connector, wix-design-system, wix-docs, wix-harmony-editor, wix-headless, wix-headless-cold-start, wix-headless-kit, wix-headless-replatform, wix-headless-templates, wix-manage, wix-readme, wix-replatform, wix-studio-two, wix-vibe-headless
- **xmemo**: audit-progress, brainstorm, distill-session, get-started, handoff-work, memory-steward, plan-project, resume-work, review-plan
- **zizi-skills**: adversarial-review, app-store, code-quality, data-analytics, database-optimization, debugging-and-error-recovery, deprecation-and-migration, design-assets, design-guide, done, find-skills, first-customers, frontend, git-sync, grant-writing, handoff, i18n, idea-refine, information-architecture, infrastructure, integrations, marketing, monitoring, orchestration, plain-language, planning, project-config, project-manager, research-methods, security-and-hardening, service-architecture, source-driven-development, status-update, tabler-ui, tdd-skill

## 4. Built-in / standalone skills

session-start-hook, vibe-security, dataviz, update-config, keybindings-help, code-review, simplify, fewer-permission-prompts, loop, claude-api, run, plugin-authoring, init, security-review

## 5. Skills served by connectors

- **Firecrawl**: firecrawl, brand-identity, business-contact-research, coupon-codes, design, enrich-lead, fantasy-sports, find-leads, firecrawl-deep-research, flights-and-hotels, job-postings, local-businesses, markets-and-filings, news-coverage, prices-and-plans, property-listings, read-docs, read-literature, seo-audit, shopping, video-transcripts
- **Context7**: context7-mcp
- **Hostinger**: audit-hosting, audit-vps, connect-domain, hostinger-connect, deploy-to-hosting, deploy-to-vps, edit-website-files, hostinger-headless, maintain-wordpress, make-website-agent-ready, migrate-to-hosting, provision-vps, secure-managed-app, secure-vps, set-up-managed-app, troubleshoot-managed-app, troubleshoot-vps, troubleshoot-website
- **Figma**: figma-3d-transforms, figma-add-prototyping, figma-code-connect, figma-code-workflows, figma-create-new-file, figma-design-to-code, figma-generate-design, figma-generate-diagram, figma-generate-library, figma-generative-plugins, figma-implement-motion, figma-shaders, figma-spec, figma-swiftui, figma-use, figma-use-figjam, figma-use-motion, figma-use-slides
- **Glitchless**: dashboard, instrument, triage
- **Consensus (bio-research)**: grant-finder, literature-review-helper, syllabus-reading-list
- **Papers with Code**: pwc-mcp

---

## 6. Agent types (subagents)

- **Built-in**: general-purpose, Explore, Plan, claude, claude-code-guide, statusline-setup, web-fetch
- **agent-architecture-designer**: ~60 Polish-named specialist agents (orchestrator, researchers, Five Minds experts, backend/frontend/designer/integrator, QA security/quality/performance, DevOps, SRE, K8s, cloud architect, data/ML/LLM engineers, PM, GTM, career/voice/recipe agents, etc.)
- **agent-protocols**: accessibility-specialist, code-reviewer, documentation-specialist, performance-engineer, release-engineer, security-auditor, spec-analyst, test-engineer
- **agentic-council**: Advocate, AE, Alchemist, Architect, Artisan, Auditor, Capital, Chair, Chronicler, Cipher, Comptroller, Controller, Craftsman, DEI, FP&A, Guardian, Herald, LearnDev, Operator, Oracle, Pathfinder, PeopleOps, PeoplePartner, Prover, Quartermaster, RegRep, Scout, SDR, Sentinel, Skeptic, Steward, Strategist, Talent, Tax, TotalRewards, Treasurer, Tuner, Warden
- **backbone-to-react**: backbone-inventory, backbone-parity-reviewer
- **backend-design**: boring-tech-advisor, component-architect, incident-investigator, incident-thinker, schema-reviewer, security-reviewer
- **claude-context-optimizer**: context-analyzer
- **claude-security**: claude-security, explore, attack-surface-stage/verifier/redactor, finding-explainer, patch-generator, patch-verifier, scan-* (component-researcher, context, inventory, loader, path-checker, redactor, researcher, sheet-researcher, verifier)
- **feature-dev**: code-architect, code-explorer, code-reviewer
- **forge**: debugger, overseer, planner, reviewer, worker
- **graph-indexer**: code-structure
- **harness-designing**: coexistence-analyzer, harness-auditor, rubric-recommender, rule-candidate-scorer, ai-integration-scout, article-quote-finder, lesson-retriever, rubric-applier, rubric-extractor, skill-quality-auditor
- **legal-builder-hub**: registry-sync
- **parallax-threejs**: scenario-author, shader-reviewer, visual-debugger
- **plugin-dev**: agent-creator, plugin-validator, skill-reviewer
- **render**: render-assistant
- **roblox-dev**: roblox-reviewer
- **vanillajs-to-react**: vanillajs-inventory, vanillajs-parity-reviewer
- **vercel**: ai-architect, deployment-expert, performance-optimizer
