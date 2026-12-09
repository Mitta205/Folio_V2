package updater

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	"golang.org/x/mod/semver"
)

const repository = "Mitta205/Folio_V2"
const latestReleaseURL = "https://api.github.com/repos/" + repository + "/releases/latest"

type releaseAsset struct {
	Name   string `json:"name"`
	Size   int64  `json:"size"`
	Digest string `json:"digest"`
}

func (a releaseAsset) downloadURL(tag string) string {
	return "https://github.com/" + repository + "/releases/download/" + url.PathEscape(tag) + "/" + url.PathEscape(a.Name)
}

func (s *Service) newerRelease(ctx context.Context, current string) (string, releaseAsset, error) {
	version, err := parseVersion(current)
	if err != nil {
		return "", releaseAsset{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	response, err := s.get(ctx, latestReleaseURL, "application/vnd.github+json")
	if err != nil {
		return "", releaseAsset{}, err
	}
	defer closeResponse(response)
	var release struct {
		Tag    string         `json:"tag_name"`
		Assets []releaseAsset `json:"assets"`
	}
	if err := json.NewDecoder(response.Body).Decode(&release); err != nil {
		return "", releaseAsset{}, fmt.Errorf("decode GitHub release: %w", err)
	}
	latest, err := parseVersion(release.Tag)
	if err != nil {
		return "", releaseAsset{}, err
	}
	if semver.Compare(latest, version) <= 0 {
		return "", releaseAsset{}, nil
	}
	for _, asset := range release.Assets {
		if strings.HasSuffix(strings.ToLower(asset.Name), "-installer.exe") && asset.Size >= 2 {
			return release.Tag, asset, nil
		}
	}
	return "", releaseAsset{}, fmt.Errorf("release %s has no Windows installer", release.Tag)
}

func parseVersion(version string) (string, error) {
	version = "v" + strings.TrimPrefix(version, "v")
	core, _, _ := strings.Cut(version, "-")
	core, _, _ = strings.Cut(core, "+")
	if !semver.IsValid(version) || strings.Count(core, ".") != 2 {
		return "", fmt.Errorf("invalid semantic version %q", version)
	}
	return version, nil
}

func (s *Service) get(ctx context.Context, rawURL, accept string) (*http.Response, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, fmt.Errorf("create GitHub request: %w", err)
	}
	request.Header.Set("Accept", accept)
	request.Header.Set("User-Agent", "Folio_V2-Updater")
	response, err := s.client.Do(request)
	if err != nil {
		return nil, fmt.Errorf("request GitHub update: %w", err)
	}
	if response.StatusCode != http.StatusOK {
		closeResponse(response)
		return nil, fmt.Errorf("GitHub update request returned HTTP %d", response.StatusCode)
	}
	return response, nil
}

func checkRedirect(request *http.Request, via []*http.Request) error {
	if request.URL.Scheme != "https" || len(via) >= 10 {
		return errors.New("invalid GitHub update redirect")
	}
	switch request.URL.Host {
	case "api.github.com", "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com":
		return nil
	default:
		return errors.New("GitHub update redirect left GitHub")
	}
}

func closeResponse(response *http.Response) {
	if err := response.Body.Close(); err != nil {
		log.Printf("close GitHub update response: %v", err)
	}
}
