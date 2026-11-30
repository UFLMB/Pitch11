import test from "node:test";
import assert from "node:assert/strict";
import { MIXAMO_ANIMATION_FILES, resolveMixamoClipCandidates, isMixamoClipFile } from "./mixamo-animation-catalog.mjs";
test("catalog contains 55 active FBX clips exactly once",()=>{assert.equal(MIXAMO_ANIMATION_FILES.length,55);assert.equal(new Set(MIXAMO_ANIMATION_FILES).size,55);assert.ok(MIXAMO_ANIMATION_FILES.every(file=>file.endsWith(".fbx")));});
test("core locomotion resolves to the direct Mixamo source clips",()=>{assert.deepEqual(resolveMixamoClipCandidates("idle"),["offensive idle.fbx"]);assert.deepEqual(resolveMixamoClipCandidates("run"),["jog forward.fbx"]);assert.deepEqual(resolveMixamoClipCandidates("backward"),["jog backward.fbx"]);assert.deepEqual(resolveMixamoClipCandidates("strafeLeft"),["jog strafe left.fbx"]);assert.deepEqual(resolveMixamoClipCandidates("strafeRight"),["jog strafe right.fbx"]);});
test("all gameplay and goalkeeper states resolve to active package files",()=>{for(const state of ["receive","dribble","pass","shot","penaltyShot","slide","header","throwIn","tackle","fall","fallenIdle","getUp","keeperSet","keeperPenaltyReady","keeperMove","keeperDirect","keeperCatch","keeperDiveLeft","keeperDiveRight","keeperDiveMiddleLeft","keeperDiveMiddleRight","keeperDiveLowLeft","keeperDiveLowRight","keeperParry","keeperScoop","keeperMiss","keeperPass","keeperDropKick","keeperThrow","keeperPlace","celebrate"]){const files=resolveMixamoClipCandidates(state,3);assert.ok(files.length,state);assert.ok(files.every(isMixamoClipFile),state);}});
test("numbered variants are deterministic per player",()=>{const a=resolveMixamoClipCandidates("dribble",0),b=resolveMixamoClipCandidates("dribble",1);assert.notDeepEqual(a,b);assert.deepEqual(a,resolveMixamoClipCandidates("dribble",0));});
test("viewer-facing left/right dive pairs never swap by player ID",()=>{for(const s of ["keeperDiveLeft","keeperDiveRight","keeperDiveMiddleLeft","keeperDiveMiddleRight","keeperDiveLowLeft","keeperDiveLowRight"])assert.deepEqual(resolveMixamoClipCandidates(s,0),resolveMixamoClipCandidates(s,1));assert.match(resolveMixamoClipCandidates("keeperDiveLeft")[0],/left-/);assert.match(resolveMixamoClipCandidates("keeperDiveRight")[0],/right-/);assert.match(resolveMixamoClipCandidates("keeperDiveMiddleLeft")[0],/left-/);assert.match(resolveMixamoClipCandidates("keeperDiveMiddleRight")[0],/right-/);assert.match(resolveMixamoClipCandidates("keeperDiveLowLeft")[0],/left-/);assert.match(resolveMixamoClipCandidates("keeperDiveLowRight")[0],/right-/);});
test("new keeper clips are catalogued and retired generic clips are absent",()=>{for(const f of Object.keys({"gk_catch-middle-head_height.fbx":"19e3dac28e77e7f63cc1f3e888b60f2d0d5d023a","gk_catch-middle-jump-above_head_height.fbx":"077e909c06371cb67b6e1444d24b50ca8dc678fd","gk_catch-middle-rolling_ball_pickup.fbx":"78a0006e26c40dfd73d85b5894907d1040fa391a","gk_catch-middle-stomach_height.fbx":"01c0d6b6f2411cd86807f5c5c2892d7e2dfd8cdd","gk_catch-middle_2_steps_forward_jump-above_head_height.fbx":"13daa8b1dcad4dfe7024f45d4188c5d7241b203a","gk_dive-high_shot-left-ball_in_hand.fbx":"edb2b49642c7802ee4948c937553c421f31b3c19","gk_dive-high_shot-right-ball_in_hand.fbx":"9bf5fab34e78865f807d73fca85dbcda88a789fa","gk_dive-low_shot-left-ball_not_in_hand.fbx":"c911f7cf0f591d9334bbfd7a03d1df7b96dcf0f3","gk_dive-low_shot-right-ball_not_in_hand.fbx":"ccf3d05727b5237c110fec013c71b36828f75cc8","gk_dive-middle_shot-left-ball_in_hand.fbx":"407acfdf05c1d828c7f01cdd2bda3a518d48d822","gk_dive-middle_shot-right-ball_in_hand.fbx":"b0c65344bd4d17cd2b395e98d6a3aabae558157c"}))assert.ok(isMixamoClipFile(f),f);for(const f of ["goalkeeper body block.fbx","goalkeeper body block (2).fbx","goalkeeper body block (3).fbx","goalkeeper catch.fbx","goalkeeper catch (2).fbx","goalkeeper catch (3).fbx","goalkeeper catch (4).fbx","goalkeeper diving save.fbx","goalkeeper diving save (2).fbx","goalkeeper miss.fbx","goalkeeper scoop.fbx"])assert.equal(isMixamoClipFile(f),false,f);});
test("catch and scoop use matching source clips while parry and miss never masquerade as catches",()=>{assert.ok(resolveMixamoClipCandidates("keeperCatch").every(f=>f.startsWith("gk_catch-middle")&&!f.includes("rolling_ball")));assert.deepEqual(resolveMixamoClipCandidates("keeperScoop"),["gk_catch-middle-rolling_ball_pickup.fbx"]);assert.deepEqual(resolveMixamoClipCandidates("keeperParry"),["goalkeeper idle.fbx"]);assert.deepEqual(resolveMixamoClipCandidates("keeperMiss"),["goalkeeper idle.fbx"]);assert.equal(isMixamoClipFile("gk_catch-middle-fingertip_save.fbx"),false);});
test("all low-shot sources are labeled as no-possession and keep variants distinct",()=>{const low=MIXAMO_ANIMATION_FILES.filter(f=>f.includes("gk_dive-low_shot"));assert.equal(low.length,2);assert.ok(low.every(f=>f.includes("ball_not_in_hand")));});



test("slide and penalty states resolve to their dedicated source FBX files",()=>{
 assert.deepEqual(resolveMixamoClipCandidates("slide"),["soccer tackle.fbx","soccer tackle (2).fbx","soccer tackle (3).fbx"]);
 assert.deepEqual(resolveMixamoClipCandidates("penaltyShot"),["soccer penalty kick.fbx"]);
});

test("numbered diagonal files are assigned by screen direction, not player ID",()=>{
 assert.deepEqual(resolveMixamoClipCandidates("forwardDiagonalLeft",0),["jog forward diagonal.fbx"]);
 assert.deepEqual(resolveMixamoClipCandidates("forwardDiagonalLeft",1),["jog forward diagonal.fbx"]);
 assert.deepEqual(resolveMixamoClipCandidates("forwardDiagonalRight",0),["jog forward diagonal (2).fbx"]);
 assert.deepEqual(resolveMixamoClipCandidates("backwardDiagonalLeft",9),["jog backward diagonal.fbx"]);
 assert.deepEqual(resolveMixamoClipCandidates("backwardDiagonalRight",0),["jog backward diagonal (2).fbx"]);
});

test("goal celebration resolves to the dedicated Rallying FBX",()=>{
 assert.ok(isMixamoClipFile("Rallying.fbx"));
 assert.deepEqual(resolveMixamoClipCandidates("celebrate"),["Rallying.fbx"]);
});
