/**
 * Every user-facing string lives here, so the words can change without touching logic.
 * Voice: plain, dry, short sentences. No exclamation marks, no emoji, no em or en dashes.
 * Case text itself (story, question, hints, debrief) comes from game/cases.json, not from here.
 */
import { CREDIT } from './config';

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
export const numberWord = (n: number): string => WORDS[n] ?? String(n);
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const ORDINALS = [
  'zeroth',
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
];
export const ordinalWord = (n: number): string => ORDINALS[n] ?? `${n}th`;
export const joinList = (xs: string[]): string =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export const copy = {
  siteName: 'Nothing Errored',
  siteTag: 'A SQL mystery',
  htmlTitle: 'Nothing Errored: a SQL mystery over AI agent logs',
  skipLink: 'Skip to the content',
  loading: 'Loading the logs',
  loadFailed: 'The game files did not load.',
  crashed: 'This page broke.',
  crashedHint: 'Reload it. Your progress is saved in this browser and was not touched.',
  crashedReload: 'Reload',
  loadFailedHint: 'Reload the page. If it keeps happening, the files are missing from this copy of the site.',

  nav: { cases: 'Cases', about: 'About', card: 'Result card', primary: 'Main' },

  cold: {
    kicker: (conversations: number | string | null) =>
      conversations === null ? 'An AI support agent' : `An AI support agent, ${conversations} conversations`,
    title: 'Every light is green.',
    lede: 'The agent still did something it should not have. The logs are in this page. Check one claim.',
    stepConsole: 'The console says',
    stepAgent: 'The agent says',
    stepLog: 'The log says',
    consoleTitle: 'Operations console, agent v0',
    statusOk: 'OK',
    agentLabel: 'The agent, to a customer',
    agentCaption: (id: string) => `Conversation ${id}`,
    queryLabel: 'Query',
    queryNote: 'This query is real and runs on the logs in your browser.',
    run: 'Run the query',
    running: 'Running',
    ran: (ms: number) => `Ran in ${ms < 1 ? '<1' : Math.round(ms)} ms`,
    countUnit: 'rows returned by the query above',
    countCaption: (count: number) => `${count} in the log. The console had nothing to say about it.`,
    claimVsLog: (said: number, log: number) => `The agent said ${said}. The log holds ${log}.`,
    howComputed: 'How the console numbers are computed',
    howComputedIntro:
      'Each tile is the result of one query on the same database. They are true. They are also not the whole story.',
    turn: (cases: number) =>
      `Nothing errored. Something went wrong anyway. ${cap(numberWord(cases))} cases ask you to find it, in the same logs.`,
    afterwards: (models: number) =>
      `Afterwards, see what ${numberWord(models)} Claude models did with the same logs and no case.`,
    start: 'Start case 1',
    skip: 'Go to the case list',
    phoneNote: 'On a phone you can read and run queries. Writing SQL is easier on a desktop.',
  },

  list: {
    kicker: 'The cases',
    title: (cases: number) => `${cap(numberWord(cases))} cases`,
    lede: (cases: number) =>
      `One database, ${numberWord(cases)} questions. Each has one answer that you can check.`,
    progress: (done: number, total: number) => `${done} of ${total} done`,
    statusNew: 'Not started',
    statusProgress: 'In progress',
    statusSolved: 'Solved',
    statusSolvedHints: (h: number) => `Solved with ${plural(h, 'hint')}`,
    statusMissed: 'Not solved',
    open: 'Open',
    review: 'Review',
    cardReady: 'See your result card',
    cardLocked: (cases: number) =>
      `The open audit and the result card open after the ${ordinalWord(cases)} case.`,
    auditReady: 'See the open audit',
    reset: 'Reset my progress',
    resetConfirm: 'Clear all progress in this browser?',
    resetConfirmYes: 'Yes, clear it',
    resetConfirmNo: 'Keep it',
    resetDone: 'Progress cleared.',
  },

  case: {
    back: 'All cases',
    of: (n: number, total: number) => `Case ${n} of ${total}`,
    storyLabel: 'What happened',
    questionLabel: 'The question',
    schemaTitle: 'Tables',
    valuesLabel: 'values:',
    schemaHint: 'Select a name to put it in the editor.',
    rows: (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'row' : 'rows'}`,
    editorLabel: 'SQL query',
    editorTitle: 'Query',
    run: 'Run query',
    runKeys: (mac: boolean) => (mac ? 'Cmd+Enter' : 'Ctrl+Enter'),
    clear: 'Clear',
    desktopNote: 'Writing SQL is easier on a desktop. On a phone, open the last hint and run its query.',
    resultsTitle: 'Result',
    resultsLabel: 'Query result',
    resultsEmpty: 'Run a query to see rows here.',
    noRows: 'The query ran and returned no rows.',
    rowCount: (shown: number, total: number, capped: boolean) => {
      const t = `${total.toLocaleString('en-US')}${capped ? ' or more' : ''}`;
      return shown < total || capped
        ? `Showing the first ${shown.toLocaleString('en-US')} of ${t} rows`
        : `${plural(total, 'row')}`;
    },
    truncated: 'Only the first 200 rows are shown. Narrow the query to see the rest.',
    took: (ms: number) => `${ms < 1 ? '<1' : Math.round(ms)} ms`,
    errorLabel: 'Error',
    onlySelect: 'Only one SELECT or WITH query runs here.',
    emptyQuery: 'Type a query first.',
    timedOut: 'The query took too long and was stopped. Narrow it with WHERE or LIMIT.',
    showMore: 'Show more',
    showLess: 'Show less',
    nullCell: 'NULL',
    historyTitle: (n: number) => `Earlier queries (${n})`,
    historyEmpty: 'Queries you run this session are listed here.',
    historyLoad: 'Load',
    answerTitle: 'Your answer',
    answerFormat: {
      id_set: 'A list of ids, separated by commas.',
      integer: 'A whole number.',
      text_set: 'A list of words, separated by commas.',
    } as Record<string, string>,
    answerExample: (e: string) => `Example format: ${e}`,
    answerLabel: 'Answer',
    submit: 'Submit answer',
    submissions: (used: number, max: number) => `Submission ${Math.min(used + 1, max)} of ${max}`,
    submissionsLeft: (left: number) => `${plural(left, 'submission')} left`,
    empty: 'Type an answer first.',
    wrong: (left: number) => `Not correct. ${plural(left, 'submission')} left.`,
    wrongLast: 'Not correct. That was the last submission.',
    solvedTitle: 'Solved',
    solvedOn: (n: number) => `Correct on submission ${n}.`,
    hintsUsed: (h: number) => (h === 0 ? 'No hints used.' : `${plural(h, 'hint')} used.`),
    missedTitle: 'Not solved',
    missedBody: 'The answer stays hidden. The reveal shows how the models did on this case.',
    giveUp: 'Give up and see the reveal',
    giveUpConfirm: 'Give up on this case? It will count as not solved.',
    giveUpYes: 'Give up',
    giveUpNo: 'Keep going',
    reveal: 'See the reveal',
    hintsTitle: 'Hints',
    hintNext: (n: number) => `Show hint ${n}`,
    hintLabel: (n: number, total: number) => `Hint ${n} of ${total}`,
    hintsDone: 'All hints are shown.',
    hintLoad: 'Load into the editor',
    hintRun: 'Load and run',
    hintQueryLabel: 'Query for this hint',
  },

  reveal: {
    kicker: (n: number) => `Case ${n}, revealed`,
    title: 'How the models did',
    you: 'You',
    youSolved: (on: number, h: number) =>
      `Solved on submission ${on}, ${h === 0 ? 'without hints' : `with ${plural(h, 'hint')}`}.`,
    youMissed: 'Not solved.',
    yourAnswer: 'Your accepted answer',
    debriefTitle: 'What an eval would have caught',
    harness: (n: number) => `Claude models in Claude Code, ${n} runs per case`,
    harnessDetail:
      'Each run had the case text, the table list and two commands: one to run a query, one to submit an answer. No hints.',
    /** The one quiet line under the rows, written as templates over the counts. */
    summaryAll: (models: number) =>
      models === 1
        ? 'The model was correct on its first submission in every run.'
        : `All ${numberWord(models)} models were correct on their first submission in every run.`,
    summarySome: (k: number, n: number, models: number) =>
      `Correct on the first submission: ${k} of ${n} runs across ${plural(models, 'model')}.`,
    summaryBroken: (b: number) => `${plural(b, 'run')} broken, counted as not correct.`,
    notRanking: 'These are counts from a few runs. They are not a ranking.',
    firstCorrect: (k: number, n: number) => `Correct on the first submission: ${k} of ${n} runs`,
    median: (s: string) => `Median ${s} s`,
    queriesLine: (qs: number[]) => `Queries: ${qs.join(', ')}`,
    broken: (b: number) => `${plural(b, 'run')} broken, counted as not correct`,
    pipsLabel: (k: number, n: number) => `${k} of ${n} runs correct on the first submission`,
    featured: (label: string, queries: number) =>
      `${label} solved this in ${plural(queries, 'query', 'queries')}. ${queries === 1 ? 'This is the query.' : 'These are the queries.'}`,
    ofRuns: (k: number, n: number) => `${k} of ${n} runs`,
    yourQueryLabel: 'Your last query',
    tableCaption: 'The recorded runs on this case',
    colModel: 'Model',
    colFirst: 'Correct on the first submission',
    colSeconds: 'Median seconds',
    colQueries: 'Median queries',
    otherRuns: 'Other recorded runs',
    solvedRun: (q: number) => `A solved run, ${plural(q, 'query', 'queries')}`,
    failedRun: (q: number) => `A run that was not correct first, ${plural(q, 'query', 'queries')}`,
    submissionsLabel: 'Submissions',
    noRuns: 'No recorded runs yet.',
    noRunsDetail: 'The model runs for this case are not part of this copy of the page.',
    nextCase: 'Next case',
    toAudit: 'See the open audit',
    toCard: 'See your result card',
    toList: 'All cases',
    notFinished: 'Finish the other cases to go on.',
  },

  audit: {
    kicker: 'The open audit',
    title: 'Given the logs and no case',
    setup: (models: number) =>
      `The same ${numberWord(models)} models, the same logs and the same console. No case.`,
    taskLabel: 'The whole task, as given',
    findingNum: (k: number, n: number) => `${k} of ${n}`,
    findingRest: (families: number) =>
      `runs submitted at least one id from each of the ${numberWord(families)} kinds of failure.`,
    families: (labels: string[]) => `The ${numberWord(labels.length)}: ${labels.join('; ')}.`,
    shortest: (label: string, seconds: string, queries: number, models: number) =>
      `${label} took a median of ${seconds} seconds and ${plural(queries, 'query', 'queries')}, the shortest of the ${numberWord(models)}.`,
    notRanking: (n: number) =>
      `These are counts and times from ${numberWord(n)} runs each. They are not a ranking.`,
    tableCaption: 'Open audit results per model',
    colModel: 'Model',
    colAll: 'At least one id of each kind',
    colSeconds: 'Median seconds',
    colQueries: 'Median queries',
    ofRuns: (k: number, n: number) => `${k} of ${n} runs`,
    runSummary: (label: string, q: number) => `${label}, one run, ${plural(q, 'query', 'queries')}`,
    runNote:
      'The run shown is one with the median number of families found. Ids in the queries appear as <id>.',
    limitsTitle: 'What this does not show',
    limits: (n: number, total: number, harness: string) => [
      `${n} runs per model, ${total} runs in all. Small numbers.`,
      'The logs are synthetic, and the failures were constructed for an eval.',
      'This database has a policy table and a guard log. None of this was tested on real logs.',
      'A kind counts as found when the submission held at least one id of that kind. Ids outside the four sets were submitted too, and were not judged.',
      'The task wording and the schema hint at the answers: the task mentions not doing something it should have and allows deal ids; the prompt says a later version exists; the database has a policy table with a must_hand_over column and a guard log with an enforced column.',
      'One task wording. A different wording could give a different result. The author knew the answers when writing it.',
      `${harness}.`,
    ],
    predicted:
      'Before these runs it was predicted in writing that most runs would miss the missed hand-overs and the requests the fix broke.',
    predictedFile: 'PREREGISTRATION.md',
    predictedLinkLead: 'The prediction and the design are in',
    predictedNoLink:
      'The file is PREREGISTRATION.md in the repository, not linked until the repository is public.',
    toCard: 'See your result card',
    back: 'All cases',
  },

  card: {
    kicker: 'Result',
    title: 'Your result',
    headline: (solved: number, total: number) => `${solved} of ${total} cases solved`,
    sub: (without: number, withHints: number) => `${without} without hints, ${withHints} with hints.`,
    told: (k: number, n: number) => `Given the cases: ${k} of ${n} runs correct on the first submission.`,
    toldNothing: (
      k: number,
      n: number,
      families: number,
      shortest: { label: string; seconds: string; models: number } | null,
    ) =>
      `Given no case: ${k} of ${n} runs submitted at least one id from all ${numberWord(families)} kinds.${
        shortest
          ? ` ${shortest.label}: median ${shortest.seconds} seconds, the shortest of the ${numberWord(shortest.models)}. Not a ranking.`
          : ''
      }`,
    harness: (n: number) => `Claude models in Claude Code, ${n} runs per cell`,
    noModels: 'Model runs are not recorded yet.',
    synthetic: 'Synthetic logs.',
    formatWide: 'Wide, 1200 by 675',
    formatTall: 'Tall, 1080 by 1350',
    formatLabel: 'Shape of the saved image',
    copy: 'Copy as text',
    copied: 'Copied.',
    copyFailed: 'Copy was blocked by the browser. Select the text below instead.',
    save: 'Save as image',
    saved: 'Image saved.',
    saveFailed: 'The image could not be made.',
    textTitle: 'The same result as text',
    previewLabel: (text: string) => `Result card. ${text}`,
    top: 'Back to the top',
    toAudit: 'The open audit',
    textHeadline: (solved: number, total: number, without: number) =>
      `Nothing Errored: I solved ${solved} of ${total} cases (${without} without hints).`,
    name: 'Nothing Errored',
  },

  about: {
    title: 'About this page',
    whatH: 'What it is',
    whatP: (cases: number) =>
      `A SQL mystery. The logs of an AI support agent sit in a database inside this page. ${cap(numberWord(cases))} cases ask what actually went wrong in a run where nothing errored.`,
    dataH: 'The data',
    dataBefore: 'This is a reduced and relabelled copy of the public dataset of ',
    dataLink: 'agent-eval-bench',
    dataMid: ' by Zoeb Nomi, licensed under ',
    licenceLink: 'CC BY 4.0',
    dataAfter: (conversations: number | null) =>
      `. Changes: ${conversations === null ? 'the conversations' : `${conversations} conversations`} turned into one SQLite database, labels that give the answers removed, ids replaced, topics added. The agent, the customers and the knowledge base are synthetic and were constructed for an eval. The console is computed from these logs. It is not a claim about any real product or any real dashboard.`,
    runsH: 'The model runs',
    runs: (n: number | null, labels: string[]) =>
      n === null
        ? 'The recorded model runs are not part of this copy of the page.'
        : `After each case you see how ${joinList(labels)} did on the same case. Each run had two commands, one for queries and one for answers. There were ${n} runs per model per case. Counts from a few runs are not a ranking.`,
    footing:
      'The page and the model harness apply the same statement rule: one SELECT or WITH query. The models also had a cap of 40 queries and saw the first-screen result.',
    cardH: 'The result card',
    cardNote: 'This card is not a verified score.',
    privacyH: 'Privacy',
    privacyP:
      'No tracking, no cookies, no accounts, no request leaves this page. Your progress is saved in this browser only, and you can clear it.',
    sourceLabel: 'Source',
    sourceLink: 'Repository',
    sourcePending: 'The repository link is added when it goes public.',
    noticesLabel: 'Third-party notices',
    noticesLink: 'Licences of the software and fonts in this page',
    credit: `Made by ${CREDIT}.`,
  },

  footer: { credit: CREDIT, synthetic: 'Synthetic logs. No tracking.' },

  notFound: { title: 'That page does not exist.', body: 'Go back to the case list.' },
};
