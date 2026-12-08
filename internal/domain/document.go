package domain

type SourceMeta struct {
	ID       string `json:"id"`
	FileName string `json:"fileName"`
}

type PageDescriptor struct {
	Index    int     `json:"index"`
	WidthPt  float64 `json:"widthPt"`
	HeightPt float64 `json:"heightPt"`
}

type StudioDocument struct {
	ID     string           `json:"id"`
	Title  string           `json:"title"`
	Source SourceMeta       `json:"source"`
	Pages  []PageDescriptor `json:"pages"`
}

type SampleDescriptor struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Category  string `json:"category"`
	PageCount int    `json:"pageCount"`
}
