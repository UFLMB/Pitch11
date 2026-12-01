import test from "node:test";
import assert from "node:assert/strict";
import {
  decodeLeagueSoccerNativeControllerSnapshots,
  LEAGUE_SOCCER_NATIVE_SNAPSHOT_BYTES
} from "./league-soccer-native-controller-snapshot.mjs";

function fixture(){
 const bytes=new Uint8Array(LEAGUE_SOCCER_NATIVE_SNAPSHOT_BYTES);
 const view=new DataView(bytes.buffer);
 const u=(o,v)=>view.setUint32(o,v,true);
 const i=(o,v)=>view.setInt32(o,v,true);
 const f=(o,v)=>view.setFloat32(o,v,true);
 u(0,1);u(4,1);u(8,17);u(12,17);u(16,170);u(20,120);
 i(24,0);i(28,4);i(32,115);i(36,110);i(40,11);i(44,1);
 i(48,1);i(52,0);i(56,0);i(60,0);
 i(64,-1);i(68,-1);i(72,0);i(76,4);i(80,1);i(84,7);i(88,0);
 i(92,0);i(96,1);i(100,-1);i(104,1);f(108,0.5);
 const p=112;
 i(p,0);i(p+4,4);i(p+8,-1);i(p+12,1);i(p+16,2);f(p+20,3.5);
 for(let v=0;v<24;v++)f(p+24+v*4,v+0.25);
 const ball=112+22*120;
 f(ball,1.25);f(ball+4,2.5);f(ball+8,3.75);
 const last=ball+299*12;
 f(last,299);f(last+4,300);f(last+8,301);
 const possession=112+22*120+300*12;
 f(possession,1.1);f(possession+4,0.9);
 f(possession+8,1.0);f(possession+12,0.8);
 const movement=possession+16;
 i(movement,1);i(movement+4,0);i(movement+8,2);i(movement+12,0);u(movement+16,3);
 f(movement+20,1);f(movement+24,0);f(movement+28,0);
 f(movement+32,0);f(movement+36,1);f(movement+40,0);
 f(movement+44,0);f(movement+48,1);f(movement+52,0);
 f(movement+56,0);f(movement+60,1);f(movement+64,0);
 f(movement+68,0);f(movement+72,1);f(movement+76,0);
 f(movement+80,0);f(movement+84,10);f(movement+88,0);
 f(movement+92,0.8);f(movement+96,0.8);f(movement+100,7.5);
 f(movement+104,0.65);f(movement+108,0.25);
 f(movement+112,8);f(movement+116,7.6);f(movement+120,3);
 f(movement+124,1.1);i(movement+128,350);i(movement+132,420);
 return bytes;
}

test("decodes the packed native controller snapshot without losing source fields",()=>{
 const frames=decodeLeagueSoccerNativeControllerSnapshots({bytes:fixture(),count:1});
 assert.equal(frames.length,1);
 const frame=frames[0];
 assert.equal(frame.tick,17);
 assert.equal(frame.actualTimeMs,170);
 assert.equal(frame.teamId,0);
 assert.equal(frame.playerId,4);
 assert.equal(frame.requestedReactionTimeMs,115);
 assert.equal(frame.reactionTimeMs,110);
 assert.equal(frame.mentalImageHistoryIndex,11);
 assert.equal(frame.mentalImageSnapshotTick,6);
 assert.equal(frame.inPlay,true);
 assert.equal(frame.inSetPiece,false);
 assert.deepEqual(frame.lastTouch,{teamId:1,playerId:7,wasAccidental:false});
 assert.ok(Math.abs(frame.teamPossessionAmount[0]-1.1)<1e-6);
 assert.ok(Math.abs(frame.teamPossessionAmount[1]-0.9)<1e-6);
 assert.ok(Math.abs(frame.teamFadingPossessionAmount[0]-1.0)<1e-6);
 assert.ok(Math.abs(frame.teamFadingPossessionAmount[1]-0.8)<1e-6);
 assert.equal(frame.movementCommand.valid,true);
 assert.equal(frame.movementCommand.desiredFunctionType,0);
 assert.equal(frame.movementCommand.strictMovement,2);
 assert.equal(frame.movementCommand.flags,3);
 assert.deepEqual(frame.movementCommand.commandDirection,[0,1,0]);
 assert.ok(Math.abs(frame.movementCommand.autoBias-0.65)<1e-6);
 assert.equal(frame.movementCommand.playerTimeNeededMs,350);
 assert.equal(frame.movementCommand.opponentTimeNeededMs,420);
 assert.deepEqual(frame.players[0].position,[0.25,1.25,2.25]);
 assert.deepEqual(frame.players[0].dynamicFormationPosition,[21.25,22.25,23.25]);
 assert.equal(frame.ballPredictions.length,300);
 assert.deepEqual(frame.ballPredictions[0],[1.25,2.5,3.75]);
 assert.deepEqual(frame.ballPredictions[299],[299,300,301]);
 assert.equal(frame.positionsAlreadyReactionAdjusted,true);
});

test("rejects malformed, truncated and inconsistent native buffers",()=>{
 const bytes=fixture();
 assert.throws(()=>decodeLeagueSoccerNativeControllerSnapshots({bytes,count:0}),/count/);
 assert.throws(()=>decodeLeagueSoccerNativeControllerSnapshots({bytes:bytes.subarray(0,100),count:1}),/truncated/);
 const invalid=fixture();new DataView(invalid.buffer).setUint32(4,0,true);
 assert.throws(()=>decodeLeagueSoccerNativeControllerSnapshots({bytes:invalid,count:1}),/header/);
 const inconsistent=fixture();new DataView(inconsistent.buffer).setInt32(36,100,true);
 assert.throws(()=>decodeLeagueSoccerNativeControllerSnapshots({bytes:inconsistent,count:1}),/inconsistent/);
 const nonFinite=fixture();new DataView(nonFinite.buffer).setFloat32(112+24,Number.NaN,true);
 assert.throws(()=>decodeLeagueSoccerNativeControllerSnapshots({bytes:nonFinite,count:1}),/non-finite/);
});

test("decodes consecutive per-controller records from a non-zero WASM heap offset",()=>{
 const record=fixture();
 const prefix=8;
 const bytes=new Uint8Array(prefix+2*record.byteLength+4);
 bytes.set(record,prefix);
 bytes.set(record,prefix+record.byteLength);
 const view=new DataView(bytes.buffer);
 const second=prefix+record.byteLength;
 view.setInt32(second+24,1,true);
 view.setInt32(second+28,9,true);
 // The second controller's own player identity must be present in its captured MentalImage.
 view.setInt32(second+112,1,true);
 view.setInt32(second+116,9,true);
 const frames=decodeLeagueSoccerNativeControllerSnapshots({bytes,count:2,byteOffset:prefix});
 assert.equal(frames.length,2);
 assert.deepEqual(frames.map(frame=>[frame.teamId,frame.playerId]),[[0,4],[1,9]]);
 assert.equal(frames[0].movementCommand.commandDirection[1],1);
 assert.equal(frames[1].movementCommand.commandDirection[1],1);
});

test("rejects controller batches that mix ticks or duplicate a controller",()=>{
 const record=fixture();
 const bytes=new Uint8Array(2*record.byteLength);
 bytes.set(record,0);
 bytes.set(record,record.byteLength);
 const second=record.byteLength;
 const mixedTick=bytes.slice();
 new DataView(mixedTick.buffer).setUint32(second+12,18,true);
 new DataView(mixedTick.buffer).setUint32(second+8,18,true);
 assert.throws(()=>decodeLeagueSoccerNativeControllerSnapshots({bytes:mixedTick,count:2}),/mixes simulation ticks/);
 assert.throws(()=>decodeLeagueSoccerNativeControllerSnapshots({bytes,count:2}),/duplicate controller/);
});
