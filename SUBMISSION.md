# Codegeist 2026 submission kit

Deadline: **Tue Dec 22, 2026, 12:00 PM Pacific** (Wed Dec 23, 00:00 GMT+4). Aim to submit by Dec 20.

- Category: **Apps for Specialized Industries** (manufacturing)
- Bonus prize: **Best Agents** (`rovo:agent` + 6 actions)

## Checklist

- [ ] App deployed to production and the sharing installation link works on a second, clean site
- [ ] Demo data imported. Panel and agent tested end to end on the demo site
- [ ] Video under 5 minutes, public on YouTube, no copyrighted music
- [ ] Devpost text below filled in, with installation link and testing instructions
- [ ] "How it meets the technology requirement" paragraph filled in
- [ ] Category + bonus selected, with the bonus write-up
- [ ] Repo (optional but helps judges) is public, with README

## Video outline (about 4 minutes)

1. **0:00-0:30 Problem.** A repeat defect: the same cracked housing, three times this year, each
   "closed". 8D work lives in spreadsheets, so nobody sees the repeat.
2. **0:30-1:30 Panel.** Open the new incident. Recurrence tab flags 3 similar incidents with shared
   part number PN-4471-B. Risk tab: occurrence pre-filled from recurrence, RPN and High priority.
3. **1:30-2:45 Agent.** In Rovo: "Has this happened before?", then "Help me find the root cause".
   The agent proposes a why-chain using the earlier incidents and saves it after confirmation.
   "Create the corrective actions": linked Jira tasks appear.
4. **2:45-3:30 Report.** "Publish the 8D report to QUAL". Open the Confluence page.
5. **3:30-4:00 Why it matters.** Who it is for, no admin setup, runs as the user, what comes next.

## Devpost text (draft)

**Inspiration.** In manufacturing, the costliest quality failure is the one you already "fixed".
Teams log defects in Jira, but the 8D investigation lives in spreadsheets, so repeats go unnoticed.

**What it does.** QualityTrace adds a full 8D investigation to every Jira incident: recurrence
detection across past incidents, FMEA risk scoring, guided 5 Whys, containment / corrective /
preventive actions as linked Jira tasks, and a one-click 8D report in Confluence. The Quality
Investigator Rovo agent runs the same workflow in conversation.

**How we built it.** Forge (UI Kit issue panel, `rovo:agent` with six actions), Jira REST v3
(search, issue properties, issue creation, links) and Confluence REST v2. One shared service layer
backs both the panel and the agent, and an end-to-end test suite runs it against a fake
Jira/Confluence.

**Technology requirement.** Forge app with `jira:issuePanel`, `rovo:agent` and `action` modules,
integrating Jira, Confluence and Rovo. No external egress: all data stays on Atlassian, and the app
is eligible for the Runs on Atlassian program.

**Testing instructions.** (Installation link, then the "Demo data" steps from README.md.)
