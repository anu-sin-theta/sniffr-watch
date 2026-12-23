import { $, call, results } from './common.js';
try { results($('results'), await call('text', { text: decodeURIComponent(location.hash.slice(1)) })); } catch (e) { $('results').textContent = e.message; }
