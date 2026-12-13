import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	classroomPrompt,
	contextualPrompt,
	dismissalKey,
	mingaPrompt,
	opensWithinDay,
	readContextualDismissals,
	saveContextualDismissal,
	type ContextualFacts
} from './contextual.ts';

const NOW = new Date(2026, 11, 14, 8, 0);
const hours = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

function facts(over: Partial<ContextualFacts> = {}): ContextualFacts {
	return {
		now: NOW,
		isMobile: false,
		mingaConnected: false,
		flextime: null,
		classroomConnected: false,
		studentVueClasses: 6,
		missingCount: 0,
		dismissed: [],
		...over
	};
}

test('opensWithinDay covers the next 24 hours and nothing outside them', () => {
	assert.equal(opensWithinDay(hours(0), NOW), true);
	assert.equal(opensWithinDay(hours(24), NOW), true);
	assert.equal(opensWithinDay(hours(24.1), NOW), false);
	assert.equal(opensWithinDay(hours(-1), NOW), false);
	assert.equal(opensWithinDay(null, NOW), false);
});

test('Minga is offered when registration is open, opens within a day, or a period is upcoming', () => {
	assert.equal(mingaPrompt(facts({ flextime: { open: true, opensAt: null, periodUpcoming: false } }))?.id, 'minga');
	assert.equal(mingaPrompt(facts({ flextime: { open: false, opensAt: hours(5), periodUpcoming: false } }))?.id, 'minga');
	assert.equal(mingaPrompt(facts({ flextime: { open: false, opensAt: null, periodUpcoming: true } }))?.id, 'minga');
});

test('Minga is not offered when connected, unknown, dismissed or nothing is near', () => {
	const near = { open: true, opensAt: null, periodUpcoming: false };
	assert.equal(mingaPrompt(facts({ flextime: near, mingaConnected: true })), null);
	assert.equal(mingaPrompt(facts({ flextime: near, mingaConnected: null })), null);
	assert.equal(mingaPrompt(facts({ flextime: near, dismissed: ['minga'] })), null);
	assert.equal(mingaPrompt(facts({ flextime: near, dismissed: new Set(['minga'] as const) })), null);
	assert.equal(mingaPrompt(facts({ flextime: null })), null);
	assert.equal(
		mingaPrompt(facts({ flextime: { open: false, opensAt: hours(48), periodUpcoming: false } })),
		null
	);
});

test('the Minga prompt is one factual line with a verb-and-object action', () => {
	const prompt = mingaPrompt(facts({ flextime: { open: false, opensAt: hours(2), periodUpcoming: false } }));
	assert.equal(prompt?.cta, 'Connect Minga');
	assert.equal(prompt?.href, '/flextime');
	assert.match(prompt?.message ?? '', /^[^!]+\.(?: [^!]+\.)?$/);
});

test('Classroom is offered on a computer when not connected and StudentVUE has classes', () => {
	const prompt = classroomPrompt(facts());
	assert.equal(prompt?.id, 'classroom');
	assert.equal(prompt?.cta, 'Connect Google Classroom');
	assert.equal(prompt?.href, '/settings/classroom');
});

test('Classroom names the missing work when there is some', () => {
	assert.match(classroomPrompt(facts({ missingCount: 1 }))?.message ?? '', /1 missing or upcoming assignment\./);
	assert.match(classroomPrompt(facts({ missingCount: 3 }))?.message ?? '', /3 missing or upcoming assignments\./);
});

test('Classroom is not offered on a phone, when connected or unknown, dismissed, or with no classes', () => {
	assert.equal(classroomPrompt(facts({ isMobile: true })), null);
	assert.equal(classroomPrompt(facts({ classroomConnected: true })), null);
	assert.equal(classroomPrompt(facts({ classroomConnected: null })), null);
	assert.equal(classroomPrompt(facts({ dismissed: ['classroom'] })), null);
	assert.equal(classroomPrompt(facts({ studentVueClasses: 0 })), null);
});

test('only one prompt shows at a time, Minga first; `only` narrows it', () => {
	const both = facts({ flextime: { open: true, opensAt: null, periodUpcoming: false } });
	assert.equal(contextualPrompt(both)?.id, 'minga');
	assert.equal(contextualPrompt(both, 'classroom')?.id, 'classroom');
	assert.equal(contextualPrompt({ ...both, dismissed: ['minga'] })?.id, 'classroom');
	assert.equal(contextualPrompt({ ...both, dismissed: ['minga', 'classroom'] }), null);
});

test('dismissals are kept per prompt and read back', () => {
	const data = new Map<string, string>();
	const storage = {
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, v)
	};
	assert.deepEqual(readContextualDismissals(storage), []);
	saveContextualDismissal('classroom', storage);
	assert.deepEqual(readContextualDismissals(storage), ['classroom']);
	assert.equal(data.get(dismissalKey('classroom')), '1');
	saveContextualDismissal('minga', storage);
	assert.deepEqual(readContextualDismissals(storage), ['minga', 'classroom']);
});

test('without storage nothing is remembered and nothing throws', () => {
	const broken = {
		getItem: () => {
			throw new Error('blocked');
		},
		setItem: () => {
			throw new Error('blocked');
		}
	};
	assert.deepEqual(readContextualDismissals(broken), []);
	assert.doesNotThrow(() => saveContextualDismissal('minga', broken));
});
