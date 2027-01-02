import assert from 'node:assert/strict';
import test from 'node:test';
import { beginTopLoading, completeTopNavigation, isTopLoading, serverTopLoading, startTopNavigation, subscribeTopLoading } from './top-loading';

test('overlapping page tasks stay loading until all tasks finish; cleanup is idempotent', () => {
  const states: boolean[] = [], unsubscribe = subscribeTopLoading(() => states.push(isTopLoading()));
  const first = beginTopLoading(), second = beginTopLoading();
  assert.equal(isTopLoading(), true); first(); first();
  assert.equal(isTopLoading(), true); second();
  assert.equal(isTopLoading(), false); assert.deepEqual(states, [true, false]);
  unsubscribe(); assert.equal(serverTopLoading(), false);
});

test('navigation tracks path/query changes but ignores hashes, current pages and external links', () => {
  const current = 'http://localhost:3000/dashboard';
  for (const url of ['/dashboard', '/dashboard#chart', 'https://example.com/dashboard', 'mailto:owner@example.com']) {
    startTopNavigation(url, current); assert.equal(isTopLoading(), false, url);
  }
  startTopNavigation('/customers', current); assert.equal(isTopLoading(), true);
  completeTopNavigation(); assert.equal(isTopLoading(), false);
  startTopNavigation('/dashboard?range=week', current); assert.equal(isTopLoading(), true);
  completeTopNavigation();
});

test('rapid navigation and navigation completion do not cancel independent workspace loading', () => {
  const finishWorkspace = beginTopLoading(), states: boolean[] = [];
  const unsubscribe = subscribeTopLoading(() => states.push(isTopLoading()));
  startTopNavigation('/customers', 'http://localhost:3000/dashboard');
  startTopNavigation('/staff', 'http://localhost:3000/dashboard');
  completeTopNavigation(); assert.equal(isTopLoading(), true);
  finishWorkspace(); assert.equal(isTopLoading(), false);
  assert.deepEqual(states, [false]); unsubscribe();
});

test('a failed navigation cannot leave the loading line stuck indefinitely', context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  startTopNavigation('/customers', 'http://localhost:3000/dashboard');
  assert.equal(isTopLoading(), true);
  context.mock.timers.tick(30_000);
  assert.equal(isTopLoading(), false);
  completeTopNavigation();
});
