# Codegeist 2026 submission kit

Deadline: **Tue Dec 22, 2026, 12:00 PM Pacific** (Wed Dec 23, 00:00 GMT+4). Aim to submit by Dec 20.

- Category: **Apps for Specialized Industries** (manufacturing)
- Bonus prize: **Best Agents** (`rovo:agent` + 6 actions)

## Links

- Source: https://github.com/moelsaka01/qualitytrace
- Installation link (Jira + Confluence, shared with anyone): see [install-link.txt](install-link.txt)
- Privacy policy: https://github.com/moelsaka01/qualitytrace/blob/main/PRIVACY.md
- Support: https://github.com/moelsaka01/qualitytrace/issues

## Checklist

- [x] App deployed to production (v2.0.0) and distribution set to "Sharing with anyone"
- [x] Installation link tried on a second, clean site (2026-12-09): installs into Jira and Confluence
      (Jira needed one retry because the site was minutes old); the panel works in production and found
      the similar incident. The agent could not be tried there because Rovo was not active on that new site.
- [x] Demo data imported. Agent tested end to end on the demo site (all six actions)
- [x] Video under 5 minutes (3:13, captioned, original generated music, no copyrighted material).
      Two-voice dialogue (Maya, quality lead; Sam, quality engineer) by Kokoro (open-source neural TTS,
      Apache 2.0, voices af_heart and am_michael, run locally):
      `video/tts_kokoro.py` then `video/build.py` -> `video/QualityTrace-demo.mp4`
- [ ] Video uploaded to YouTube as Public or Unlisted, link pasted into Devpost
- [ ] Devpost text below filled in, with installation link and testing instructions
- [ ] "How it meets the technology requirement" paragraph filled in
- [ ] Category + bonus selected, with the bonus write-up
- [x] Repo is public, with README and PRIVACY.md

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

**Testing instructions.**
1. Open the installation link (in install-link.txt) and install QualityTrace on your Jira and Confluence site.
   On a site created only minutes earlier, the Jira part can fail once while the site finishes setting up:
   wait a minute and click **Install** again. The Rovo agent needs Rovo to be active on the site; the
   issue panel works without it.
2. Create a Jira project and import `demo/incidents.csv` (or create a few incidents that share a part number).
3. Open the newest incident, e.g. "Cracked housing PN-4471-B at mounting boss". Open the QualityTrace panel and the Recurrence tab.
4. Open Rovo, pick the **Quality Investigator** agent and ask "Has this defect happened before?". Then ask it to score the risk, find the root cause, create corrective actions and publish the 8D report to a Confluence space key. Each write asks for confirmation first.
