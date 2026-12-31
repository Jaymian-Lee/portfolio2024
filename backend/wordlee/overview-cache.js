'use strict';
// A bounded process-local cache for public overview results only. Requests for
// the same overview share one read; old in-flight reads cannot repopulate after
// a successful score write. Do not cache failures or authenticated data.
function createOverviewCache({ttl=60_000, maximum=128, now=Date.now}={}) {
  let generation=0;
  const entries=new Map();
  function clear() { generation++; entries.clear(); }
  function get(key, read) {
    const time=now();
    const existing=entries.get(key);
    if (existing && (existing.pending || time-existing.at<ttl)) {
      // Refresh insertion order for bounded least-recent eviction.
      entries.delete(key); entries.set(key,existing);
      return existing.pending || Promise.resolve(existing.value);
    }
    if(existing) entries.delete(key);
    if(entries.size>=maximum) {
      // Prefer evicting settled results; if all are in flight, don't allow
      // arbitrary distinct dates to grow the cache or evict active reads.
      const oldest=[...entries].find(([,e])=>!e.pending);
      if(!oldest) return Promise.resolve().then(read);
      entries.delete(oldest[0]);
    }
    const version=generation;
    const entry={};
    entry.pending=Promise.resolve().then(read).then(value=>{
      if(version===generation && entries.get(key)===entry) {
        entry.value=value; entry.at=now(); entry.pending=null;
      }
      return value;
    },error=>{
      if(entries.get(key)===entry) entries.delete(key);
      throw error;
    });
    entries.set(key,entry);
    return entry.pending;
  }
  return {get,clear};
}
module.exports={ createOverviewCache };
