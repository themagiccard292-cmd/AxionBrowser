const test = require('node:test'); const assert = require('node:assert/strict');
const { resolveInput, displayUrl, siteKey, uniqueName } = require('../src/main/util');
const AX = 'ax://search?q=%s';

test('resolveInput: URLs stay URLs', () => {
  assert.equal(resolveInput('https://example.com/a?b=1', AX), 'https://example.com/a?b=1');
  assert.equal(resolveInput('example.com', AX), 'https://example.com');
  assert.equal(resolveInput('sub.example.co.uk/path', AX), 'https://sub.example.co.uk/path');
  assert.equal(resolveInput('localhost:3000/app', AX), 'http://localhost:3000/app');
  assert.equal(resolveInput('192.168.1.1', AX), 'http://192.168.1.1');
  assert.equal(resolveInput('ax://settings/#ai', AX), 'ax://settings/#ai');
  assert.equal(resolveInput('about:blank', AX), 'about:blank');
  assert.equal(resolveInput('C:\\Users\\me\\a.html', AX), 'file:///C:/Users/me/a.html');
});
test('resolveInput: everything else is a search', () => {
  assert.equal(resolveInput('best pizza near me', AX), 'ax://search?q=best%20pizza%20near%20me');
  assert.equal(resolveInput('what is 2+2', 'https://g.test/?q=%s'), 'https://g.test/?q=what%20is%202%2B2');
  assert.equal(resolveInput('node.js', AX).startsWith('https://node.js'), true);
  assert.equal(resolveInput('hello', AX), 'ax://search?q=hello');
  assert.equal(resolveInput('   ', AX), '');
});
test('resolveInput: dangerous schemes become searches, not navigations', () => {
  assert.equal(resolveInput('javascript:alert(1)', AX), 'ax://search?q=javascript%3Aalert(1)');
  assert.equal(resolveInput('chrome://settings', AX).startsWith('ax://search'), true);
});
test('displayUrl hides the new tab page and unwraps error pages', () => {
  assert.equal(displayUrl('ax://newtab/'), '');
  assert.equal(displayUrl('ax://error/?code=-105&url=' + encodeURIComponent('https://nope.test/')), 'https://nope.test/');
  assert.equal(displayUrl('https://a.test/x'), 'https://a.test/x');
});
test('siteKey groups registrable domains', () => {
  assert.equal(siteKey('www.example.com'), 'example.com'); assert.equal(siteKey('a.b.example.co.uk'), 'example.co.uk');
  assert.equal(siteKey('localhost'), 'localhost'); assert.equal(siteKey('10.0.0.1'), '10.0.0.1');
});
test('uniqueName avoids collisions', () => {
  const taken = new Set(['/d/a.txt', '/d/a (1).txt']);
  assert.equal(uniqueName('/d', 'a.txt', p => taken.has(p.replace(/\\/g, '/'))), 'a (2).txt');
  assert.equal(uniqueName('/d', 'b.txt', () => false), 'b.txt');
});
