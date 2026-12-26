'use strict';
// The dummy practises in here all night, off the page's main thread.
importScripts('sim.js', 'brain.js');
try { importScripts('weights.js'); } catch (e) { /* no old belts to spar with */ }
importScripts('ghost.js', 'night.js');
globalThis.DD.nightWorker(self);
