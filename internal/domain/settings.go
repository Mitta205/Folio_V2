package domain

type Theme string
type Accent string
type Density string

type StudioSettings struct {
	Theme   Theme   `json:"theme"`
	Accent  Accent  `json:"accent"`
	Density Density `json:"density"`
}

func DefaultSettings() StudioSettings {
	return StudioSettings{Theme: "light", Accent: "blue", Density: "comfortable"}
}
