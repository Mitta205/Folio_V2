package domain

type Theme string
type Accent string
type Density string

type StudioSettings struct {
	Theme   Theme   `json:"theme"`
	Accent  Accent  `json:"accent"`
	Density Density `json:"density"`
}

type StudioPreferences struct {
	Appearance   StudioSettings `json:"appearance"`
	Language     string         `json:"language"`
	DotGrid      bool           `json:"dotGrid"`
	PaperShadows bool           `json:"paperShadows"`
	Dimensions   bool           `json:"dimensions"`
	StartupZoom  string         `json:"startupZoom"`
	ZoomStep     int            `json:"zoomStep"`
	HistoryLimit int            `json:"historyLimit"`
	AutosaveMS   int            `json:"autosaveMs"`
	ShowHistory  bool           `json:"showHistory"`
	ReviewerName string         `json:"reviewerName"`
}

func DefaultSettings() StudioSettings {
	return StudioSettings{Theme: "light", Accent: "blue", Density: "comfortable"}
}

func DefaultPreferences() StudioPreferences {
	return StudioPreferences{
		Appearance: DefaultSettings(),
		Language:   "en",
		DotGrid:    true, PaperShadows: true, Dimensions: true,
		StartupZoom: "115", ZoomStep: 15, HistoryLimit: 50, AutosaveMS: 2000, ShowHistory: false, ReviewerName: "Reviewer",
	}
}
