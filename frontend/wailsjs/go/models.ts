export namespace domain {
	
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

}

