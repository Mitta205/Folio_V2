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

func (s *Service) Check(ctx context.Context, current string) (string, error) {
	if current == "dev" {
		return "", nil
	}
	version, asset, err := s.newerRelease(ctx, current)
	if err != nil || version == "" {
		return "", err
	}
	update, err := s.download(ctx, version, asset)
	if err != nil {
		return "", err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return "", errors.Join(err, removeInstaller(update.path))
	}
	s.ready = update
	return version, nil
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

func (s *Service) download(ctx context.Context, version string, asset releaseAsset) (_ installer, err error) {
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
	digest, copyErr := copyInstaller(file, response.Body, asset.Size)
	if err := errors.Join(copyErr, file.Close()); err != nil {
		return installer{}, fmt.Errorf("write temporary installer: %w", err)
	}
	if asset.Digest != "" && !strings.EqualFold(asset.Digest, "sha256:"+digest) {
		return installer{}, errors.New("installer checksum does not match the GitHub release")
	}
	return installer{version: version, path: file.Name(), size: asset.Size, digest: digest}, nil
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
