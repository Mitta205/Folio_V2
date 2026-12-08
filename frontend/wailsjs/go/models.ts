export namespace domain {
	
	export class HistoryEntry {
	    label: string;
	    detail: string;
	    timeMs: number;
	
	    static createFrom(source: any = {}) {
	        return new HistoryEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.label = source["label"];
	        this.detail = source["detail"];
	        this.timeMs = source["timeMs"];
	    }
	}
	export class HistoryState {
	    entries: HistoryEntry[];
	    index: number;
	
	    static createFrom(source: any = {}) {
	        return new HistoryState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.entries = this.convertValues(source["entries"], HistoryEntry);
	        this.index = source["index"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class PageDescriptor {
	    index: number;
	    widthPt: number;
	    heightPt: number;
	
	    static createFrom(source: any = {}) {
	        return new PageDescriptor(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.index = source["index"];
	        this.widthPt = source["widthPt"];
	        this.heightPt = source["heightPt"];
	    }
	}
	export class SourceMeta {
	    id: string;
	    fileName: string;
	
	    static createFrom(source: any = {}) {
	        return new SourceMeta(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.fileName = source["fileName"];
	    }
	}
	export class StudioDocument {
	    id: string;
	    title: string;
	    source: SourceMeta;
	    pages: PageDescriptor[];
	
	    static createFrom(source: any = {}) {
	        return new StudioDocument(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.source = this.convertValues(source["source"], SourceMeta);
	        this.pages = this.convertValues(source["pages"], PageDescriptor);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class DocumentView {
	    id: string;
	    preview: StudioDocument;
	    pageIds: string[];
	    history: HistoryState;
	    dirty: boolean;
	
	    static createFrom(source: any = {}) {
	        return new DocumentView(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.preview = this.convertValues(source["preview"], StudioDocument);
	        this.pageIds = source["pageIds"];
	        this.history = this.convertValues(source["history"], HistoryState);
	        this.dirty = source["dirty"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	export class SampleDescriptor {
	    id: string;
	    title: string;
	    category: string;
	    pageCount: number;
	
	    static createFrom(source: any = {}) {
	        return new SampleDescriptor(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.category = source["category"];
	        this.pageCount = source["pageCount"];
	    }
	}
	
	
	export class StudioSettings {
	    theme: string;
	    accent: string;
	    density: string;
	
	    static createFrom(source: any = {}) {
	        return new StudioSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.theme = source["theme"];
	        this.accent = source["accent"];
	        this.density = source["density"];
	    }
	}
	export class StudioPreferences {
	    appearance: StudioSettings;
	    dotGrid: boolean;
	    paperShadows: boolean;
	    dimensions: boolean;
	    startupZoom: string;
	    zoomStep: number;
	    historyLimit: number;
	    autosaveMs: number;
	    showHistory: boolean;
	
	    static createFrom(source: any = {}) {
	        return new StudioPreferences(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.appearance = this.convertValues(source["appearance"], StudioSettings);
	        this.dotGrid = source["dotGrid"];
	        this.paperShadows = source["paperShadows"];
	        this.dimensions = source["dimensions"];
	        this.startupZoom = source["startupZoom"];
	        this.zoomStep = source["zoomStep"];
	        this.historyLimit = source["historyLimit"];
	        this.autosaveMs = source["autosaveMs"];
	        this.showHistory = source["showHistory"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace storage {
	
	export class DraftInfo {
	    id: string;
	    title: string;
	    pageCount: number;
	    editCount: number;
	    updatedMs: number;
	
	    static createFrom(source: any = {}) {
	        return new DraftInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.pageCount = source["pageCount"];
	        this.editCount = source["editCount"];
	        this.updatedMs = source["updatedMs"];
	    }
	}

}

