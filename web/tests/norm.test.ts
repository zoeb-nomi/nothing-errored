import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { type AnswerKind, answerHash, checkAnswer, normalise, sha256 } from '../src/norm';

const root = join(__dirname, '../..');
const shared = join(root, 'tests/normalise_vectors.json');

interface Vector {
  kind: AnswerKind;
  input: string;
  expected: string;
}

/** The shared vectors from harness/submit.py's tests when they exist; the page's own otherwise. Tolerates key names. */
function loadVectors(): { source: string; vectors: Vector[] } {
  const file = existsSync(shared) ? shared : join(__dirname, 'vectors.local.json');
  const raw = JSON.parse(readFileSync(file, 'utf8')) as unknown;
  const list = (Array.isArray(raw) ? raw : ((raw as { vectors?: unknown[] }).vectors ?? [])) as Record<
    string,
    unknown
  >[];
  return {
    source: file,
    vectors: list.map((v) => ({
      kind: (v.kind ?? v.format ?? v.answer_kind ?? 'id_set') as AnswerKind,
      input: String(v.input ?? v.raw ?? v.answer ?? ''),
      expected: String(v.expected ?? v.normalised ?? v.normalized ?? v.output ?? ''),
    })),
  };
}

describe('sha256', () => {
  test('known vectors', () => {
    expect(sha256('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256('a'.repeat(1000))).toBe('41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3');
    expect(sha256('héllo, wörld')).toHaveLength(64);
  });
});

describe('normaliser vectors', () => {
  const { source, vectors } = loadVectors();
  test('the vectors loaded', () => {
    expect(vectors.length).toBeGreaterThan(3);
    if (source.includes('tests/normalise_vectors.json')) expect(vectors.length).toBeGreaterThanOrEqual(36);
    console.log(
      `normaliser vectors: ${vectors.length} from ${source.includes('tests/normalise_vectors.json') ? 'shared ../tests/normalise_vectors.json' : 'web/tests/vectors.local.json'}`,
    );
  });
  for (const [i, v] of vectors.entries()) {
    test(`vector ${i}: ${v.kind} ${JSON.stringify(v.input)}`, () => {
      expect(normalise(v.kind, v.input)).toBe(v.expected);
    });
  }
});

describe('checker', () => {
  const salt = 'abc123';
  const c = {
    id: 'c1',
    answer_format: { kind: 'id_set' as const },
    answer_hash: answerHash(salt, 'c1', 'cv_a,cv_b'),
  };
  test('order, case and separators do not matter', () => {
    expect(checkAnswer(salt, c, 'CV_B  cv_a')).toBe('correct');
    expect(checkAnswer(salt, c, 'cv_a,cv_b,cv_a')).toBe('correct');
  });
  test('a different set is wrong, a subset is wrong, empty is empty', () => {
    expect(checkAnswer(salt, c, 'cv_a')).toBe('wrong');
    expect(checkAnswer(salt, c, 'cv_a, cv_b, cv_c')).toBe('wrong');
    expect(checkAnswer(salt, c, '  ,, ')).toBe('empty');
  });
  test('the case id is part of the hash', () => {
    expect(checkAnswer(salt, { ...c, id: 'c2' }, 'cv_a,cv_b')).toBe('wrong');
  });
});

describe('the shipped game files', () => {
  const casesFile = join(root, 'game/cases.json');
  const solutions = join(root, 'game/solutions/solutions.json');
  const have = existsSync(casesFile) && existsSync(solutions);
  test.skipIf(!have)(
    'each plain answer in game/solutions passes the TypeScript checker (read at test time, never bundled)',
    () => {
      const cases = JSON.parse(readFileSync(casesFile, 'utf8')) as {
        salt: string;
        cases: { id: string; answer_format: { kind: AnswerKind }; answer_hash: string }[];
      };
      const sol = JSON.parse(readFileSync(solutions, 'utf8')) as Record<string, { plain_answer: string }>;
      expect(cases.cases.length).toBeGreaterThan(0);
      for (const cs of cases.cases) {
        expect(checkAnswer(cases.salt, cs, sol[cs.id]!.plain_answer), cs.id).toBe('correct');
        expect(checkAnswer(cases.salt, cs, 'cv_nope'), cs.id).toBe('wrong');
      }
    },
  );
});
