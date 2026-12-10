package updater

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

type Service struct {
	client *http.Client
	mu     sync.Mutex
	ready  installer
	status Status
}

type Status struct {
	Version          string `json:"version"`
	AvailableVersion string `json:"availableVersion"`
	Phase            string `json:"phase"`
	Percent          int    `json:"percent"`
	Error            string `json:"error"`
}

type installer struct {
	version string
	path    string
	size    int64
	digest  string
}

func NewService() *Service {
	return &Service{client: &http.Client{Timeout: 5 * time.Minute, CheckRedirect: checkRedirect}}
}

func (s *Service) Check(ctx context.Context, current string, onChange func()) (_ string, err error) {
	if current == "dev" {
		return "", nil
	}
	status := Status{Version: current, Phase: "checking"}
	s.publish(status, onChange)
	defer func() {
		if err != nil {
			status.Phase = "error"
			status.Error = err.Error()
			s.publish(status, onChange)
		}
	}()
	version, asset, err := s.newerRelease(ctx, current)
	if err != nil {
		return "", err
	}
	if version == "" {
		status.Phase = "current"
		s.publish(status, onChange)
		return "", nil
	}
	status.Phase, status.AvailableVersion = "downloading", version
	s.publish(status, onChange)
	update, err := s.download(ctx, version, asset, func(percent int) {
		status.Percent = percent
		s.publish(status, onChange)
	})
	if err != nil {
		return "", err
	}
	if err := s.stage(ctx, update); err != nil {
		return "", err
	}
	status.Phase, status.Percent = "ready", 100
	s.publish(status, onChange)
	return version, nil
}

func (s *Service) stage(ctx context.Context, update installer) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return errors.Join(err, removeInstaller(update.path))
	}
	s.ready = update
	return nil
}

func (s *Service) publish(status Status, onChange func()) {
	s.mu.Lock()
	s.status = status
	s.mu.Unlock()
	if onChange != nil {
		onChange()
	}
}

func (s *Service) Status() Status {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.status
}

func (s *Service) ReadyVersion() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.ready.version
}

func (s *Service) Install() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.ready.path == "" {
		return errors.New("no downloaded update is available")
	}
	if err := startInstaller(s.ready); err != nil {
		return fmt.Errorf("start update installer: %w", err)
	}
	s.ready = installer{}
	return nil
}

func (s *Service) Discard() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.ready.path == "" {
		return nil
	}
	if err := removeInstaller(s.ready.path); err != nil {
		return err
	}
	s.ready = installer{}
	return nil
}

func (s *Service) download(ctx context.Context, version string, asset releaseAsset, onProgress func(int)) (_ installer, err error) {
	response, err := s.get(ctx, asset.downloadURL(version), "application/octet-stream")
	if err != nil {
		return installer{}, err
	}
	defer closeResponse(response)
	file, err := os.CreateTemp("", "Folio_V2-update-"+version+"-*.exe")
	if err != nil {
		return installer{}, fmt.Errorf("create temporary installer: %w", err)
	}
	defer func() {
		if err != nil {
			err = errors.Join(err, removeInstaller(file.Name()))
		}
	}()
	progress := &downloadProgress{total: asset.Size, onProgress: onProgress}
	digest, copyErr := copyInstaller(io.MultiWriter(file, progress), response.Body, asset.Size)
	if err := errors.Join(copyErr, file.Close()); err != nil {
		return installer{}, fmt.Errorf("write temporary installer: %w", err)
	}
	if asset.Digest != "" && !strings.EqualFold(asset.Digest, "sha256:"+digest) {
		return installer{}, errors.New("installer checksum does not match the GitHub release")
	}
	return installer{version: version, path: file.Name(), size: asset.Size, digest: digest}, nil
}

type downloadProgress struct {
	total      int64
	written    int64
	percent    int
	onProgress func(int)
}

func (p *downloadProgress) Write(data []byte) (int, error) {
	p.written += int64(len(data))
	percent := int(100 * (float64(p.written) / float64(p.total)))
	if percent > p.percent {
		p.percent = percent
		p.onProgress(percent)
	}
	return len(data), nil
}

func copyInstaller(destination io.Writer, source io.Reader, size int64) (string, error) {
	var signature [2]byte
	if _, err := io.ReadFull(source, signature[:]); err != nil {
		return "", err
	}
	if string(signature[:]) != "MZ" {
		return "", errors.New("invalid Windows executable header")
	}
	hash := sha256.New()
	writer := io.MultiWriter(destination, hash)
	if _, err := writer.Write(signature[:]); err != nil {
		return "", err
	}
	n, err := io.Copy(writer, io.LimitReader(source, size-1))
	if err != nil {
		return "", err
	}
	if n+2 != size {
		return "", errors.New("installer size does not match the GitHub release")
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

func removeInstaller(path string) error {
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("remove temporary installer: %w", err)
	}
	return nil
}
