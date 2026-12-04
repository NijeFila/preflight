import {
  nextQuestion,
  pruneAnswers,
  recommendHosting,
  relevantQuestions,
  type AdvisorQuestion,
  type Answers,
  type Explanation,
  type MessageKey,
  type QuestionId,
  type Recommendation,
} from '@nijefila/preflight';
import type { RefObject } from 'preact';
import { useMemo, useRef, useState } from 'preact/hooks';
import { Mark } from '../components/Mark';
import { useI18n } from '../i18n';
import { href, navigate } from '../lib/router';
import type { Tone } from '../lib/status';
import { useFocusOnChange, useView } from '../lib/view';

/** Questions that have help text in the engine's catalog (`advisor.h.*`). */
const HELP: ReadonlySet<QuestionId> = new Set([
  'backend',
  'database',
  'storage',
  'email',
  'location',
]);

const CONFIDENCE_TONE: Readonly<Record<Recommendation['confidence'], Tone>> = {
  clear: 'go',
  tentative: 'caution',
  insufficient: 'unknown',
};

export function Advisor() {
  const { t } = useI18n();
  const [answers, setAnswers] = useState<Answers>({});
  const [step, setStep] = useState(0);
  const [finished, setFinished] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const question = useRef<HTMLHeadingElement>(null);

  const questions = relevantQuestions(answers);
  const current = questions[step] ?? nextQuestion(answers) ?? questions[0];
  useView(finished ? t('title.result') : t('title.advisor'), heading);
  // A new question moves focus to its text; the result moves it to the result heading.
  useFocusOnChange(finished ? heading : question, finished ? 'result' : current?.id);

  const answer = (id: QuestionId, value: string): void => {
    const updated = pruneAnswers({ ...answers, [id]: value });
    const list = relevantQuestions(updated);
    const position = list.findIndex((q) => q.id === id);
    setAnswers(updated);
    if (position + 1 < list.length) {
      setStep(position + 1);
      return;
    }
    // Every question up to here is answered, so this is null unless a later answer was pruned.
    const open = nextQuestion(updated);
    if (open) setStep(list.findIndex((q) => q.id === open.id));
    else setFinished(true);
  };

  const back = (): void => {
    if (step === 0) navigate('home');
    else setStep(step - 1);
  };

  if (finished) {
    return (
      <AdvisorResult
        heading={heading}
        answers={answers}
        onChange={() => {
          setStep(questions.length - 1);
          setFinished(false);
        }}
        onRestart={() => {
          setAnswers({});
          setStep(0);
          setFinished(false);
        }}
      />
    );
  }

  return (
    <AdvisorStep
      key={current?.id}
      heading={heading}
      questionHeading={question}
      question={current ?? { id: 'purpose', options: [] }}
      position={step + 1}
      total={questions.length}
      initial={current ? answers[current.id] : undefined}
      last={step + 1 >= questions.length}
      onAnswer={answer}
      onBack={back}
    />
  );
}

interface StepProps {
  heading: RefObject<HTMLHeadingElement | null>;
  questionHeading: RefObject<HTMLHeadingElement | null>;
  question: AdvisorQuestion;
  position: number;
  total: number;
  initial: string | undefined;
  last: boolean;
  onAnswer: (id: QuestionId, value: string) => void;
  onBack: () => void;
}

function AdvisorStep({
  heading,
  questionHeading,
  question,
  position,
  total,
  initial,
  last,
  onAnswer,
  onBack,
}: StepProps) {
  const { t, lib } = useI18n();
  const [selected, setSelected] = useState<string | undefined>(initial);
  const [missing, setMissing] = useState(false);

  const help = HELP.has(question.id) ? lib(`advisor.h.${question.id}` as MessageKey) : null;
  const helpId = `help-${question.id}`;

  return (
    <div class="page advisor">
      <h1 ref={heading} tabIndex={-1}>
        {t('advisor.title')}
      </h1>
      <p class="lead">{t('advisor.intro')}</p>

      <form
        class="advisor-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (selected === undefined) setMissing(true);
          else onAnswer(question.id, selected);
        }}
      >
        <div class="step-progress">
          <p class="step-count">{t('advisor.step', { current: position, total })}</p>
          <ol class="step-track" aria-hidden="true">
            {Array.from({ length: total }, (_, index) => (
              <li
                key={index}
                class={index + 1 < position ? 'done' : index + 1 === position ? 'current' : ''}
              />
            ))}
          </ol>
        </div>

        <fieldset class="question" aria-describedby={help ? helpId : undefined}>
          <legend>
            <h2 ref={questionHeading} tabIndex={-1}>
              {lib(`advisor.q.${question.id}`)}
            </h2>
          </legend>
          {help && (
            <p id={helpId} class="help">
              {help}
            </p>
          )}
          <div class="options">
            {question.options.map((option) => (
              <label key={option} class={selected === option ? 'option selected' : 'option'}>
                <input
                  type="radio"
                  name={question.id}
                  value={option}
                  checked={selected === option}
                  onChange={() => {
                    setSelected(option);
                    setMissing(false);
                  }}
                />
                <span>{lib(`advisor.o.${question.id}.${option}` as MessageKey)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {missing && (
          <p class="field-error" role="alert">
            {t('advisor.required')}
          </p>
        )}

        <div class="actions">
          <button type="button" class="button" onClick={onBack}>
            {t('advisor.back')}
          </button>
          <button type="submit" class="button primary">
            {last ? t('advisor.showResult') : t('advisor.continue')}
          </button>
        </div>
      </form>
    </div>
  );
}

interface ResultProps {
  heading: RefObject<HTMLHeadingElement | null>;
  answers: Answers;
  onChange: () => void;
  onRestart: () => void;
}

function AdvisorResult({ heading, answers, onChange, onRestart }: ResultProps) {
  const { t, lib, msg } = useI18n();
  const result = useMemo(() => recommendHosting(answers), [answers]);
  const { category, confidence, requirements } = result;

  return (
    <div class="page advisor-result">
      <h1 ref={heading} tabIndex={-1}>
        {t('advisor.result.title')}
      </h1>

      <section class="answer-panel" aria-labelledby="recommended">
        <div class="answer-main">
          <h2 id="recommended">
            {category ? lib(`category.${category}`) : t('advisor.result.none')}
          </h2>
          {category && <p class="answer-description">{lib(`category.${category}.description`)}</p>}
          <p class="answer-confidence">
            <Mark tone={CONFIDENCE_TONE[confidence]}>{t(`advisor.confidence.${confidence}`)}</Mark>
          </p>
        </div>
        {result.reasons.length > 0 && (
          <div class="answer-why">
            <h3>{t('advisor.result.why')}</h3>
            <ul class="text-list">
              {result.reasons.map((reason) => (
                <li key={reason.code}>{msg(reason)}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section class="block" aria-labelledby="needs">
        <h2 id="needs">{t('advisor.result.requirements')}</h2>
        <div class="requirement-groups">
          <RequirementGroup
            id="known"
            title={t('advisor.result.known')}
            items={requirements.known}
          />
          <RequirementGroup
            id="estimates"
            title={t('advisor.result.estimates')}
            items={requirements.estimates}
          />
          <RequirementGroup
            id="unknowns"
            title={t('advisor.result.unknowns')}
            items={requirements.unknowns}
          />
        </div>
      </section>

      <div class="block-pair">
        {result.alternatives.length > 0 && (
          <section class="block" aria-labelledby="alternatives">
            <h2 id="alternatives">{t('advisor.result.alternatives')}</h2>
            <ul class="alternatives">
              {result.alternatives.map((alternative) => (
                <li key={alternative.category}>
                  <strong>{lib(`category.${alternative.category}`)}</strong>
                  <span>{msg(alternative.reason)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {result.nextSteps.length > 0 && (
          <section class="block" aria-labelledby="next">
            <h2 id="next">{t('advisor.result.next')}</h2>
            <ol class="text-list numbered">
              {result.nextSteps.map((stepItem) => (
                <li key={stepItem.code}>{msg(stepItem)}</li>
              ))}
            </ol>
          </section>
        )}
      </div>

      <div class="actions">
        <a class="button primary" href={href('analyze')}>
          {t('advisor.result.check')}
        </a>
        <button type="button" class="button" onClick={onChange}>
          {t('advisor.result.change')}
        </button>
        <button type="button" class="button" onClick={onRestart}>
          {t('advisor.result.restart')}
        </button>
      </div>
    </div>
  );
}

function RequirementGroup({
  id,
  title,
  items,
}: {
  id: string;
  title: string;
  items: Explanation[];
}) {
  const { t, msg } = useI18n();
  return (
    <section class={`requirement-group group-${id}`} aria-labelledby={`group-${id}`}>
      <h3 id={`group-${id}`}>{title}</h3>
      {items.length > 0 ? (
        <ul class="text-list">
          {items.map((item) => (
            <li key={item.code}>{msg(item)}</li>
          ))}
        </ul>
      ) : (
        <p class="empty">{t('advisor.result.empty')}</p>
      )}
    </section>
  );
}
