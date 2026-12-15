import type { HostingCategory } from '../compat/profile.js';
import { explain, type MessageKey } from '../i18n/messages.js';
import type { Explanation, Params } from '../report/types.js';

/**
 * The questionnaire for people who do not have a project yet. Every question accepts
 * `unknown`, and the recommendation keeps what the person said apart from estimates and from what
 * is still unknown. No resource figures are invented: the advisor names categories and
 * requirements, never CPU or memory sizes.
 */
export const QUESTIONS = {
  purpose: ['website', 'blog', 'store', 'webapp', 'existing', 'unknown'],
  platform: ['wordpress', 'static', 'custom', 'unknown'],
  storeSize: ['small', 'large', 'unknown'],
  stack: ['php', 'node', 'python', 'frontend', 'containers', 'unknown'],
  backend: ['yes', 'no', 'unknown'],
  database: ['yes', 'no', 'unknown'],
  sites: ['one', 'few', 'many', 'unknown'],
  storage: ['under-1', '1-10', '10-50', 'over-50', 'unknown'],
  email: ['yes', 'no', 'unknown'],
  traffic: ['small', 'medium', 'large', 'unknown'],
  experience: ['none', 'basic', 'admin', 'unknown'],
  location: ['none', 'country', 'eu', 'unknown'],
} as const;

export type QuestionId = keyof typeof QUESTIONS;
export type Answers = { [Q in QuestionId]?: (typeof QUESTIONS)[Q][number] };

export interface AdvisorQuestion {
  id: QuestionId;
  options: readonly string[];
}

const ORDER: readonly QuestionId[] = [
  'purpose',
  'platform',
  'storeSize',
  'stack',
  'backend',
  'database',
  'sites',
  'storage',
  'email',
  'traffic',
  'experience',
  'location',
];

function isRelevant(id: QuestionId, answers: Answers): boolean {
  const { purpose, platform, stack } = answers;
  if (purpose === 'existing') return id === 'purpose';
  switch (id) {
    case 'platform':
      return purpose !== 'webapp';
    case 'storeSize':
      return purpose === 'store';
    case 'stack':
      return purpose === 'webapp' || platform === 'custom';
    case 'backend':
      return purpose === 'webapp' || (platform === 'custom' && stack !== 'frontend');
    case 'database':
      return purpose !== 'store' && platform !== 'wordpress';
    default:
      return true;
  }
}

/** Questions that apply given the answers so far, in the order they should be asked. */
export function relevantQuestions(answers: Answers): AdvisorQuestion[] {
  return ORDER.filter((id) => isRelevant(id, answers)).map((id) => ({
    id,
    options: QUESTIONS[id],
  }));
}

/** The first relevant question without an answer, or null when the questionnaire is complete. */
export function nextQuestion(answers: Answers): AdvisorQuestion | null {
  return relevantQuestions(answers).find((question) => answers[question.id] === undefined) ?? null;
}

/**
 * Walks the questions in order and keeps the answers that apply, so `fill` can stand in for
 * questions that were not answered. Relevance depends only on earlier questions.
 */
function applicable(answers: Answers, fill?: 'unknown'): Answers {
  const kept: Partial<Record<QuestionId, string>> = {};
  for (const id of ORDER) {
    if (!isRelevant(id, kept as Answers)) continue;
    const value = answers[id] ?? fill;
    if (value !== undefined) kept[id] = value;
  }
  return kept as Answers;
}

/** Drops answers to questions that are no longer relevant, e.g. after an earlier answer changed. */
export function pruneAnswers(answers: Answers): Answers {
  return applicable(answers);
}

export interface Recommendation {
  /** null when the answers do not support a recommendation, or the person already has a project. */
  category: HostingCategory | null;
  confidence: 'clear' | 'tentative' | 'insufficient';
  alternatives: { category: HostingCategory; reason: Explanation }[];
  reasons: Explanation[];
  requirements: {
    /** Follows directly from an answer. */
    known: Explanation[];
    /** Based on the person's own estimates; worth re-checking later. */
    estimates: Explanation[];
    /** Answered with "I don't know" or not asked; listed so they can be found out. */
    unknowns: Explanation[];
  };
  nextSteps: Explanation[];
}

class Builder {
  category: HostingCategory | null = null;
  confidence: Recommendation['confidence'] = 'clear';
  readonly alternatives: Recommendation['alternatives'] = [];
  readonly reasons: Explanation[] = [];
  readonly known: Explanation[] = [];
  readonly estimates: Explanation[] = [];
  readonly unknowns: Explanation[] = [];
  readonly nextSteps: Explanation[] = [];

  choose(category: HostingCategory, reason: MessageKey, params: Params = {}): void {
    this.category = category;
    this.reasons.push(explain(reason, params));
  }

  alternative(category: HostingCategory, reason: MessageKey): void {
    if (category === this.category || this.alternatives.some((a) => a.category === category))
      return;
    this.alternatives.push({ category, reason: explain(reason) });
  }

  build(): Recommendation {
    return {
      category: this.category,
      confidence: this.confidence,
      alternatives: this.alternatives,
      reasons: this.reasons,
      requirements: { known: this.known, estimates: this.estimates, unknowns: this.unknowns },
      nextSteps: this.nextSteps,
    };
  }
}

/** A deterministic recommendation from the answers. Unanswered questions count as unknown. */
export function recommendHosting(input: Answers): Recommendation {
  const answers = applicable(input, 'unknown');
  const r = new Builder();
  const { purpose, platform, stack, backend, experience } = answers;

  if (purpose === 'existing') {
    r.confidence = 'insufficient';
    r.reasons.push(explain('advisor.reason.existing'));
    r.nextSteps.push(explain('advisor.step.analyze'));
    return r.build();
  }

  const wordpress = platform === 'wordpress';
  const staticSite = platform === 'static' || stack === 'frontend';
  const needsDatabase = purpose === 'store' || wordpress || answers.database === 'yes';
  const background = backend === 'yes';
  const administers = experience === 'admin';
  const heavy =
    answers.traffic === 'large' ||
    answers.storeSize === 'large' ||
    answers.storage === 'over-50' ||
    answers.sites === 'many';

  if (staticSite && !needsDatabase && !background) {
    r.choose('static', 'advisor.reason.static');
    if (answers.database === 'unknown' || backend === 'unknown') {
      r.confidence = 'tentative';
      r.alternative('shared', 'advisor.alt.shared-if-forms');
    }
    if (answers.email === 'yes') r.alternative('shared', 'advisor.alt.shared-email');
  } else if (wordpress || (purpose === 'store' && platform === 'unknown')) {
    if (heavy) {
      r.choose(
        administers ? 'vps' : 'managed',
        administers ? 'advisor.reason.wordpress-heavy-admin' : 'advisor.reason.wordpress-heavy',
      );
      r.alternative(
        administers ? 'managed' : 'vps',
        administers ? 'advisor.alt.managed' : 'advisor.alt.vps-admin',
      );
      r.alternative('shared', 'advisor.alt.shared-start');
    } else {
      r.choose('shared', wordpress ? 'advisor.reason.wordpress' : 'advisor.reason.store');
      r.alternative('managed', 'advisor.alt.managed-growth');
    }
    if (!wordpress) r.confidence = 'tentative';
  } else if (stack === 'php') {
    r.choose('php', background ? 'advisor.reason.php-background' : 'advisor.reason.php');
    if (!background && !heavy) r.alternative('shared', 'advisor.alt.shared-simple-php');
    r.alternative(
      administers ? 'vps' : 'managed',
      administers ? 'advisor.alt.vps-admin' : 'advisor.alt.managed',
    );
  } else if (stack === 'node') {
    r.choose('node', 'advisor.reason.node');
    r.alternative('container', 'advisor.alt.container');
    r.alternative(
      administers ? 'vps' : 'managed',
      administers ? 'advisor.alt.vps-admin' : 'advisor.alt.managed',
    );
  } else if (stack === 'python') {
    r.choose('python', 'advisor.reason.python');
    r.alternative('container', 'advisor.alt.container');
    r.alternative(
      administers ? 'vps' : 'managed',
      administers ? 'advisor.alt.vps-admin' : 'advisor.alt.managed',
    );
  } else if (stack === 'containers') {
    r.choose('container', 'advisor.reason.container');
    r.alternative(
      administers ? 'vps' : 'managed',
      administers ? 'advisor.alt.vps-admin' : 'advisor.alt.managed',
    );
  } else if (staticSite) {
    // A front-end that still needs stored data or background work has a back end somewhere else.
    r.choose('static', 'advisor.reason.static-with-backend');
    r.confidence = 'tentative';
    r.nextSteps.push(explain('advisor.step.ask-developer-backend'));
  } else if (purpose === 'webapp' || platform === 'custom') {
    r.confidence = 'insufficient';
    r.reasons.push(explain('advisor.reason.stack-unknown'));
    r.alternative('php', 'advisor.alt.if-php');
    r.alternative('node', 'advisor.alt.if-node');
    r.alternative('python', 'advisor.alt.if-python');
    r.nextSteps.push(explain('advisor.step.ask-developer-stack'));
  } else {
    r.choose('shared', 'advisor.reason.general');
    r.confidence = 'tentative';
    r.alternative('static', 'advisor.alt.static-simple');
  }

  if (r.category === 'vps' && !administers) {
    r.category = 'managed';
    r.reasons.push(explain('advisor.reason.no-admin'));
  }

  collectRequirements(answers, r, needsDatabase);

  if (r.category !== null)
    r.nextSteps.push(explain('advisor.step.compare', { category: r.category }));
  if (r.category !== null && r.category !== 'static')
    r.nextSteps.push(explain('advisor.step.check-project'));
  return r.build();
}

function collectRequirements(answers: Answers, r: Builder, needsDatabase: boolean): void {
  const unknown = (
    id: 'database' | 'backend' | 'sites' | 'storage' | 'email' | 'traffic' | 'location',
  ): void => {
    r.unknowns.push(explain(`advisor.unknown.${id}`));
  };

  if (needsDatabase)
    r.known.push(
      explain(
        answers.platform === 'wordpress'
          ? 'advisor.known.database-mysql'
          : 'advisor.known.database',
      ),
    );
  else if (answers.database === 'unknown' && answers.platform !== 'wordpress') unknown('database');

  if (answers.backend === 'yes') r.known.push(explain('advisor.known.background'));
  else if (answers.backend === 'unknown') unknown('backend');

  switch (answers.sites) {
    case 'one':
      r.known.push(explain('advisor.known.sites', { count: 1 }));
      break;
    case 'few':
      r.known.push(explain('advisor.known.sites-range', { min: 2, max: 5 }));
      break;
    case 'many':
      r.known.push(explain('advisor.known.sites-many', { min: 6 }));
      break;
    default:
      unknown('sites');
  }

  const storage: Record<string, [number, number | null]> = {
    'under-1': [0, 1],
    '1-10': [1, 10],
    '10-50': [10, 50],
    'over-50': [50, null],
  };
  const range = answers.storage ? storage[answers.storage] : undefined;
  if (range) {
    r.estimates.push(
      range[1] === null
        ? explain('advisor.estimate.storage-over', { min: range[0] })
        : range[0] === 0
          ? explain('advisor.estimate.storage-under', { max: range[1] })
          : explain('advisor.estimate.storage', { min: range[0], max: range[1] }),
    );
  } else unknown('storage');

  if (answers.email === 'yes') {
    r.known.push(explain('advisor.known.email'));
    if (r.category !== null && !['shared', 'managed'].includes(r.category))
      r.nextSteps.push(explain('advisor.step.email-service'));
  } else if (answers.email === 'unknown') unknown('email');

  if (answers.traffic && answers.traffic !== 'unknown') {
    r.estimates.push(explain(`advisor.estimate.traffic-${answers.traffic}`));
    if (answers.traffic === 'large') r.nextSteps.push(explain('advisor.step.measure'));
  } else unknown('traffic');

  if (answers.storeSize === 'large') r.estimates.push(explain('advisor.estimate.store-large'));

  if (answers.location === 'country') r.known.push(explain('advisor.known.location-country'));
  else if (answers.location === 'eu') r.known.push(explain('advisor.known.location-eu'));
  else if (answers.location === 'unknown') unknown('location');

  if (answers.experience === 'none' || answers.experience === 'unknown')
    r.known.push(explain('advisor.known.no-administration'));
}
