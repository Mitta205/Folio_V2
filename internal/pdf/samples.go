package pdf

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"strconv"

	"Folio_V2/internal/domain"

	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/primitives"
)

type samplePage struct {
	title, subtitle string
	sections        [][2]string
}

type sample struct {
	id, title, category, label, dark, accent, tint string
	pages                                          []samplePage
}

func sampleLibrary() []sample {
	return []sample{
		{
			"q3-cloud", "Q3 Enterprise Cloud Proposal", "Proposal", "NORTHLINE  /  CLOUD SERVICES",
			"#172846", "#315BCC", "#ECF2FF",
			[]samplePage{
				{"Q3 Enterprise\nCloud Proposal", "A phased plan for a resilient cloud platform.", [][2]string{
					{"Executive summary", "Northline proposes a managed cloud foundation that brings\ninfrastructure, security, and delivery into a single operating model."},
					{"Engagement scope", "Establish a secure landing zone, migrate the pilot workloads,\nand equip the platform team to operate the service."},
					{"Success criteria", "Teams can release independently, recover from a regional outage,\nand see the cost of each workload."},
				}},
				{"Platform & delivery", "A repeatable approach to moving production workloads.", [][2]string{
					{"01  Foundation", "Create isolated environments, configure network access, and\nstandardize service identity and activity logs."},
					{"02  Pilot migration", "Move two representative services and benchmark latency,\nreliability, and operating cost against the current platform."},
					{"03  Operational handoff", "Publish runbooks, document ownership, and lead a recovery\nexercise with the platform team."},
				}},
				{"Commercial outline", "Milestones and working assumptions for the Q3 engagement.", [][2]string{
					{"Discovery  /  Weeks 1–2", "Confirm dependencies, agree success criteria, and approve the\npilot migration plan."},
					{"Delivery  /  Weeks 3–8", "Build the landing zone, migrate the pilot, and run weekly\nhealth reviews with the delivery team."},
					{"Acceptance  /  Weeks 9–12", "Validate the recovery plan and transfer operational ownership\nfollowing the acceptance review."},
				}},
			},
		},
		{
			"master-services", "Master Services Agreement", "Legal", "HARBOR  /  PROFESSIONAL SERVICES",
			"#26372F", "#247358", "#EDF6F0",
			[]samplePage{
				{"Master Services\nAgreement", "Sample agreement for professional services.", [][2]string{
					{"1. Services", "The parties will agree the scope of each engagement in writing\nthrough a separate statement of work."},
					{"2. Fees and invoicing", "The provider will invoice monthly for services delivered\naccording to the milestones in the applicable statement of work."},
					{"3. Confidentiality", "Each party will protect confidential information disclosed by\nthe other party using reasonable care."},
				}},
				{"Operating terms", "Delivery, changes, and acceptance.", [][2]string{
					{"4. Changes", "The parties will document changes to scope, timing, or fees\nand approve them before the work begins."},
					{"5. Acceptance", "The client will review deliverables against the criteria\nrecorded in the applicable statement of work."},
				}},
			},
		},
		{
			"atlas-design", "Atlas Studio Design Specification", "Design", "ATLAS STUDIO  /  DESIGN SYSTEMS",
			"#342449", "#7448AC", "#F4EDFB",
			[]samplePage{
				{"Atlas Studio\nDesign Specification", "Foundations for a consistent product interface.", [][2]string{
					{"Typography", "Use compact headings and readable body text. Reserve\nmonospaced figures for inspection and measurement."},
					{"Spacing", "Align surfaces to a 4-point grid. Use 16-point insets in\ndense areas and 24-point insets for stand-alone panels."},
					{"Color", "Assign colors by purpose. Accent colors indicate an action\nor selection and stay consistent across surfaces."},
				}},
				{"Interaction details", "Focus, input, and responsive layout.", [][2]string{
					{"Keyboard focus", "Show a distinct focus ring on all actionable controls and\nkeep their order consistent with the visual layout."},
					{"Responsive behavior", "Allow long titles to truncate and preserve the controls\nneeded to complete the current action."},
				}},
			},
		},
	}
}

func Samples() []domain.SampleDescriptor {
	library := sampleLibrary()
	result := make([]domain.SampleDescriptor, 0, len(library))
	for _, item := range library {
		result = append(result, domain.SampleDescriptor{
			ID: item.id, Title: item.title, Category: item.category, PageCount: len(item.pages),
		})
	}
	return result
}

func generateSample(ctx context.Context, id string) (string, []byte, error) {
	for _, item := range sampleLibrary() {
		if item.id != id {
			continue
		}
		pages := make(map[string]*primitives.PDFPage, len(item.pages))
		for i, page := range item.pages {
			pages[strconv.Itoa(i+1)] = sampleLayout(item, page, i+1)
		}
		layout, err := json.Marshal(primitives.PDF{Paper: "Letter", Pages: pages})
		if err != nil {
			return "", nil, fmt.Errorf("encode sample layout: %w", err)
		}
		var output bytes.Buffer
		if err := api.Create(ctx, nil, bytes.NewReader(layout), &output, configuration()); err != nil {
			return "", nil, fmt.Errorf("generate sample PDF: %w", err)
		}
		return item.title, output.Bytes(), nil
	}
	return "", nil, fmt.Errorf("unknown sample PDF %q", id)
}

func sampleLayout(item sample, page samplePage, number int) *primitives.PDFPage {
	content := &primitives.Content{
		SimpleBoxes: []*primitives.SimpleBox{
			{Position: [2]float64{0, 526}, Width: 612, Height: 266, FillColor: item.dark},
			{Position: [2]float64{48, 710}, Width: 28, Height: 3, FillColor: "#BCCCFF"},
			{Position: [2]float64{48, 67}, Width: 516, Height: 1, FillColor: item.tint},
		},
		TextBoxes: []*primitives.TextBox{
			sampleText(item.label, 48, 731, 10, true, "#FFFFFF"),
			sampleText(page.title, 48, 620, 37, true, "#FFFFFF"),
			sampleText(page.subtitle, 48, 559, 14, false, "#E4ECF9"),
			sampleText(item.title, 48, 49, 9, false, "#495269"),
			sampleText(fmt.Sprintf("%02d / %02d", number, len(item.pages)), 524, 49, 9, true, item.accent),
		},
	}
	for i, section := range page.sections {
		y := float64(475 - 116*i)
		content.SimpleBoxes = append(content.SimpleBoxes, &primitives.SimpleBox{
			Position: [2]float64{48, y - 81}, Width: 516, Height: 96, FillColor: item.tint,
		})
		content.TextBoxes = append(content.TextBoxes,
			sampleText(section[0], 66, y-9, 16, true, item.accent),
			sampleText(section[1], 66, y-40, 13, false, "#23324A"),
		)
	}
	return &primitives.PDFPage{Content: content}
}

func sampleText(text string, x, y, size float64, bold bool, color string) *primitives.TextBox {
	font := "Helvetica"
	if bold {
		font = "Helvetica-Bold"
	}
	return &primitives.TextBox{
		Value: text, Position: [2]float64{x, y},
		Font: &primitives.FormFont{Name: font, Size: size, Color: color},
	}
}
