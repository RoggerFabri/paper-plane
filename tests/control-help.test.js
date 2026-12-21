import { test } from 'node:test';
import assert from 'node:assert/strict';
import { controlCopy } from '../src/control-help.js';

const says = (s, word) => assert.ok(s.toLowerCase().includes(word), `expected "${s}" to mention "${word}"`);
const omits = (s, word) => assert.ok(!s.toLowerCase().includes(word), `expected "${s}" not to mention "${word}"`);
const both = ({ help, start }) => {
  assert.ok(typeof help === 'string' && help.length > 0);
  assert.ok(typeof start === 'string' && start.length > 0);
};

test('the Magic Remote wins over every other signal and explains tilt, wheel, OK and Back', () => {
  const c = controlCopy({ remote: true, touch: true, tilt: true, tiltAvailable: true });
  both(c);
  says(c.help, 'remote');
  says(c.help, 'wheel');
  says(c.help, 'ok');
  says(c.help, 'back');
  omits(c.help, 'drag');
  omits(c.help, 'enable tilt');
  says(c.start, 'remote');
});

test('desktop copy says mouse or arrow keys, scroll and Esc, with no fake remote calibration', () => {
  for (const c of [controlCopy({}), controlCopy({ remote: false, touch: false })]) {
    both(c);
    says(c.help, 'mouse');
    says(c.help, 'arrow');
    says(c.help, 'scroll');
    says(c.help, 'esc');
    omits(c.help, 'tilt');
    omits(c.help, 'remote');
    omits(c.help, 're-centre');
    says(c.start, 'mouse');
  }
});

test('active tilt on a phone says tilt, not drag', () => {
  const c = controlCopy({ touch: true, tilt: true });
  both(c);
  says(c.help, 'tilt');
  omits(c.help, 'drag');
  says(c.start, 'tilt');
});

test('a denied or unused tilt falls back to drag with the optional Enable tilt hint', () => {
  const c = controlCopy({ touch: true, tilt: false, tiltAvailable: true });
  both(c);
  says(c.help, 'drag');
  says(c.help, 'enable tilt');
  says(c.start, 'drag');
});

test('touch without tilt support is drag only, never promising a tilt option', () => {
  const c = controlCopy({ touch: true });
  both(c);
  says(c.help, 'drag');
  omits(c.help, 'enable tilt');
  says(c.start, 'drag');
});

test('touch copy never promises pause or re-centre without the remote', () => {
  for (const c of [
    controlCopy({ touch: true, tilt: true }),
    controlCopy({ touch: true, tilt: false, tiltAvailable: true }),
    controlCopy({ touch: true })
  ]) {
    omits(c.help, 'pause');
    omits(c.help, 're-centre');
    omits(c.help, 'recenter');
    omits(c.help, 'esc');
    omits(c.help, 'wheel');
  }
});