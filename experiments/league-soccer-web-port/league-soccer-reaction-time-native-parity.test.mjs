import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolveLeagueSoccerControllerReactionTime } from "./league-soccer-headless-match-frame.mjs";

const binary=process.env.LEAGUE_SOCCER_REACTION_REFERENCE;
const cases=[
 {physicalReaction:0,matchDifficulty:0,humanGamerCount:0,lastTouchIsSelf:false,lastTouchWasAccidental:false,mentalImageHistoryCount:30},
 {physicalReaction:0.5,matchDifficulty:0.5,humanGamerCount:0,lastTouchIsSelf:false,lastTouchWasAccidental:false,mentalImageHistoryCount:30},
 {physicalReaction:0.333,matchDifficulty:0.667,humanGamerCount:0,lastTouchIsSelf:false,lastTouchWasAccidental:false,mentalImageHistoryCount:30},
 {physicalReaction:1,matchDifficulty:1,humanGamerCount:1,lastTouchIsSelf:false,lastTouchWasAccidental:false,mentalImageHistoryCount:30},
 {physicalReaction:0.375,matchDifficulty:1,humanGamerCount:1,lastTouchIsSelf:false,lastTouchWasAccidental:false,mentalImageHistoryCount:30},
 {physicalReaction:0,matchDifficulty:0,humanGamerCount:0,lastTouchIsSelf:true,lastTouchWasAccidental:false,mentalImageHistoryCount:30},
 {physicalReaction:0,matchDifficulty:0,humanGamerCount:0,lastTouchIsSelf:true,lastTouchWasAccidental:true,mentalImageHistoryCount:8},
 {physicalReaction:0.1,matchDifficulty:0.1,humanGamerCount:0,lastTouchIsSelf:false,lastTouchWasAccidental:false,mentalImageHistoryCount:8}
];

test("controller reaction-time and MentalImage ring-buffer selection match pinned native C++",{skip:!binary},()=>{
 for(const input of cases){
  const args=[input.physicalReaction,input.matchDifficulty,input.humanGamerCount,input.lastTouchIsSelf?1:0,input.lastTouchWasAccidental?1:0,input.mentalImageHistoryCount].map(String);
  const native=spawnSync(binary,args,{encoding:"utf8"});
  assert.equal(native.status,0,native.stderr||"native reaction reference failed");
  const [requested,effectiveIndex,effectiveMs]=native.stdout.trim().split(/\\s+/).map(Number);
  const js=resolveLeagueSoccerControllerReactionTime(input);
  assert.equal(js.requestedReactionMs,requested,JSON.stringify(input)+" requested reaction mismatch");
  assert.equal(js.effectiveHistoryIndex,effectiveIndex,JSON.stringify(input)+" history index mismatch");
  assert.equal(js.effectiveReactionMs,effectiveMs,JSON.stringify(input)+" effective delay mismatch");
 }
});
