import './vendor/proj4.js';
import {prepareOSM} from './core/osm.js';
self.onmessage=({data})=>{try{const result=prepareOSM(data.model,data.config,globalThis.proj4,{...data.options,onProgress:progress=>self.postMessage({progress})});self.postMessage({result});}catch(error){self.postMessage({error:error.message});}};
