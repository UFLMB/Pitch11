import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('rotate-screen typography is refined while the handset remains unchanged', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const hud = html.indexOf('function drawHud(){');
  assert.notEqual(hud, -1, 'HUD renderer exists');
  const start = html.indexOf('if(H>W){', hud);
  assert.notEqual(start, -1, 'portrait HUD branch exists');
  const end = html.indexOf("if(S.mode==='menu')", start);
  const rotateScreen = html.slice(start, end);

  assert.match(rotateScreen, /ROTATE YOUR SCREEN/);
  assert.match(rotateScreen, /Turn your phone sideways to continue/);
  assert.match(rotateScreen, /THE PITCH AWAITS/);
  assert.doesNotMatch(rotateScreen, /pitch11-icon\.svg|p11RotateScreenLogo|drawImage\(/, 'rotate screen does not use the unrelated square app icon');
  assert.match(rotateScreen, /ctx\.fillText\('PITCH 11',cx,logoY\)/, 'the loading and main-menu PITCH 11 wordmark is drawn');
  assert.match(rotateScreen, /italic 950/, 'wordmark uses the loading-screen brand typography');
  assert.match(rotateScreen, /underlineGradient/, 'wordmark retains the main-menu gold brand accent');
  assert.match(rotateScreen, /logoSize=Math\.max\(34,Math\.min\(H\*\.075,52\)\)/, 'wordmark uses restrained responsive sizing');
  assert.doesNotMatch(rotateScreen, /MATCHDAY/, 'matchday label is removed');
  assert.equal((rotateScreen.match(/ctx\.fillText\('PITCH 11',cx,logoY\)/g)||[]).length, 1, 'exactly one shared PITCH 11 wordmark is shown');
  assert.match(rotateScreen, /roundRect\(px,py,phoneW,phoneH,r\)/, 'original landscape phone outline');
  assert.match(rotateScreen, /phoneW=Math\.min\(W\*\.66,H\*\.30,310\)/, 'original phone sizing is preserved');
  assert.match(rotateScreen, /arc\(px\+phoneW\*\.9825,cy,phoneH\*\.035/, 'home button is centered within the right bezel and fully contained');
  assert.match(rotateScreen, /bezierCurveTo/, 'original curved lime rotation arrows remain');
  assert.ok(rotateScreen.indexOf("ctx.fillText('THE PITCH AWAITS'") < rotateScreen.indexOf('const phoneW='),
    'THE PITCH AWAITS is moved to the upper position');
  assert.ok(rotateScreen.indexOf("ctx.fillText('ROTATE YOUR SCREEN'") > rotateScreen.indexOf('const phoneW='),
    'ROTATE YOUR SCREEN is moved to the lower position');
  assert.ok(rotateScreen.indexOf("ctx.fillText('Turn your phone sideways to continue'") > rotateScreen.indexOf('const phoneW='),
    'instruction subtitle stays with the lower rotate prompt');
  assert.doesNotMatch(rotateScreen, /ctx\.fillText\('ROTATE'|ctx\.fillText\('YOUR'|ctx\.fillText\('PHONE'/,
    'no instruction text is drawn inside the handset');
  assert.doesNotMatch(rotateScreen, /titanium bezel|screenFill|pitch graphic inside the handset/);
  assert.match(rotateScreen, /return;/);
});
