const assert = require("node:assert/strict");
const createModule = require(process.argv[2]);

(async () => {
  const Module = await createModule();
  const { createLeagueSoccerBallPredictionBridge } =
    await import("./league-soccer-ball-prediction-bridge.mjs");
  const bridge = createLeagueSoccerBallPredictionBridge(Module);
  try {
    const rolling = bridge.predict({
      position: [0, 0, 0.11],
      momentum: [8, 1.5, 0]
    });
    assert.equal(rolling.positions.length, 300);
    assert.deepEqual(rolling.positions[0], [0, 0, 0.11]);
    assert.ok(rolling.positions.every(p => p.every(Number.isFinite)));
    assert.ok(rolling.firstSampleMomentum.every(Number.isFinite));
    assert.equal(rolling.events.woodwork, false);
    assert.equal(rolling.events.net, false);

    const sideNet = bridge.predict({
      position: [56, 4.2, 1.5],
      momentum: [2, 1, 0]
    }, { ballIsInGoal: true, predictionHorizonMs: 100 });
    assert.equal(sideNet.positions.length, 10);
    assert.equal(sideNet.events.net, true);

    const outsideGoal = bridge.predict({
      position: [56, 4.2, 1.5],
      momentum: [2, 1, 0]
    }, { ballIsInGoal: false, predictionHorizonMs: 100 });
    assert.equal(outsideGoal.events.net, false);

    const post = bridge.predict({
      position: [55, 3.7, 1.5],
      momentum: [0, 0, 0]
    }, { predictionHorizonMs: 100 });
    assert.equal(post.events.woodwork, true);

    const crossbar = bridge.predict({
      position: [55, 0, 2.5],
      momentum: [0, 0, 0]
    }, { predictionHorizonMs: 100 });
    assert.equal(crossbar.events.woodwork, true);

    for (const x of [-55, 55]) {
      for (const y of [-3.7, 3.7]) {
        const cornerPost = bridge.predict({
          position: [x, y, 1.5],
          momentum: [0, 0, 0]
        }, { predictionHorizonMs: 100 });
        assert.equal(cornerPost.events.woodwork, true);
      }
    }

    const airborne = bridge.predict({
      position: [2, -1, 8],
      momentum: [18, 3, 4]
    }, { predictionHorizonMs: 500 });
    assert.equal(airborne.positions.length, 50);
    assert.ok(airborne.positions.every(p => p.every(Number.isFinite)));

    const windy = bridge.predict({
      position: [0, 0, 6],
      momentum: [12, 0, 2],
      physics: { windX: 2, windY: -1 }
    }, { predictionHorizonMs: 500 });
    assert.ok(windy.positions.every(p => p.every(Number.isFinite)));

    const wet = bridge.predict({
      position: [0, 0, 0.11],
      momentum: [10, 0.5, 0],
      physics: { wetness: 1 }
    }, { predictionHorizonMs: 500 });
    assert.ok(wet.positions.every(p => p.every(Number.isFinite)));

    const rearNet = bridge.predict({
      position: [58, 0, 1.5],
      momentum: [2, 0, 0]
    }, { ballIsInGoal: true, predictionHorizonMs: 100 });
    assert.equal(rearNet.events.net, true);

    const topNet = bridge.predict({
      position: [56, 0, 2.8],
      momentum: [2, 0, 0]
    }, { ballIsInGoal: true, predictionHorizonMs: 100 });
    assert.equal(topNet.events.net, true);

    assert.throws(() => bridge.predict({ position: [0, 0], momentum: [0, 0, 0] }), /position/);
    assert.throws(() => bridge.predict({ position: [0, 0, 0], momentum: [0, 0, 0] },
      { predictionHorizonMs: 15 }), /predictionHorizonMs/);
    console.log("UPSTREAM_BALL_PREDICTION_WASM_SMOKE_PASS");
  } finally {
    bridge.dispose();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
