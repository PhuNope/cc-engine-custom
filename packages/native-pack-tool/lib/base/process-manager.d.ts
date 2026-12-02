export declare class ProcessManager {
    private _addChild;
    private _removeChild;
    setAddChild(addChild: Function): void;
    setRemoveChild(removeChild: Function): void;
    getAddChild(): Function | null;
    getRemoveChild(): Function | null;
}
export declare const processMg: ProcessManager;
