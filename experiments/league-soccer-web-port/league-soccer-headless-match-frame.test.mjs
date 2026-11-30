import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveLeagueSoccerControllerReactionTime,
  createLeagueSoccerHeadlessMatchFrame,
  createLeagueSoccerControllerFrame
} from "./league-soccer-headless-match-frame.mjs";

const formation=(role)=>({role,databasePosition:[0.2,0.3,0],position:[0.4,0.5,0]});
const predictions=(x)=>Array.from({length:300},(_,i)=>[x+i*0.01,0,0]);
function input(){
 const players=[
  {teamId:0,playerId:4,side:-1,position:[0,0,0],directionVec:[1,0,0],bodyDirectionVec:[1,0,0],velocity:3,movement:[1,0,0],formationEntry:formation(1),dynamicFormationEntry:formation(2)},
  {teamId:1,playerId:7,side:1,position:[10,0,0],directionVec:[-1,0,0],bodyDirectionVec:[-1,0,0],velocity:2,movement:[-1,0,0],formationEntry:formation(3),dynamicFormationEntry:formation(4)}
 ];
 return {
  captureStage:"after-ball-before-teams",tick:100,actualTimeMs:1000,paused:false,
  inPlay:true,inSetPiece:false,matchDifficulty:0.5,
  teams:[
   {teamId:0,side:-1,humanGamerCount:0,designatedTeamPossessionPlayerId:4},
   {teamId:1,side:1,humanGamerCount:1,designatedTeamPossessionPlayerId:7}
  ],
  ballRetainerPlayerId:null,designatedPossessionPlayerId:4,bestPossessionTeamId:0,
  lastTouchPlayerId:7,lastTouchTeamId:1,lastTouchWasAccidental:false,
  mentalImage:{snapshotTick:100,players,ballPredictions:predictions(0)},
  livePlayers:players.map(p=>({teamId:p.teamId,playerId:p.playerId,position:p.position,movement:p.movement})),
  liveBallPredictions:predictions(0)
 };
}

test("reaction time mirrors IController and PlayerController difficulty adjustment",()=>{
 const ai=resolveLeagueSoccerControllerReactionTime({physicalReaction:0.5,matchDifficulty:0.5,humanGamerCount:0,lastTouchIsSelf:false,lastTouchWasAccidental:false,mentalImageHistoryCount:30});
 assert.equal(ai.baseReactionMs,60);
 assert.equal(ai.difficultyAdjustmentMs,50);
 assert.equal(ai.requestedReactionMs,110);
 assert.equal(ai.effectiveReactionMs,110);
 const human=resolveLeagueSoccerControllerReactionTime({physicalReaction:0.5,matchDifficulty:0.5,humanGamerCount:1,lastTouchIsSelf:false,lastTouchWasAccidental:false,mentalImageHistoryCount:30});
 assert.equal(human.requestedReactionMs,60);
 const trunc=resolveLeagueSoccerControllerReactionTime({physicalReaction:0.5,matchDifficulty:0.333,humanGamerCount:0,lastTouchIsSelf:false,lastTouchWasAccidental:false,mentalImageHistoryCount:30});
 assert.equal(trunc.difficultyAdjustmentMs,66);
 assert.equal(trunc.requestedReactionMs,126);
});

test("non-accidental last toucher gets zero reaction delay",()=>{
 const result=resolveLeagueSoccerControllerReactionTime({physicalReaction:0,matchDifficulty:0,humanGamerCount:0,lastTouchIsSelf:true,lastTouchWasAccidental:false,mentalImageHistoryCount:30});
 assert.equal(result.requestedReactionMs,0);
 assert.equal(result.effectiveReactionMs,0);
 const accidental=resolveLeagueSoccerControllerReactionTime({physicalReaction:0,matchDifficulty:0,humanGamerCount:0,lastTouchIsSelf:true,lastTouchWasAccidental:true,mentalImageHistoryCount:30});
 assert.equal(accidental.requestedReactionMs,180);
});

test("history lookup uses C++ round-to-nearest 10 ms image index",()=>{\n const result=resolveLeagueSoccerControllerReactionTime({physicalReaction:0.375,matchDifficulty:1,humanGamerCount:1,lastTouchIsSelf:false,lastTouchWasAccidental:false,mentalImageHistoryCount:30});\n assert.equal(result.requestedReactionMs,65);\n assert.equal(result.effectiveHistoryIndex,7);\n assert.equal(result.effectiveReactionMs,70);\n});\n\ntest("history lookup clamps to the retained MentalImage ring buffer",()=>{
 const result=resolveLeagueSoccerControllerReactionTime({physicalReaction:0,matchDifficulty:0,humanGamerCount:0,lastTouchIsSelf:false,lastTouchWasAccidental:false,mentalImageHistoryCount:8});
 assert.equal(result.requestedReactionMs,180);
 assert.equal(result.effectiveHistoryIndex,7);
 assert.equal(result.effectiveReactionMs,70);
});

test("captures only the post-ball, pre-team 10 ms match lifecycle seam",()=>{
 const frame=createLeagueSoccerHeadlessMatchFrame(input());
 assert.equal(frame.tick,100);
 assert.equal(frame.actualTimeMs,1000);
 assert.equal(frame.captureStage,"after-ball-before-teams");
 assert.equal(frame.teams.length,2);
 assert.throws(()=>createLeagueSoccerHeadlessMatchFrame({...input(),captureStage:"after-teams"}),/captureStage/);
 assert.throws(()=>createLeagueSoccerHeadlessMatchFrame({...input(),paused:true}),/paused/);
 assert.throws(()=>createLeagueSoccerHeadlessMatchFrame({...input(),teams:[input().teams[1],input().teams[0]]}),/ordered/);
});

test("builds controller frame and same-tick delayed MentalImage from captured match state",()=>{
 const frame=createLeagueSoccerHeadlessMatchFrame(input());
 const result=createLeagueSoccerControllerFrame({matchFrame:frame,teamId:0,playerId:4,physicalReaction:0.5,mentalImageHistoryCount:30});
 assert.equal(result.tick,100);
 assert.equal(result.reaction.requestedReactionMs,110);
 assert.equal(result.reaction.effectiveReactionMs,110);
 assert.equal(result.mentalImage.reactionTimeMs,110);
 assert.equal(result.mentalImage.mentalImageSnapshotTick,89);
 assert.equal(result.mentalImage.selectedPlayer.playerId,4);
 assert.equal(result.mentalImage.players.length,2);
 assert.equal(result.inPlay,true);
 assert.equal(result.inSetPiece,false);
});

test("rejects malformed controller identities and invalid reaction inputs",()=>{
 const frame=createLeagueSoccerHeadlessMatchFrame(input());
 assert.throws(()=>createLeagueSoccerControllerFrame({matchFrame:frame,teamId:2,playerId:4,physicalReaction:0.5,mentalImageHistoryCount:30}),/teamId/);
 assert.throws(()=>createLeagueSoccerControllerFrame({matchFrame:frame,teamId:0,playerId:4,physicalReaction:2,mentalImageHistoryCount:30}),/physicalReaction/);
 assert.throws(()=>createLeagueSoccerControllerFrame({matchFrame:frame,teamId:0,playerId:99,physicalReaction:0.5,mentalImageHistoryCount:30}),/selectedPlayer/);
});
