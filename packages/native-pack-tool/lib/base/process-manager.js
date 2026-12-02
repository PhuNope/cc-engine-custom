"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.processMg = exports.ProcessManager = void 0;
class ProcessManager {
    constructor() {
        this._addChild = null;
        this._removeChild = null;
    }
    setAddChild(addChild) {
        if (!this._addChild) {
            this._addChild = addChild;
        }
    }
    setRemoveChild(removeChild) {
        if (!this._removeChild) {
            this._removeChild = removeChild;
        }
    }
    getAddChild() {
        return this._addChild;
    }
    getRemoveChild() {
        return this._removeChild;
    }
}
exports.ProcessManager = ProcessManager;
exports.processMg = new ProcessManager();
//# sourceMappingURL=process-manager.js.map