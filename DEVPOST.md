# Devpost form, ready to paste

## Elevator pitch

Catch repeat defects before your customer does: 8D/CAPA investigations in Jira, with a Rovo agent that finds recurrences, scores risk, finds root causes and publishes the 8D report.

## About the project (paste everything inside the block)

```markdown
## Inspiration
In manufacturing, the most expensive quality failure is the one you already "fixed". A customer rejects cracked housings, the team runs an 8D investigation, blames the operator, closes it, and six weeks later the same crack comes back on the same part from the same station.

Quality teams already log these incidents in Jira. But the investigation itself (risk scoring, 5 Whys, corrective actions, the 8D report the customer demands) lives in spreadsheets and Word templates. Nothing connects this month's incident to last quarter's, so nobody notices the repeat until the customer does. I wanted Jira to notice first.

## What it does
**QualityTrace** puts the whole 8D / CAPA method on the Jira issue and makes recurrence impossible to miss.

- **Recurrence detection.** Open any incident and the QualityTrace panel has already searched your history: similar past incidents, ranked by similarity, with the shared terms (part numbers, lots, failure words) shown, and a suggested FMEA occurrence rating based on how often it happened in the last 12 months.
- **FMEA risk scoring.** Severity, occurrence and detection give the RPN and an action priority, saved on the issue.
- **Guided root cause.** A 5-Why chain down to a systemic root cause and the escape point.
- **Corrective actions as real Jira tasks.** Containment, corrective and preventive actions are created as tasks linked to the incident and labelled, so a fix never shows up as a "repeat" later.
- **One-click 8D report in Confluence.** Every discipline with its status, the risk table, the past incidents with similarity scores, the 5 Whys and every action linked back to Jira.

**The Quality Investigator (Rovo agent)** runs the same workflow in conversation. Ask "Has this defect happened before?" and it reads the record, runs the search and answers with evidence. In the demo it spots that an over-torque alarm at station 4 was ignored in an earlier incident. It scores the risk, proposes the 5 Whys, creates the actions and publishes the report. It has six actions:

| Action | What it does |
|---|---|
| Get quality record | Reads the incident and its 8D record |
| Find similar incidents | Ranked recurrence search with shared terms |
| Score risk (FMEA RPN) | Saves severity, occurrence, detection, RPN |
| Save root cause | Saves the 5-Why chain, root cause and escape point |
| Create CAPA actions | Creates linked containment / corrective / preventive tasks |
| Publish 8D report | Publishes the full report to a Confluence space |

Every write action asks the user to confirm first, and the agent acts as the signed-in user, so it can never see or change more than that person can.

## How I built it
- **Atlassian Forge** with a UI Kit `jira:issuePanel`, a `rovo:agent` and six `action` modules, on the `nodejs24.x` runtime.
- **Jira REST API v3** for JQL search, issue properties (the 8D record lives on the issue itself), issue creation and issue links. **Confluence REST API v2** for publishing the report.
- **One shared service layer** backs both the panel and the agent, so the panel and the conversation always agree.
- **Recurrence search in two steps:** JQL pulls candidate incidents by key terms and identifiers, then a TF-IDF cosine similarity over the candidates ranks them, with a bonus for shared identifiers like part and lot numbers. No external AI or ML service is needed for detection.
- **No external egress.** All data stays inside Atlassian, so the app is eligible for Runs on Atlassian.
- **Tests:** unit tests for similarity, risk and report building, plus end-to-end tests of the service layer against a fake Jira and Confluence.

## Challenges I ran into
- **Finding "the same defect" in free text.** Incidents are written by different people in different words. Plain keyword search missed obvious repeats and flooded the list with noise. Combining JQL pre-filtering with TF-IDF ranking and an identifier bonus made the matches both fast and sensible.
- **Fixes that look like repeats.** The corrective action tasks mention the same part and failure, so at first they showed up as "similar incidents". They are now labelled and excluded from the search.
- **Making an agent safe to let write.** An agent that edits issues and publishes pages has to be predictable. Each action has a narrow purpose and clear inputs, every write needs confirmation, and the agent's instructions tell it to show evidence rather than guess.
- **Storage-format HTML for Confluence.** Building a report that renders cleanly, escapes user text safely and links every Jira key correctly took several rounds.
- **Testing on a clean site.** A brand-new site needs a minute before the Jira install succeeds, and Rovo has to be active for the agent. Both are in the testing instructions.

## Accomplishments that I'm proud of
- A complete 8D / CAPA workflow inside Jira and Confluence, with no spreadsheets.
- A Rovo agent with six real actions that does the legwork but always asks before it writes.
- Recurrence detection that runs entirely on Atlassian, with no data leaving the platform.
- Deployed to production and installed from the public link on a second, clean site.

## What I learned
- How to design Rovo agent actions so the model calls them reliably: narrow actions, clear inputs, and outputs that carry the evidence.
- Forge's issue properties are a clean way to keep structured data on the issue itself.
- In quality work, showing *why* two incidents match (the shared terms) matters as much as the match itself.

## What's next for QualityTrace
- Recurrence across projects and suppliers using Teamwork Graph.
- A supplier 8D flow through Jira Service Management.
- Trend dashboards: repeat rate by part, station and failure mode.
- Templates for other methods (A3, PDCA, Ishikawa) and an Atlassian Marketplace listing.
```

## Built with (add each as a tag)

forge, rovo, jira, confluence, atlassian, javascript, node.js, react, ui-kit, jira-rest-api, confluence-rest-api, jql, tf-idf

## "Try it out" links

- https://github.com/moelsaka01/qualitytrace
- The installation link from `install-link.txt` (add it with ADD ANOTHER LINK)

## Image gallery (upload in this order)

`video/thumbnail.png` first as the cover, then `video/gallery/01-recurrence.png` to `06-report.png`.

## Demo video URL

https://youtu.be/hbOmOkXwXm0 (must be **Public**: Devpost does not accept unlisted videos)

## Testing instructions

```text
No credentials, API keys or external services are needed. QualityTrace runs entirely on Atlassian Forge and acts as the signed-in user.

1. INSTALL
Open the installation link and install QualityTrace on your site for both Jira and Confluence (one link installs both). On a site created only minutes earlier, the Jira part can fail once while the site finishes setting up: wait a minute and click Install again.
The Rovo agent needs Rovo to be active on the site (Atlassian Administration > Rovo). The Jira issue panel works without Rovo.

2. DEMO DATA (about 3 minutes)
a) Create a Jira project (any template, e.g. key QA) and a Confluence space (e.g. key QUAL).
b) Import the 12 demo incidents: download https://github.com/moelsaka01/qualitytrace/blob/main/demo/incidents.csv, then Jira settings > System > External system import > CSV. Map Summary, Description, Issue Type and Created (date format yyyy-MM-dd HH:mm).
   Shortcut without import: create 3 issues whose summaries mention the same part, e.g. "Cracked housing PN-4471-B at mounting boss", "Housing crack on PN-4471-B after assembly", "Over-torque alarm ignored at station 4".

3. RECURRENCE PANEL
Create a new incident: "Customer reject: cracked housings PN-4471-B, lot 2307" with a description such as "Customer rejected 9 housings PN-4471-B from lot 2307. Hairline crack at the mounting boss, starting at the thread root. Parts assembled on station 4, night shift."
Open the QualityTrace panel on the issue. The Recurrence tab shows "Recurring failure", the similar past incidents ranked by similarity with their shared terms, and a suggested FMEA occurrence rating. The other tabs (Risk, Root cause, Actions, 8D record, Report) let you do the whole 8D by hand.

4. ROVO AGENT
With the incident open, open Rovo, choose the "Quality Investigator" agent and try:
- "Has this defect happened before?" (finds the similar incidents and explains the evidence)
- "Score the risk" (proposes severity/occurrence/detection, saves RPN after you confirm)
- "Help me find the root cause with 5 Whys", then "Save that root cause"
- "Draft corrective actions for this incident", then "Create them" (3 linked Jira tasks)
- "Publish the 8D report to QUAL" (use your Confluence space key)
Every write asks for confirmation first. The created action tasks are labelled "qualitytrace" and are never counted as repeats.

5. RESULT
The panel's 8D record shows the progress (e.g. 5 of 8 disciplines), and the Confluence page contains the full 8D report with links back to Jira.

Demo video: https://youtu.be/hbOmOkXwXm0  -  Source: https://github.com/moelsaka01/qualitytrace
```

## App ID

b17bf702-6a32-44a7-b13a-ceb87f9cb0b9
(full form, if the field wants it: ari:cloud:ecosystem::app/b17bf702-6a32-44a7-b13a-ceb87f9cb0b9)

## How it meets the main technology requirement

```text
QualityTrace is a Forge app (nodejs24.x runtime) that integrates three Atlassian products and capabilities:

- Jira: a UI Kit jira:issuePanel on every incident shows recurrence, FMEA risk, root cause, actions, the 8D record and the report. It uses the Jira REST API v3 for JQL search (finding similar past incidents), issue properties (the 8D record is stored on the issue itself), issue creation and issue links (containment, corrective and preventive actions become linked Jira tasks).
- Rovo: a rovo:agent, the Quality Investigator, with six action modules (get quality record, find similar incidents, score risk, save root cause, create CAPA actions, publish 8D report). It runs the full 8D investigation in conversation and asks for confirmation before every write.
- Confluence: the Confluence REST API v2 publishes the complete 8D report as a page in the chosen space, with every Jira key linked.

One shared service layer backs both the panel and the agent. All calls run as the signed-in user (asUser), so the app never sees more than the user can. There is no external egress: all data stays inside Atlassian.
```

## Category

Apps for Specialized Industries

## Why this track

```text
QualityTrace is built for one specialized industry: manufacturing quality. It encodes the methods quality engineers are required to use (the 8D problem-solving method, CAPA, FMEA risk scoring with RPN and action priority, 5-Why root cause analysis, containment and escape points) and speaks their vocabulary. Its core feature, catching a repeat defect on the same part, lot or station before the customer does, addresses the most expensive failure in manufacturing quality. It turns the insider knowledge of a quality engineer into a tool inside the Jira and Confluence their teams already use, which is exactly what the Specialized Industries category asks for.
```

## Bonus prize

Best Agents - Rovo/Assignable agents (leave the Marketplace URL empty: the app is not on the Marketplace)

## Experience building with Forge (edit to your own words)

```text
What worked well: Forge made it possible to build across Jira, Confluence and Rovo from one manifest and one codebase. Adding the Rovo agent was the highlight: declaring a rovo:agent with action modules and reusing the same service functions as the issue panel meant the agent and the UI always agree. Issue properties are a clean way to store structured data (the 8D record) on the issue itself, and running as the user with no external egress made privacy simple. Environments (development and production) and the sharing installation link made it easy to get the app onto a second site.

What I struggled with: testing the agent is slower than testing the UI, because there is no local way to run a Rovo conversation, so each prompt or action change needed a deploy and a manual chat. On a brand-new site the Jira install failed once until the site finished setting up, and Rovo was not active by default, so the agent could not be tried there right away. Writing Confluence storage-format HTML that renders cleanly and escapes user text safely took several rounds.

What I would improve: a local test harness for Rovo agents and actions (send a prompt, see which action is called with which inputs), clearer install errors on new sites, and a short guide on writing agent prompts that call actions reliably.
```

## AI tools used

```text
Claude Code (Anthropic's Claude) as a coding assistant: writing and reviewing the Forge app code and tests, the documentation, and the scripts that render the demo video. Kokoro (open-source text-to-speech, run locally) for the two narrator voices in the video. Inside the product, the Quality Investigator runs on Atlassian Rovo.
```
