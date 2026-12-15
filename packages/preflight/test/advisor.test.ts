import { describe, expect, it } from 'vitest';
import {
  nextQuestion,
  pruneAnswers,
  QUESTIONS,
  recommendHosting,
  relevantQuestions,
  type Answers,
  type QuestionId,
} from '../src/advisor/advisor.js';
import { CATEGORY_ORDER } from '../src/compat/builtin.js';
import { en } from '../src/i18n/en.js';
import { messageIn } from '../src/i18n/messages.js';

function answerAll(choose: (id: QuestionId, options: readonly string[]) => string): Answers {
  let answers: Answers = {};
  for (let question = nextQuestion(answers); question; question = nextQuestion(answers)) {
    answers = { ...answers, [question.id]: choose(question.id, question.options) };
  }
  return answers;
}

/** A small deterministic generator, so the sampled paths are the same on every run. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return state / 2 ** 31;
  };
}

describe('hosting advisor', () => {
  it('suggests shared hosting for a WordPress blog', () => {
    const result = recommendHosting({
      purpose: 'blog',
      platform: 'wordpress',
      sites: 'one',
      storage: '1-10',
      email: 'yes',
      traffic: 'small',
      experience: 'none',
      location: 'none',
    });
    expect(result.category).toBe('shared');
    expect(result.confidence).toBe('clear');
    expect(result.reasons.length).toBeGreaterThan(0);
  });

  it('suggests static hosting for a static site', () => {
    expect(recommendHosting({ purpose: 'website', platform: 'static' }).category).toBe('static');
  });

  it('suggests a matching runtime for a web application', () => {
    expect(
      recommendHosting({ purpose: 'webapp', stack: 'node', backend: 'yes', database: 'yes' })
        .category,
    ).toBe('node');
    expect(recommendHosting({ purpose: 'webapp', stack: 'python', backend: 'yes' }).category).toBe(
      'python',
    );
    expect(
      recommendHosting({ purpose: 'webapp', stack: 'containers', backend: 'yes' }).category,
    ).toBe('container');
  });

  it('sends people with an existing project to the analysis', () => {
    const result = recommendHosting({ purpose: 'existing' });
    expect(result.category).toBeNull();
    expect(relevantQuestions({ purpose: 'existing' }).map((q) => q.id)).toEqual(['purpose']);
    expect(result.nextSteps.length).toBeGreaterThan(0);
  });

  it('keeps answers, estimates and unknowns apart', () => {
    const result = recommendHosting({
      purpose: 'store',
      platform: 'wordpress',
      storeSize: 'small',
      storage: '10-50',
      traffic: 'unknown',
      email: 'unknown',
    });
    expect(result.requirements.known.length).toBeGreaterThan(0);
    expect(result.requirements.estimates.length).toBeGreaterThan(0);
    expect(result.requirements.unknowns.map((u) => u.code)).toEqual(
      expect.arrayContaining(['advisor.unknown.traffic', 'advisor.unknown.email']),
    );
  });

  it('does not pretend to know when every answer is "I don\'t know"', () => {
    const answers = answerAll(() => 'unknown');
    const result = recommendHosting(answers);
    expect(result.confidence).not.toBe('clear');
    expect(result.requirements.unknowns.length).toBeGreaterThan(0);
  });

  it('stays tentative when it is not known whether there is server work', () => {
    const result = recommendHosting({
      purpose: 'webapp',
      stack: 'frontend',
      backend: 'unknown',
      database: 'no',
    });
    expect(result.category).toBe('static');
    expect(result.confidence).toBe('tentative');
  });

  it('drops answers that depend on dropped answers', () => {
    const pruned = pruneAnswers({
      purpose: 'webapp',
      platform: 'wordpress',
      stack: 'frontend',
      backend: 'no',
      database: 'yes',
    });
    expect(pruned).toEqual({
      purpose: 'webapp',
      stack: 'frontend',
      backend: 'no',
      database: 'yes',
    });
    // A front end that stores data has its back end elsewhere; that is not a plain static site.
    const result = recommendHosting(pruned);
    expect(result.reasons.map((r) => r.code)).toEqual(['advisor.reason.static-with-backend']);
    expect(result.confidence).toBe('tentative');
  });

  it('treats a question that was not answered like "I don\'t know"', () => {
    expect(recommendHosting({ purpose: 'store' })).toEqual(
      recommendHosting({ purpose: 'store', platform: 'unknown' }),
    );
  });

  it('drops answers that no longer apply after an earlier answer changes', () => {
    const answers: Answers = { purpose: 'store', platform: 'wordpress', storeSize: 'large' };
    expect(pruneAnswers({ ...answers, purpose: 'blog' })).not.toHaveProperty('storeSize');
  });

  it('offers "I don\'t know" and has text for every question and option', () => {
    for (const [id, options] of Object.entries(QUESTIONS)) {
      expect(options).toContain('unknown');
      expect(en).toHaveProperty(`advisor.q.${id}`);
      for (const option of options) expect(en).toHaveProperty(`advisor.o.${id}.${option}`);
    }
  });

  it('holds its rules on many answer paths', () => {
    const random = seeded(7);
    for (let run = 0; run < 400; run++) {
      const answers = answerAll(
        (_, options) => options[Math.floor(random() * options.length)] ?? 'unknown',
      );
      const result = recommendHosting(answers);
      expect(result).toEqual(recommendHosting(answers));
      if (result.category) expect(CATEGORY_ORDER).toContain(result.category);
      expect(result.alternatives.map((a) => a.category)).not.toContain(result.category);
      const all = [
        ...result.reasons,
        ...result.requirements.known,
        ...result.requirements.estimates,
        ...result.requirements.unknowns,
        ...result.nextSteps,
        ...result.alternatives.map((a) => a.reason),
      ];
      for (const explanation of all) {
        expect(messageIn(explanation, 'sr')).not.toMatch(/\{[\w-]+\}/);
        // The advisor names categories and requirements; it does not invent server sizes.
        expect(explanation.message).not.toMatch(/\b\d+\s?(?:vCPU|CPU|cores?|GB RAM|MB RAM)\b/i);
      }
    }
  });
});
