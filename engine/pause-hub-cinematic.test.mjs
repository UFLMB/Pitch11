import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const runtime = readFileSync(new URL("../stadium-runtime.js", import.meta.url), "utf8");
const start = source.indexOf("/* PITCH 11 — cinematic live-match pause hub */");
const end = source.indexOf("</script>", start);
assert.ok(start >= 0 && end > start, "cinematic pause hub script must exist");
const pause = source.slice(start, end);

test("pause freezes the simulation update loop and exposes a stable pause state", () => {
  assert.match(pause, /const p11PauseUpdateBase=update;\s*update=function\(\)\{\s*if\(S\.mode==='subs'\)return;\s*p11PauseUpdateBase\(\);\s*\};/);
  assert.match(pause, /window\.P11MatchPaused=S\.mode==='subs'/);
  assert.doesNotMatch(pause, /p11PauseModes|p11PauseCamBase|6800/);
});

test("pause camera remains fixed unless the user explicitly selects another camera", () => {
  assert.doesNotMatch(pause, /p11PauseModes|p11PauseCamBase|performance\.now\(\).*6800/);
  assert.match(pause, /\['◉ CAMERA',\(\)=>\{cycleCam\(\);\}\]/);
});

test("opening and resuming pause correctly toggles the frozen match state", () => {
  assert.match(pause, /openSubs=function\(reason,manualPause=false\)\{\s*p11PauseOpenBase\(reason,manualPause\);\s*window\.P11MatchPaused=S\.mode==='subs';/);
  assert.match(pause, /resumeSubs=function\(\)\{\s*const result=p11PauseResumeBase\(\);\s*window\.P11MatchPaused=S\.mode==='subs';/);
});

test("touch landscape devices use a dedicated compact pause layout", () => {
  assert.match(pause, /matchMedia\('\(pointer: coarse\)'\)\.matches\)\&\&Math\.min\(W,H\)<=560/);
  assert.match(pause, /const mobile=touchMobile\|\|W\/H<1\.55/);
  assert.match(pause, /p11PauseAction\(left\+H\*\.012,y,rowW,rowH,r\[0\],r\[1\]/);
});

test("mobile pause actions retain a minimum 44 CSS-pixel-equivalent canvas hit area and rows fit available height", () => {
  assert.match(pause, /const actionH=mobile\?44:Math\.max\(44,H\*\.062\)/);
  assert.match(pause, /actionY-rowY-gap\*4-H\*\.018/);
  assert.match(pause, /Math\.max\(mobile\?34:H\*\.06/);
  assert.match(pause, /const bottom=H\*\(mobile\?\.985:\.97\)/);
});

test("existing pause destinations and half/full-time return handling remain wired", () => {
  for (const token of ["resumeSubs()", "M.pp='subs'", "M.instr=1", "M.pp='stats'", "M.pp='set'", "cycleCam()", "rematch()", "quitMatch()", "S.ret==='half'||S.ret==='full'"]) {
    assert.ok(pause.includes(token), `missing preserved pause behavior: ${token}`);
  }
});

test("pause rendering does not automatically replace the selected camera", () => {
  assert.doesNotMatch(pause, /p11PauseManualCam|p11PauseModes/);
  assert.match(pause, /cycleCam\(\)/);
});

test("pause navigation uses genuinely translucent surfaces and a narrower live-view rail", () => {
  assert.match(pause, /const panelW=mobile\?W\*\.335:W\*\.27/);
  assert.match(pause, /rgba\(3,8,11,\.78\)/);
  assert.match(pause, /rgba\(163,230,53,\.19\)/);
  assert.match(pause, /rgba\(17,29,34,\.29\)/);
  assert.doesNotMatch(pause, /rgba\(22,34,39,\.84\)/);
});

test("pause bottom actions are compact, icon-led and retain mobile touch targets", () => {
  assert.match(pause, /const actionH=mobile\?44:Math\.max\(44,H\*\.062\)/);
  assert.match(pause, /◉ CAMERA/);
  assert.match(pause, /↻ RESTART/);
  assert.match(pause, /⏻ QUIT/);
});

test("FC-style scorebug and live match facts are displayed above the live 3D view", () => {
  assert.match(pause, /const liveX=left\+panelW\+W\*\.035/);
  assert.match(pause, /const infoX=liveX,infoY=top\+H\*\.012/);
  assert.match(pause, /txt\('MATCH FACTS'/);
  assert.match(pause, /'POSSESSION'[\s\S]*'SHOTS'[\s\S]*'ON TARGET'[\s\S]*'EXPECTED GOALS'/);
  assert.match(pause, /fit\(KIT\[t\]\.name/);
  assert.match(pause, /KIT\[t\]\.shirt/);
  assert.match(pause, /S\.score\[0\].*S\.score\[1\]/);
  assert.match(pause, /fit\(clockStr\(\)/);
});

test("pause options remain vertically stacked in compact boxes with high-contrast labels", () => {
  assert.match(pause, /const rowH=Math\.max\(mobile\?34:H\*\.06,Math\.min\(H\*\(mobile\?\.09:\.082\)/);
  assert.match(pause, /rows\.forEach\(\(r,i\)=>\{\s*const y=rowY\+i\*\(rowH\+gap\)/);
  assert.match(pause, /selected\?'#f4ffe8':'#f7faf5'/);
  assert.match(pause, /ctx\.shadowColor='rgba\(0,0,0,\.72\)'/);
});

test("the live stadium freezes crowd, staff, flags, player animation and match ball while pause UI keeps rendering", () => {
  assert.match(source, /ball,paused:S\.mode==='subs'/);
  assert.match(source, /restart:S\.rs,paused:S\.mode==='subs'/);
  assert.match(source, /window\.P11MatchPaused=S\.mode==='subs';/);
  assert.match(runtime, /if\(!options\.paused\)\{flagMeshes\.forEach/);
  assert.match(runtime, /if\(!options\.paused\)\{playerRenderer\.update/);
  assert.match(runtime, /renderer\.render\(scene,camera\)/);
  assert.match(runtime, /renderer\.render\(scene,topCamera\)/);
  assert.match(runtime, /if\(!window\.P11MatchPaused\)weatherGroup\.rotation\.y/);
  assert.match(runtime, /if\(!window\.P11MatchPaused\)\{updateSecurity\(now\);updateStaff\(now\);updateCrowd\(now\);\}/);
});
