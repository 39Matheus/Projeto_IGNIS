import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SimulationClock} from '../../web/core/clock.js';
test('relógio único respeita pausa, busca, velocidade e horizonte',()=>{
 const clock=new SimulationClock(20);clock.rate=2;clock.play();clock.tick(1000);clock.tick(2000);assert.equal(clock.time,2);
 clock.pause();clock.tick(20000);assert.equal(clock.time,2);
 clock.seek(10);clock.play();clock.tick(22000);clock.tick(23000);assert.equal(clock.time,12);
 clock.seek(19);clock.tick(24000);clock.tick(26000);assert.equal(clock.time,20);assert.equal(clock.playing,false);
 clock.seek(-3);assert.equal(clock.time,0);
});
