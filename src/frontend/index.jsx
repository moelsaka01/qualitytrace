import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Label,
  Link,
  LoadingButton,
  Lozenge,
  ProgressTracker,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  Textfield,
  useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const RATING_OPTIONS = Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), value: i + 1 }));
const ACTION_TYPE_OPTIONS = [
  { label: 'Containment (immediate)', value: 'containment' },
  { label: 'Corrective (root cause)', value: 'corrective' },
  { label: 'Preventive (systemic)', value: 'preventive' },
];
const PRIORITY_APPEARANCE = { High: 'removed', Medium: 'moved', Low: 'success' };
const TYPE_APPEARANCE = { containment: 'moved', corrective: 'inprogress', preventive: 'new' };

async function call(name, payload = {}) {
  const res = await invoke(name, payload);
  if (!res?.ok) throw new Error(res?.error || 'Request failed');
  return res.data;
}

const pct = (score) => `${Math.round(score * 100)}%`;
const day = (iso) => (iso || '').slice(0, 10);
const optionFor = (value) => RATING_OPTIONS.find((o) => o.value === value) || null;

function Field({ id, label, children }) {
  return (
    <Stack space="space.050">
      <Label labelFor={id}>{label}</Label>
      {children}
    </Stack>
  );
}

function Progress({ progress }) {
  const firstOpen = progress.items.findIndex((d) => !d.done);
  return (
    <ProgressTracker
      label="8D progress"
      items={progress.items.map((d, i) => ({
        id: d.id,
        label: d.id,
        percentageComplete: d.done ? 100 : 0,
        status: d.done ? 'visited' : i === firstOpen ? 'current' : 'unvisited',
      }))}
    />
  );
}

function RecurrenceTab({ similar, loading, error }) {
  if (loading) return <Spinner label="Searching past incidents" />;
  if (error) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!similar) return null;
  return (
    <Stack space="space.150">
      {similar.recentCount > 0 ? (
        <SectionMessage appearance="warning" title="Recurring failure">
          <Text>
            {`${similar.recentCount} similar incident${similar.recentCount === 1 ? '' : 's'} in the last 12 months. ` +
              `Suggested FMEA occurrence rating: ${similar.suggestedOccurrence}/10.`}
          </Text>
        </SectionMessage>
      ) : null}
      {similar.similar.length ? (
        <DynamicTable
          caption="Similar past incidents"
          head={{
            cells: [
              { key: 'key', content: 'Issue' },
              { key: 'summary', content: 'Summary' },
              { key: 'score', content: 'Match' },
              { key: 'status', content: 'Status' },
              { key: 'created', content: 'Created' },
              { key: 'shared', content: 'Shared terms' },
            ],
          }}
          rows={similar.similar.map((s) => ({
            key: s.key,
            cells: [
              { key: 'key', content: s.url ? <Link href={s.url} openNewTab>{s.key}</Link> : s.key },
              { key: 'summary', content: s.summary },
              { key: 'score', content: <Badge appearance={s.score >= 0.5 ? 'important' : 'default'}>{pct(s.score)}</Badge> },
              { key: 'status', content: s.status },
              { key: 'created', content: day(s.created) },
              { key: 'shared', content: [...s.sharedIdentifiers, ...s.sharedTerms.filter((t) => !s.sharedIdentifiers.includes(t))].slice(0, 5).join(', ') },
            ],
          }))}
        />
      ) : (
        <EmptyState header="No similar incidents found" description="This looks like a first occurrence." />
      )}
      <Text>{`Searched for: ${similar.keywords.join(', ') || '(no usable terms)'}`}</Text>
    </Stack>
  );
}

function RiskTab({ record, suggestedOccurrence, onSaved, notify }) {
  const risk = record.risk;
  const [s, setS] = useState(risk?.severity ?? null);
  const [o, setO] = useState(risk?.occurrence ?? suggestedOccurrence ?? null);
  const [d, setD] = useState(risk?.detection ?? null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (o == null && suggestedOccurrence) setO(suggestedOccurrence);
  }, [suggestedOccurrence]);

  const save = async () => {
    setSaving(true);
    try {
      await call('saveRisk', { severity: s, occurrence: o, detection: d });
      await onSaved();
      notify('success', 'Risk score saved.');
    } catch (e) {
      notify('error', e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack space="space.150">
      {risk ? (
        <Inline space="space.100" alignBlock="center">
          <Text>{`RPN ${risk.rpn} (S${risk.severity} x O${risk.occurrence} x D${risk.detection})`}</Text>
          <Lozenge appearance={PRIORITY_APPEARANCE[risk.priority]} isBold>{`${risk.priority} priority`}</Lozenge>
        </Inline>
      ) : null}
      {risk ? <Text>{risk.reason}</Text> : null}
      <Inline space="space.200" shouldWrap>
        <Field id="sev" label="Severity (1 = no effect, 10 = safety/regulatory)">
          <Select inputId="sev" options={RATING_OPTIONS} value={optionFor(s)} onChange={(opt) => setS(opt?.value ?? null)} />
        </Field>
        <Field id="occ" label={`Occurrence${suggestedOccurrence ? ` (suggested ${suggestedOccurrence} from recurrence)` : ''}`}>
          <Select inputId="occ" options={RATING_OPTIONS} value={optionFor(o)} onChange={(opt) => setO(opt?.value ?? null)} />
        </Field>
        <Field id="det" label="Detection (1 = always caught, 10 = undetectable)">
          <Select inputId="det" options={RATING_OPTIONS} value={optionFor(d)} onChange={(opt) => setD(opt?.value ?? null)} />
        </Field>
      </Inline>
      <Box>
        <LoadingButton appearance="primary" isLoading={saving} isDisabled={!s || !o || !d} onClick={save}>
          Calculate and save
        </LoadingButton>
      </Box>
    </Stack>
  );
}

function RootCauseTab({ record, onSaved, notify }) {
  // At least five rows; more when the agent saved a longer chain, so saving here never drops whys.
  const [whys, setWhys] = useState(() =>
    Array.from({ length: Math.max(5, record.whys.length) }, (_, i) => record.whys[i] || ''),
  );
  const [rootCause, setRootCause] = useState(record.rootCause);
  const [escapePoint, setEscapePoint] = useState(record.escapePoint);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await call('saveRootCause', { whys: whys.filter((w) => w.trim()), rootCause, escapePoint });
      await onSaved();
      notify('success', 'Root cause saved.');
    } catch (e) {
      notify('error', e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack space="space.150">
      <Text>Start from the observed symptom and keep asking why until you reach a cause you can act on.</Text>
      {whys.map((w, i) => (
        <Field key={i} id={`why${i}`} label={`Why ${i + 1}?`}>
          <Textfield
            id={`why${i}`}
            value={w}
            onChange={(e) => setWhys(whys.map((x, j) => (j === i ? e.target.value : x)))}
          />
        </Field>
      ))}
      <Field id="rc" label="Root cause">
        <TextArea id="rc" value={rootCause} onChange={(e) => setRootCause(e.target.value)} />
      </Field>
      <Field id="esc" label="Escape point (where it should have been caught)">
        <Textfield id="esc" value={escapePoint} onChange={(e) => setEscapePoint(e.target.value)} />
      </Field>
      <Box>
        <LoadingButton appearance="primary" isLoading={saving} isDisabled={!rootCause.trim()} onClick={save}>
          Save root cause
        </LoadingButton>
      </Box>
    </Stack>
  );
}

function ActionsTab({ record, siteUrl, onSaved, notify }) {
  const [type, setType] = useState(ACTION_TYPE_OPTIONS[1]);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  const add = async () => {
    setSaving(true);
    try {
      const { created } = await call('addActions', { actions: [{ type: type.value, text }] });
      setText('');
      await onSaved();
      notify('success', `Created ${created.map((c) => c.issueKey).filter(Boolean).join(', ') || 'action'}.`);
    } catch (e) {
      notify('error', e.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (index) => {
    try {
      await call('removeAction', { index });
      await onSaved();
    } catch (e) {
      notify('error', e.message);
    }
  };

  const issueLink = (key) =>
    key ? (siteUrl ? <Link href={`${siteUrl}/browse/${key}`} openNewTab>{key}</Link> : key) : '-';

  return (
    <Stack space="space.150">
      {record.actions.length ? (
        <DynamicTable
          caption="CAPA actions"
          head={{
            cells: [
              { key: 'type', content: 'Type' },
              { key: 'text', content: 'Action' },
              { key: 'issue', content: 'Jira task' },
              { key: 'remove', content: '' },
            ],
          }}
          rows={record.actions.map((a, i) => ({
            key: `a${i}`,
            cells: [
              { key: 'type', content: <Lozenge appearance={TYPE_APPEARANCE[a.type]}>{a.type}</Lozenge> },
              { key: 'text', content: a.text },
              { key: 'issue', content: issueLink(a.issueKey) },
              { key: 'remove', content: <Button appearance="subtle" onClick={() => remove(i)}>Remove</Button> },
            ],
          }))}
        />
      ) : (
        <Text>No actions yet. Separate immediate containment from root-cause corrective and preventive actions.</Text>
      )}
      <Inline space="space.150" alignBlock="end" shouldWrap>
        <Field id="atype" label="Type">
          <Select inputId="atype" options={ACTION_TYPE_OPTIONS} value={type} onChange={(opt) => opt && setType(opt)} />
        </Field>
        <Field id="atext" label="Action (specific, owned, verifiable)">
          <Textfield id="atext" width={420} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
      </Inline>
      <Box>
        <LoadingButton appearance="primary" isLoading={saving} isDisabled={!text.trim()} onClick={add}>
          Add and create Jira task
        </LoadingButton>
      </Box>
    </Stack>
  );
}

const RECORD_FIELDS = [
  ['team', 'D1 Team (names and roles)'],
  ['containment', 'D3 Containment (what was done to protect the customer now)'],
  ['validation', 'D6 Implementation and validation (evidence the fix works)'],
  ['prevention', 'D7 Prevent recurrence (FMEA, control plan, work instruction updates)'],
  ['closure', 'D8 Closure and recognition'],
];

function RecordTab({ record, onSaved, notify }) {
  const [values, setValues] = useState(() => Object.fromEntries(RECORD_FIELDS.map(([k]) => [k, record[k] || ''])));
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await call('saveFields', { fields: values });
      await onSaved();
      notify('success', '8D record saved.');
    } catch (e) {
      notify('error', e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack space="space.150">
      {RECORD_FIELDS.map(([key, label]) => (
        <Field key={key} id={key} label={label}>
          <TextArea id={key} value={values[key]} onChange={(e) => setValues({ ...values, [key]: e.target.value })} />
        </Field>
      ))}
      <Box>
        <LoadingButton appearance="primary" isLoading={saving} onClick={save}>
          Save 8D record
        </LoadingButton>
      </Box>
    </Stack>
  );
}

function ReportTab({ record, onSaved, notify }) {
  const [spaceKey, setSpaceKey] = useState(record.report?.spaceKey || '');
  const [saving, setSaving] = useState(false);

  const publish = async () => {
    setSaving(true);
    try {
      const report = await call('publishReport', { spaceKey });
      await onSaved();
      notify('success', `Published "${report.title}".`);
    } catch (e) {
      notify('error', e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack space="space.150">
      <Text>Publish the full 8D report (risk, recurrence, 5 Whys, actions) as a Confluence page.</Text>
      {record.report ? (
        <Inline space="space.100">
          <Text>{`Last published ${day(record.report.publishedAt)}:`}</Text>
          {record.report.url ? <Link href={record.report.url} openNewTab>{record.report.title}</Link> : <Text>{record.report.title}</Text>}
        </Inline>
      ) : null}
      <Field id="space" label="Confluence space key">
        <Textfield id="space" width={200} placeholder="e.g. QUAL" value={spaceKey} onChange={(e) => setSpaceKey(e.target.value)} />
      </Field>
      <Box>
        <LoadingButton appearance="primary" isLoading={saving} isDisabled={!spaceKey.trim()} onClick={publish}>
          Publish 8D report
        </LoadingButton>
      </Box>
    </Stack>
  );
}

function App() {
  const context = useProductContext();
  const siteUrl = context?.siteUrl;
  const [overview, setOverview] = useState(null);
  const [similar, setSimilar] = useState(null);
  const [similarLoading, setSimilarLoading] = useState(true);
  const [similarError, setSimilarError] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [version, setVersion] = useState(0); // bump to re-mount tabs with fresh data

  const loadOverview = async () => {
    const data = await call('getOverview');
    setOverview(data);
    setVersion((v) => v + 1);
  };

  useEffect(() => {
    if (!context) return;
    loadOverview().catch((e) => setError(e.message));
    call('findSimilar')
      .then(setSimilar)
      .catch((e) => setSimilarError(e.message))
      .finally(() => setSimilarLoading(false));
  }, [context?.extension?.issue?.key]);

  const notify = (appearance, text) => setMessage({ appearance, text });

  if (error) return <SectionMessage appearance="error" title="QualityTrace could not load"><Text>{error}</Text></SectionMessage>;
  if (!overview) return <Spinner label="Loading investigation" />;

  const { record, progress } = overview;
  const tabProps = { record, siteUrl, onSaved: loadOverview, notify };

  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Heading size="small">{`8D investigation: ${progress.completed}/${progress.total}`}</Heading>
        {record.risk ? (
          <Lozenge appearance={PRIORITY_APPEARANCE[record.risk.priority]} isBold>{`RPN ${record.risk.rpn} - ${record.risk.priority}`}</Lozenge>
        ) : (
          <Lozenge>Not scored</Lozenge>
        )}
        {similar && similar.recentCount > 0 ? (
          <Lozenge appearance="removed">{`Recurring: ${similar.recentCount} in 12 months`}</Lozenge>
        ) : null}
      </Inline>
      <Progress progress={progress} />
      {message ? (
        <SectionMessage appearance={message.appearance}>
          <Text>{message.text}</Text>
        </SectionMessage>
      ) : null}
      <Tabs id="qualitytrace-tabs">
        <TabList>
          <Tab>Recurrence</Tab>
          <Tab>Risk</Tab>
          <Tab>Root cause</Tab>
          <Tab>Actions</Tab>
          <Tab>8D record</Tab>
          <Tab>Report</Tab>
        </TabList>
        <TabPanel>
          <Box paddingBlock="space.150">
            <RecurrenceTab similar={similar} loading={similarLoading} error={similarError} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlock="space.150">
            <RiskTab key={`risk${version}`} {...tabProps} suggestedOccurrence={similar?.suggestedOccurrence} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlock="space.150">
            <RootCauseTab key={`rc${version}`} {...tabProps} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlock="space.150">
            <ActionsTab key={`act${version}`} {...tabProps} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlock="space.150">
            <RecordTab key={`rec${version}`} {...tabProps} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlock="space.150">
            <ReportTab key={`rep${version}`} {...tabProps} />
          </Box>
        </TabPanel>
      </Tabs>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
