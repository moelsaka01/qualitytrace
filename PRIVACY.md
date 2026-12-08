# QualityTrace privacy policy

QualityTrace is an Atlassian Forge app that runs entirely on Atlassian's infrastructure ("Runs on Atlassian").

## What the app reads
- Jira issues in projects you can access: summary, description, status, created date and labels, used to find similar incidents.
- Confluence spaces you can access, only to publish the 8D report you ask for.

## What the app stores
- The 8D record of an incident (team, containment, risk ratings, 5-Why chain, root cause, actions) is saved as a Jira issue property (`qualitytrace-record`) on that issue, inside your own Jira site.
- CAPA tasks it creates are ordinary Jira issues in your project.
- 8D reports it publishes are ordinary Confluence pages in the space you choose.

The app does not store personal data outside your Atlassian site, does not use Forge storage, does not send data to any external server, and does not use analytics or tracking.

## Access
All requests are made as the signed-in user (`asUser`), so the app can only see and change what that user already can.

## Removing data
Uninstalling the app stops all processing. Issue properties, CAPA tasks and report pages stay in your site, and you can delete them like any other Jira or Confluence content.

## Contact
Open an issue in this repository.
