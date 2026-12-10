package updater

import (
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(request *http.Request) (*http.Response, error) {
	return f(request)
}

func TestCheck(t *testing.T) {
	const body = "MZinstaller"
	digest := fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(body)))
	for _, test := range []struct {
		name, current, tag, digest, body string
		status, requests                 int
		wantError                        bool
	}{
		{"dev", "dev", "v1.10.0", digest, body, 200, 0, false},
		{"numeric ordering", "1.9.0", "v1.10.0", digest, body, 200, 2, false},
		{"prerelease to stable", "v1.10.0-rc.2", "1.10.0", digest, body, 200, 2, false},
		{"build metadata ignored", "v1.10.0+build.2", "v1.10.0+build.3", digest, body, 200, 1, false},
		{"no downgrade", "v1.10.1", "v1.10.0", digest, body, 200, 1, false},
		{"rate limited", "v1.9.0", "v1.10.0", digest, body, 429, 1, true},
		{"missing installer", "v1.9.0", "v1.10.0", digest, "", 200, 1, true},
		{"truncated download", "v1.9.0", "v1.10.0", digest, "MZi", 200, 2, true},
		{"checksum mismatch", "v1.9.0", "v1.10.0", "sha256:bad", body, 200, 2, true},
	} {
		t.Run(test.name, func(t *testing.T) {
			temp := t.TempDir()
			t.Setenv("TMP", temp)
			t.Setenv("TMPDIR", temp)
			s := NewService()
			requests := 0
			s.client.Transport = roundTripFunc(func(request *http.Request) (*http.Response, error) {
				requests++
				switch request.URL.String() {
				case latestReleaseURL:
					assets := `[]`
					if test.body != "" {
						assets = fmt.Sprintf(`[{"name":"Folio_V2-amd64-installer.exe","size":%d,"digest":%q}]`, len(body), test.digest)
					}
					return response(test.status, fmt.Sprintf(`{"tag_name":%q,"assets":%s}`, test.tag, assets)), nil
				case "https://github.com/" + repository + "/releases/download/" + test.tag + "/Folio_V2-amd64-installer.exe":
					return response(http.StatusOK, test.body), nil
				default:
					return nil, fmt.Errorf("unexpected request: %s", request.URL)
				}
			})
			var snapshots []Status
			version, err := s.Check(context.Background(), test.current, func() {
				snapshots = append(snapshots, s.Status())
			})
			if (err != nil) != test.wantError || requests != test.requests {
				t.Fatalf("Check = %q, %v with %d requests", version, err, requests)
			}
			wantVersion := ""
			if requests == 2 && !test.wantError {
				wantVersion = test.tag
				got, err := os.ReadFile(s.ready.path)
				if err != nil || string(got) != body || filepath.Dir(s.ready.path) != temp {
					t.Fatalf("downloaded installer %q = %q, %v", s.ready.path, got, err)
				}
			}
			if version != wantVersion || s.ReadyVersion() != wantVersion {
				t.Fatalf("Check = %q, ReadyVersion = %q, want %q", version, s.ReadyVersion(), wantVersion)
			}
			checkSnapshots(t, snapshots, test.current, wantVersion, test.wantError)
			if err := s.Discard(); err != nil {
				t.Fatal(err)
			}
			files, err := os.ReadDir(temp)
			if err != nil || len(files) != 0 {
				t.Fatalf("temporary installer directory = %v, %v", files, err)
			}
		})
	}
}

func checkSnapshots(t *testing.T, snapshots []Status, current, version string, failed bool) {
	t.Helper()
	if current == "dev" {
		if len(snapshots) != 0 {
			t.Fatalf("development build reported update states: %+v", snapshots)
		}
		return
	}
	if len(snapshots) < 2 || snapshots[0].Phase != "checking" || snapshots[0].Version != current {
		t.Fatalf("missing initial check status: %+v", snapshots)
	}
	last := snapshots[len(snapshots)-1]
	switch {
	case failed:
		if last.Phase != "error" || last.Error == "" {
			t.Fatalf("missing update failure: %+v", last)
		}
	case version != "":
		if last.Phase != "ready" || last.AvailableVersion != version || last.Percent != 100 {
			t.Fatalf("missing ready update: %+v", last)
		}
		previous := -1
		for _, snapshot := range snapshots[1 : len(snapshots)-1] {
			if snapshot.Phase != "downloading" || snapshot.Percent <= previous {
				t.Fatalf("invalid update progress: %+v", snapshots)
			}
			previous = snapshot.Percent
		}
		if previous != 100 {
			t.Fatalf("download never reached 100%%: %+v", snapshots)
		}
	default:
		if last.Phase != "current" {
			t.Fatalf("missing up-to-date status: %+v", last)
		}
	}
}

func response(status int, content string) *http.Response {
	return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(content))}
}
