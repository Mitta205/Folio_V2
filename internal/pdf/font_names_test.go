package pdf

import "testing"

func TestCanonicalFontNamesAndDisplayNames(t *testing.T) {
	tests := []struct{ raw, full, display string }{
		{"Interstate-BlackCond", "Interstate Black Condensed", "Interstate Black Condensed"},
		{"EOQAZV+InterstateMono-Blk", "Interstate Mono Black", "Interstate Mono Black"},
		{"ArialMT", "Arial", "Arial"},
		{"ABCDE+Interstate-BlackCond", "Interstate Black Condensed", "Interstate Black Condensed"},
		{"IMVDDN+InterstateLightCondensed", "Interstate Light Condensed", "Interstate Light Condensed"},
		{"EgyptienneFLTStd-Roman", "Egyptienne Regular", "Egyptienne Regular"},
		{"Foundry_Name-Pro-SmBd_It", "Foundry Name SemiBold Italic", "Foundry Name SemiBold Italic"},
		{"FoundryName-SemiBdExp", "Foundry Name SemiBold Extended", "Foundry Name SemiBold Extended"},
		{"Interstate-MedCnObl", "Interstate Medium Condensed Italic", "Interstate Medium Condensed Italic"},
		{"Interstate-LtExt", "Interstate Light Extended", "Interstate Light Extended"},
		{"Interstate-Reg-Identity-H", "Interstate Regular", "Interstate Regular"},
		{"Interstate-BdPS", "Interstate Bold", "Interstate Bold"},
		{"TimesNewRomanPSMT", "Times New Roman", "Times New Roman"},
		{"Gotham-UltraCondensed", "Gotham Ultra Condensed", "Gotham UltraCondensed"},
		{"Bolt", "Bolt", "Bolt"},
	}
	for _, tt := range tests {
		t.Run(tt.raw, func(t *testing.T) {
			if got, want := fontVariantKey(tt.raw), fontVariantKey(tt.full); got == "" || got != want {
				t.Errorf("canonical key = %q, want %q", got, want)
			}
			if got := fontDisplayName(tt.raw); got != tt.display {
				t.Errorf("display name = %q, want %q", got, tt.display)
			}
		})
	}
}
