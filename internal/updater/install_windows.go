package updater

import (
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"

	"golang.org/x/sys/windows"
)

func startInstaller(update installer) error {
	path, err := windows.UTF16PtrFromString(update.path)
	if err != nil {
		return err
	}
	// Hold the verified installer open without write or delete sharing while Windows launches it.
	handle, err := windows.CreateFile(path, windows.GENERIC_READ, windows.FILE_SHARE_READ, nil,
		windows.OPEN_EXISTING, windows.FILE_FLAG_OPEN_REPARSE_POINT, 0)
	if err != nil {
		return fmt.Errorf("open downloaded installer: %w", err)
	}
	file := os.NewFile(uintptr(handle), update.path)
	defer func() {
		if err := file.Close(); err != nil {
			log.Printf("close downloaded installer: %v", err)
		}
	}()
	info, err := file.Stat()
	if err != nil {
		return fmt.Errorf("stat downloaded installer: %w", err)
	}
	if !info.Mode().IsRegular() || info.Size() != update.size {
		return errors.New("downloaded installer has changed")
	}
	digest, err := copyInstaller(io.Discard, file, update.size)
	if err != nil || digest != update.digest {
		return errors.Join(errors.New("downloaded installer failed verification"), err)
	}
	executable, err := os.Executable()
	if err != nil {
		return fmt.Errorf("locate running Folio executable: %w", err)
	}
	// NSIS requires /D to be last and unquoted, even for paths containing spaces.
	args, err := windows.UTF16PtrFromString(fmt.Sprintf("/S /UPDATEPID=%d /D=%s", os.Getpid(), filepath.Dir(executable)))
	if err != nil {
		return err
	}
	return windows.ShellExecute(0, windows.StringToUTF16Ptr("runas"), path, args, nil, windows.SW_HIDE)
}
