# Codegeist 2026 submission kit

Deadline: **Tue Dec 22, 2026, 12:00 PM Pacific** (Wed Dec 23, 00:00 GMT+4). Aim to submit by Dec 20.

- Category: **Apps for Specialized Industries** (manufacturing)
- Bonus prize: **Best Agents** (`rovo:agent` + 6 actions)

## Links

- Hackathon page (Join hackathon, then Enter a submission): https://codegeist2026.devpost.com/
- My submissions: https://devpost.com/submit-to/31572-codegeist-2026-build-with-context-ship-with-confidence/manage/submissions
- Demo video (2:04): https://youtu.be/hbOmOkXwXm0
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
- [x] Video under 5 minutes (2:04, captioned, original generated lo-fi music bed, no copyrighted material).
      Two-voice dialogue (M, quality lead; S, quality engineer; captions show initials only) by Kokoro (open-source neural TTS,
      Apache 2.0, voices af_heart and am_michael, run locally):
      `video/tts_kokoro.py` then `video/build.py` -> `video/QualityTrace-demo.mp4`
- [x] Video uploaded to YouTube (https://youtu.be/hbOmOkXwXm0), thumbnail and description from `video/youtube.md`
- [ ] Video link pasted into Devpost
- [ ] Devpost text below filled in, with installation link and testing instructions
- [ ] "How it meets the technology requirement" paragraph filled in
- [ ] Category + bonus selected, with the bonus write-up
- [x] Repo is public, with README and PRIVACY.md

## Video outline (2:04, two voices in dialogue)

1. **0:00-0:15 Hook.** "Same crack. Same part number." "The fourth time this year?" Then "What if
   Jira noticed first?" and the title card.
2. **0:15-0:31 Detect.** A new customer reject. The QualityTrace panel has already found 4 similar
   incidents in 12 months, ranked, with the shared part number.
3. **0:31-1:12 Investigate.** The Quality Investigator Rovo agent answers "Has this defect happened
   before?" with evidence, spots the ignored over-torque alarm, scores the risk (RPN 240, High) after
   a confirmation, and reaches a systemic root cause (missing poka-yoke interlock) that it saves.
4. **1:12-1:33 Act.** Containment, corrective and preventive actions; one approval creates 3 linked
   Jira tasks, which never count as repeats. The panel shows 5 of 8 disciplines done.
5. **1:33-1:51 Report.** One request publishes the full 8D report to Confluence.
6. **1:51-2:04 Close.** Hours of spreadsheet work in minutes; runs on Atlassian, acts as the user.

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
