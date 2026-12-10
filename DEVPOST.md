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
