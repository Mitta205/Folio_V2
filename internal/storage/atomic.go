package storage

import (
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
)

func atomicWrite(path string, write func(io.Writer) error) (err error) {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return fmt.Errorf("create directory for %s: %w", filepath.Base(path), err)
	}
	file, err := os.CreateTemp(dir, ".folio-*.tmp")
	if err != nil {
		return fmt.Errorf("create temporary file: %w", err)
	}
	temporary := file.Name()
	committed := false
	defer func() {
		if !committed {
			err = errors.Join(err, os.Remove(temporary))
		}
	}()
	writeErr := write(file)
	if writeErr == nil {
		writeErr = file.Sync()
	}
	if err := errors.Join(writeErr, file.Close()); err != nil {
		return fmt.Errorf("write %s: %w", filepath.Base(path), err)
	}
	if err := os.Rename(temporary, path); err != nil {
		return fmt.Errorf("replace %s: %w", filepath.Base(path), err)
	}
	committed = true
	return nil
}

func WriteFile(path string, data []byte) error {
	return atomicWrite(path, func(writer io.Writer) error {
		_, err := writer.Write(data)
		return err
	})
}
