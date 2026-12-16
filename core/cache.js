/* ASTRUM · 简易 LRU 缓存（用于搜索结果，纯内存）
 * 目的：避免重复搜索同一 query 时重新全遍历/请求。
 * 导出 AstroSearchCache：
 *   - new AstroSearchCache(maxSize) 创建独立缓存实例；
 *   - AstroSearchCache.get/set/clear 使用共享实例（默认容量 50）。 */
(function (root) {
  'use strict';

  function LRU(maxSize) {
    this.maxSize = (typeof maxSize === 'number' && maxSize > 0) ? Math.floor(maxSize) : 50;
    this.map = new Map();
  }

  LRU.prototype.get = function (key) {
    if (!this.map.has(key)) return null;
    var val = this.map.get(key);
    /* 命中后移到队尾：Map 迭代顺序即最近使用顺序 */
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  };

  LRU.prototype.set = function (key, val) {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, val);
    while (this.map.size > this.maxSize) {
      var oldest = this.map.keys().next().value;
      this.map.delete(oldest);
    }
    return val;
  };

  LRU.prototype.has = function (key) { return this.map.has(key); };
  LRU.prototype.delete = function (key) { return this.map.delete(key); };
  LRU.prototype.clear = function () { this.map.clear(); };
  LRU.prototype.size = function () { return this.map.size; };
  LRU.prototype.keys = function () { return Array.from(this.map.keys()); };

  /* 共享实例：调用方直接使用 AstroSearchCache.get / set 即可 */
  LRU.shared = new LRU(50);
  LRU.get = function (key) { return LRU.shared.get(key); };
  LRU.set = function (key, val) { return LRU.shared.set(key, val); };
  LRU.has = function (key) { return LRU.shared.has(key); };
  LRU.delete = function (key) { return LRU.shared.delete(key); };
  LRU.clear = function () { return LRU.shared.clear(); };
  LRU.size = function () { return LRU.shared.size(); };

  root.AstroSearchCache = LRU;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
