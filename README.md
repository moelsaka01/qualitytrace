# QualityTrace

**8D / CAPA investigations for manufacturing quality teams, inside Jira, with a Rovo agent.**

▶ **Watch the 2-minute demo:** https://youtu.be/hbOmOkXwXm0

Quality engineers track nonconformances, customer complaints and production defects in Jira, but the
investigation itself (risk scoring, 5 Whys, corrective actions, the 8D report the customer asks for)
lives in spreadsheets and Word templates. The most expensive failure in quality is the **repeat
defect**: the same crack, on the same part, from the same station, solved "for good" three times.

QualityTrace puts the whole 8D method on the Jira issue and makes recurrence impossible to miss.

## What it does

| | Issue panel | Rovo agent "Quality Investigator" |
|---|---|---|
| **Recurrence** | Ranks past incidents across the site by similarity (TF-IDF + shared part/lot numbers) and flags repeats in the last 12 months | "Has this defect happened before?" |
| **Risk (FMEA)** | Severity / Occurrence / Detection -> RPN and a severity-first action priority. Occurrence is suggested from the recurrence count | Proposes ratings with reasons, saves after you confirm |
| **Root cause** | Guided 5 Whys, root cause, escape point | Drafts the why-chain from the incident and its repeats |
| **Actions** | Containment / corrective / preventive actions created as linked Jira tasks | Turns an agreed list into linked tasks |
| **8D record** | D1-D8 progress tracker on every incident | Reads the record before advising |
| **Report** | Publishes the full 8D report to Confluence | "Publish the 8D report to QUAL" |

The investigation is stored as a Jira **issue property**, so no custom fields or admin setup are
needed. All calls run **as the current user** (`api.asUser()`), so the app can only see and change
what that user can.

## Project layout

```
manifest.yml               Forge modules: jira:issuePanel, rovo:agent, 6 actions, functions
src/index.js               Resolver for the issue panel
src/agent.js               Rovo action handlers
src/frontend/index.jsx     UI Kit issue panel
src/lib/service.js         Business logic (Jira + Confluence REST), shared by panel and agent
src/lib/similarity.js      Recurrence ranking
src/lib/risk.js            FMEA RPN and action priority
src/lib/record.js          8D record model, parsing
src/lib/report.js          Confluence storage-format 8D report
src/lib/text.js            ADF <-> text, tokenising, keyword extraction
test/                      node:test unit tests + an end-to-end test against a fake Jira/Confluence
demo/incidents.csv         Demo incidents with deliberate repeats, for Jira CSV import
```

## Run it

Requirements: Node.js 22, 24 or 26, a free Atlassian Cloud developer site
(https://developer.atlassian.com/cloud/), and an Atlassian API token for the Forge CLI.

```powershell
npm install
npm test
```

```powershell
npx forge login
```

```powershell
npx forge register
```

`forge register` replaces the placeholder `app.id` in `manifest.yml` with your real app ID.

```powershell
npx forge lint
```

```powershell
npx forge deploy
```

```powershell
npx forge install --product jira
```

Run `npx forge install --product confluence` too, on the same site, so the report can be published.
Rovo must be enabled on the site to use the agent.

### Demo data

1. Create a Jira project (key `QA`, for example) and a Confluence space (key `QUAL`).
2. Jira settings -> System -> External system import -> CSV, upload `demo/incidents.csv`, map
   Summary, Description, Issue Type and Created (date format `yyyy-MM-dd HH:mm`).
3. Open "Cracked housing PN-4471-B at mounting boss". The panel should flag 3-4 repeats.

### Share with judges

Follow https://developer.atlassian.com/platform/forge/distribute-your-apps/#start-sharing-your-app
to turn on sharing, deploy to production (`npx forge deploy -e production`) and copy the
installation link into the Devpost submission.
