export namespace domain {
	
	export class AIModel {
	    id: string;
	    name: string;
	    contextLength: number;
	    inputPrice: number;
	    outputPrice: number;
	
	    static createFrom(source: any = {}) {
	        return new AIModel(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.contextLength = source["contextLength"];
	        this.inputPrice = source["inputPrice"];
	        this.outputPrice = source["outputPrice"];
	    }
	}
	export class AssistantBlock {
	    blockId: string;
	    page: number;
	    text: string;
	
	    static createFrom(source: any = {}) {
	        return new AssistantBlock(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.blockId = source["blockId"];
	        this.page = source["page"];
	        this.text = source["text"];
	    }
	}
	export class TextStyle {
	    font: string;
	    fontSize: number;
	    bold: boolean;
	    italic: boolean;
	    underline: boolean;
	    strike: boolean;
	    alignment: string;
	    lineHeight: number;
	    letterSpacing: number;
	    opticalStroke: number;
	    ink: string;
	
	    static createFrom(source: any = {}) {
	        return new TextStyle(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.font = source["font"];
	        this.fontSize = source["fontSize"];
	        this.bold = source["bold"];
	        this.italic = source["italic"];
	        this.underline = source["underline"];
	        this.strike = source["strike"];
	        this.alignment = source["alignment"];
	        this.lineHeight = source["lineHeight"];
	        this.letterSpacing = source["letterSpacing"];
	        this.opticalStroke = source["opticalStroke"];
	        this.ink = source["ink"];
	    }
	}
	export class RectPt {
	    x: number;
	    y: number;
	    w: number;
	    h: number;
	
	    static createFrom(source: any = {}) {
	        return new RectPt(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.x = source["x"];
	        this.y = source["y"];
	        this.w = source["w"];
	        this.h = source["h"];
	    }
	}
	export class TextBlock {
	    id: string;
	    pageId: string;
	    text: string;
	    rect: RectPt;
	    angle: number;
	    style: TextStyle;
	    isOriginal: boolean;
	    isModified: boolean;
	    originalLineRects: RectPt[];
	    background: string;
	    backgroundMode: string;
	    backgroundCustom: string;
	
	    static createFrom(source: any = {}) {
	        return new TextBlock(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.pageId = source["pageId"];
	        this.text = source["text"];
	        this.rect = this.convertValues(source["rect"], RectPt);
	        this.angle = source["angle"];
	        this.style = this.convertValues(source["style"], TextStyle);
	        this.isOriginal = source["isOriginal"];
	        this.isModified = source["isModified"];
	        this.originalLineRects = this.convertValues(source["originalLineRects"], RectPt);
	        this.background = source["background"];
	        this.backgroundMode = source["backgroundMode"];
	        this.backgroundCustom = source["backgroundCustom"];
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
	export class AssistantEdit {
	    before: string;
	    block: TextBlock;
	
	    static createFrom(source: any = {}) {
	        return new AssistantEdit(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.before = source["before"];
	        this.block = this.convertValues(source["block"], TextBlock);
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
	export class AssistantRequest {
	    model: string;
	    mode: string;
	    prompt: string;
	
	    static createFrom(source: any = {}) {
	        return new AssistantRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.model = source["model"];
	        this.mode = source["mode"];
	        this.prompt = source["prompt"];
	    }
	}
	export class EditProposal {
	    blockId: string;
	    before: string;
	    after: string;
	    reason: string;
	
	    static createFrom(source: any = {}) {
	        return new EditProposal(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.blockId = source["blockId"];
	        this.before = source["before"];
	        this.after = source["after"];
	        this.reason = source["reason"];
	    }
	}
	export class AssistantResult {
	    summary: string;
	    edits: EditProposal[];
	
	    static createFrom(source: any = {}) {
	        return new AssistantResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.summary = source["summary"];
	        this.edits = this.convertValues(source["edits"], EditProposal);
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
	export class PointPt {
	    x: number;
	    y: number;
	
	    static createFrom(source: any = {}) {
	        return new PointPt(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.x = source["x"];
	        this.y = source["y"];
	    }
	}
	export class Overlay {
	    id: string;
	    pageId: string;
	    kind: string;
	    rect: RectPt;
	    angle: number;
	    points: PointPt[];
	    color: string;
	    fill: string;
	    width: number;
	    opacity: number;
	    text: string;
	    author: string;
	    resolved: boolean;
	    asset: string;
	
	    static createFrom(source: any = {}) {
	        return new Overlay(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.pageId = source["pageId"];
	        this.kind = source["kind"];
	        this.rect = this.convertValues(source["rect"], RectPt);
	        this.angle = source["angle"];
	        this.points = this.convertValues(source["points"], PointPt);
	        this.color = source["color"];
	        this.fill = source["fill"];
	        this.width = source["width"];
	        this.opacity = source["opacity"];
	        this.text = source["text"];
	        this.author = source["author"];
	        this.resolved = source["resolved"];
	        this.asset = source["asset"];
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
	    textEdits: TextBlock[];
	    overlays: Overlay[];
	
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
	        this.textEdits = this.convertValues(source["textEdits"], TextBlock);
	        this.overlays = this.convertValues(source["overlays"], Overlay);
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
	
	export class FontAuditEntry {
	    family: string;
	    names: string[];
	    embedded: boolean;
	    blocks: number;
	    category: string;
	    status: string;
	    similar: string[];
	
	    static createFrom(source: any = {}) {
	        return new FontAuditEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.family = source["family"];
	        this.names = source["names"];
	        this.embedded = source["embedded"];
	        this.blocks = source["blocks"];
	        this.category = source["category"];
	        this.status = source["status"];
	        this.similar = source["similar"];
	    }
	}
	export class StudioFont {
	    id: string;
	    family: string;
	    name: string;
	    style: string;
	    format: string;
	    hybrid: boolean;
	    aliases: string[];
	
	    static createFrom(source: any = {}) {
	        return new StudioFont(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.family = source["family"];
	        this.name = source["name"];
	        this.style = source["style"];
	        this.format = source["format"];
	        this.hybrid = source["hybrid"];
	        this.aliases = source["aliases"];
	    }
	}
	export class FontPreview {
	    font: StudioFont;
	    data: string;
	
	    static createFrom(source: any = {}) {
	        return new FontPreview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.font = this.convertValues(source["font"], StudioFont);
	        this.data = source["data"];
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
	export class GlyphPoint {
	    x: number;
	    y: number;
	
	    static createFrom(source: any = {}) {
	        return new GlyphPoint(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.x = source["x"];
	        this.y = source["y"];
	    }
	}
	export class GlyphSynthesisRequest {
	    model: string;
	    family: string;
	    style: string;
	    characters: string[];
	
	    static createFrom(source: any = {}) {
	        return new GlyphSynthesisRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.model = source["model"];
	        this.family = source["family"];
	        this.style = source["style"];
	        this.characters = source["characters"];
	    }
	}
	
	
	export class RetrievedGlyph {
	    character: string;
	    advance: number;
	    contours: GlyphPoint[][];
	    source: string;
	
	    static createFrom(source: any = {}) {
	        return new RetrievedGlyph(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.character = source["character"];
	        this.advance = source["advance"];
	        this.contours = this.convertValues(source["contours"], GlyphPoint);
	        this.source = source["source"];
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
	export class StyleVariant {
	    style: string;
	    stem: number;
	    glyphs: RetrievedGlyph[];
	
	    static createFrom(source: any = {}) {
	        return new StyleVariant(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.style = source["style"];
	        this.stem = source["stem"];
	        this.glyphs = this.convertValues(source["glyphs"], RetrievedGlyph);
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
	export class HybridFontFamily {
	    family: string;
	    styles: StyleVariant[];
	
	    static createFrom(source: any = {}) {
	        return new HybridFontFamily(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.family = source["family"];
	        this.styles = this.convertValues(source["styles"], StyleVariant);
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
	export class OpenRouterStatus {
	    source: string;
	    callbackUrl: string;
	    error: string;
	    defaultModel: string;
	
	    static createFrom(source: any = {}) {
	        return new OpenRouterStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.source = source["source"];
	        this.callbackUrl = source["callbackUrl"];
	        this.error = source["error"];
	        this.defaultModel = source["defaultModel"];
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
	export class Signature {
	    id: string;
	    image: string;
	    aspectRatio: number;
	
	    static createFrom(source: any = {}) {
	        return new Signature(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.image = source["image"];
	        this.aspectRatio = source["aspectRatio"];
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
	    language: string;
	    dotGrid: boolean;
	    paperShadows: boolean;
	    dimensions: boolean;
	    startupZoom: string;
	    zoomStep: number;
	    historyLimit: number;
	    autosaveMs: number;
	    showHistory: boolean;
	    reviewerName: string;
	
	    static createFrom(source: any = {}) {
	        return new StudioPreferences(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.appearance = this.convertValues(source["appearance"], StudioSettings);
	        this.language = source["language"];
	        this.dotGrid = source["dotGrid"];
	        this.paperShadows = source["paperShadows"];
	        this.dimensions = source["dimensions"];
	        this.startupZoom = source["startupZoom"];
	        this.zoomStep = source["zoomStep"];
	        this.historyLimit = source["historyLimit"];
	        this.autosaveMs = source["autosaveMs"];
	        this.showHistory = source["showHistory"];
	        this.reviewerName = source["reviewerName"];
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

export namespace updater {
	
	export class Status {
	    version: string;
	    availableVersion: string;
	    phase: string;
	    percent: number;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.availableVersion = source["availableVersion"];
	        this.phase = source["phase"];
	        this.percent = source["percent"];
	        this.error = source["error"];
	    }
	}

}

